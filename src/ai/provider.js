/**
 * One client for every script-writing model.
 *
 *   provider "openrouter" -> https://openrouter.ai/api/v1/chat/completions
 *   provider "deepseek"   -> https://api.deepseek.com/chat/completions
 *   provider "mock"       -> no network, a deterministic local script (tests)
 *
 * Both real providers speak the OpenAI chat format, so one code path serves
 * them. The key is read from the environment / .env, never from config.
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { ROOT, loadEnv } from "../util/env.js";

export const AI_CONFIG_PATH = path.join(ROOT, "config", "ai.json");

export function loadAiConfig(file = AI_CONFIG_PATH) {
  const config = JSON.parse(readFileSync(file, "utf8"));
  loadEnv();
  return config;
}

export function providerInfo(config = loadAiConfig()) {
  const provider = config.provider || "openrouter";
  const p = config[provider] || {};
  const key = p.keyEnv ? process.env[p.keyEnv] || "" : "";
  return {
    provider,
    model: p.model || "(none)",
    baseUrl: p.baseUrl || "(none)",
    keyEnv: p.keyEnv || "(none)",
    hasKey: Boolean(key),
    keyHint: key ? `${key.slice(0, 6)}...${key.slice(-4)}` : "",
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @returns {Promise<{text: string, usage: object, model: string, provider: string}>}
 */
export async function chat({ messages, config = loadAiConfig(), json = true, log = console, temperature }) {
  const provider = providerInfo(config);
  if (provider.provider === "mock") {
    throw new Error('provider "mock" must be handled by the caller (see src/ai/mock.js)');
  }
  const p = config[provider.provider];
  if (!p) throw new Error(`config/ai.json has no "${provider.provider}" block`);
  if (!provider.hasKey) {
    throw new Error(
      `No ${provider.keyEnv} found.\n` +
        `Put it in ${path.join(ROOT, ".env")} (one line: ${provider.keyEnv}=your_key) ` +
        `or export it in your shell. Get a key at openrouter.ai/keys.`
    );
  }

  const url = `${String(p.baseUrl).replace(/\/$/, "")}${p.chatPath || "/chat/completions"}`;
  const body = {
    model: p.model,
    messages,
    temperature: temperature ?? config.temperature ?? 0.8,
    max_tokens: config.maxTokens || 6000,
    ...(json ? { response_format: { type: "json_object" } } : {}),
  };
  const headers = {
    "content-type": "application/json",
    authorization: `Bearer ${process.env[p.keyEnv]}`,
  };
  if (provider.provider === "openrouter") {
    if (p.siteUrl) headers["HTTP-Referer"] = p.siteUrl;
    headers["X-OpenRouter-Title"] = p.siteName || "Video Studio";
  }

  const retries = Number(config.retries ?? 2);
  let lastError = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      if (attempt) log.warn?.(`[ai] retry ${attempt}/${retries} after: ${lastError?.message}`);
      const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(Number(config.timeoutMs || 180000)),
      });
      const text = await res.text();
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = null;
      }
      if (!res.ok) {
        const msg =
          data?.error?.message ||
          data?.error ||
          (text || "").slice(0, 400) ||
          `HTTP ${res.status}`;
        const retryable = res.status === 408 || res.status === 429 || res.status >= 500;
        lastError = new Error(`${provider.provider} ${res.status}: ${msg}`);
        if (!retryable) throw lastError;
        await sleep(1500 * (attempt + 1));
        continue;
      }
      const content = data?.choices?.[0]?.message?.content;
      if (!content) {
        lastError = new Error(`${provider.provider} returned no message content`);
        await sleep(1000 * (attempt + 1));
        continue;
      }
      const usage = data.usage || {};
      log.info?.(
        `[ai] ${provider.model} ok  tokens in/out: ${usage.prompt_tokens ?? "?"}/${usage.completion_tokens ?? "?"}` +
          (usage.cost !== undefined ? `  cost $${Number(usage.cost).toFixed(4)}` : "")
      );
      return { text: content, usage, model: data.model || p.model, provider: provider.provider };
    } catch (err) {
      lastError = err;
      if (attempt === retries) break;
      await sleep(1500 * (attempt + 1));
    }
  }
  throw lastError || new Error("AI request failed");
}

/** Strip ```json fences some models add even in JSON mode. */
export function parseJsonReply(text) {
  let s = String(text || "").trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  const first = s.indexOf("{");
  const last = s.lastIndexOf("}");
  if (first > 0 || last < s.length - 1) s = s.slice(first === -1 ? 0 : first, last === -1 ? s.length : last + 1);
  return JSON.parse(s);
}

/** True when a config file exists but no key is set (so callers can fall back). */
export function aiReady(config = loadAiConfig()) {
  const info = providerInfo(config);
  return info.provider === "mock" || info.hasKey;
}

export function describeAi(config = loadAiConfig()) {
  const info = providerInfo(config);
  if (info.provider === "mock") return "mock (local, no key needed)";
  return `${info.provider} ${info.model} ${info.hasKey ? "ready" : `needs ${info.keyEnv}`}`;
}

export const aiConfigExists = () => existsSync(AI_CONFIG_PATH);
