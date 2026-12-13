/**
 * Automatic quality control for a finished film.
 *
 * A film is not "done" because FFmpeg wrote a file. This module measures the
 * file and answers: right length? right picture? right sound? any black hole?
 * any caption that cannot be read?
 *
 * Errors block a film (the queue retries once, then moves it to failed/).
 * Warnings are recorded and shown, but the film still ships.
 */
import { existsSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";

const run = (bin, args) =>
  spawnSync(bin, args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });

/** Integrated loudness + true peak from ebur128. */
export function measureLoudness(ffmpeg, file) {
  const r = run(ffmpeg, ["-hide_banner", "-nostats", "-i", file, "-af", "ebur128=peak=true", "-f", "null", "-"]);
  const text = r.stderr || "";
  const pick = (re) => {
    const all = [...text.matchAll(re)].map((m) => Number(m[1]));
    return all.length ? all[all.length - 1] : null;
  };
  return {
    lufs: pick(/I:\s+(-?\d+(?:\.\d+)?)\s+LUFS/g),
    peak: pick(/Peak:\s+(-?\d+(?:\.\d+)?)\s+dBFS/g),
    lra: pick(/LRA:\s+(-?\d+(?:\.\d+)?)\s+LU/g),
  };
}

/** Black segments longer than minSeconds, from blackdetect. */
export function findBlack(ffmpeg, file, { minSeconds = 0.8, threshold = 0.06 } = {}) {
  const r = run(ffmpeg, [
    "-hide_banner", "-nostats", "-i", file,
    "-vf", `blackdetect=d=${minSeconds}:pix_th=${threshold}`,
    "-an", "-f", "null", "-",
  ]);
  const text = r.stderr || "";
  const out = [];
  for (const m of text.matchAll(/black_start:(\d+(?:\.\d+)?)\s+black_end:(\d+(?:\.\d+)?)/g)) {
    out.push({ start: Number(m[1]), end: Number(m[2]) });
  }
  return out;
}

/**
 * @param {object} opts
 * @param {string} opts.videoPath
 * @param {object} opts.info         ffprobe result { width,height,fps,duration,frames,codec,audio,bytes }
 * @param {object} opts.script       normalized script (for duration + captions)
 * @param {object|null} opts.audio   prepareAudio result (null = silent film)
 * @param {string} opts.ffmpeg
 * @param {object} [opts.log]
 */
export function runQc({ videoPath, info, script, audio, ffmpeg, log = console }) {
  const checks = [];
  const add = (name, ok, detail, level = "error") => checks.push({ name, ok, detail, level });

  // ------------------------------------------------------------- the file
  if (!existsSync(videoPath)) {
    add("file", false, `missing ${videoPath}`);
    return { ok: false, checks, summary: "the render produced no file" };
  }
  const bytes = statSync(videoPath).size;
  add("file", bytes > 80 * 1024, `${(bytes / 1024 / 1024).toFixed(2)} MB`, "warn");

  if (!info) {
    add("probe", false, "ffprobe could not read the file");
    return { ok: false, checks, summary: "unreadable video" };
  }

  const duration = Number(script?.meta?.duration) || 0;
  const [w, h] = script?.meta?.resolution || [0, 0];
  const fps = Number(script?.meta?.fps) || 0;

  add("resolution", info.width === w && info.height === h, `${info.width}x${info.height} (want ${w}x${h})`);
  add("fps", Math.abs(info.fps - fps) < 0.05, `${info.fps.toFixed(2)} fps (want ${fps})`);
  add("codec", /h264/i.test(String(info.codec)), String(info.codec));
  const durDiff = Math.abs(info.duration - duration);
  add("duration", durDiff <= 0.45, `${info.duration.toFixed(2)}s (want ${duration}s, diff ${durDiff.toFixed(2)}s)`);
  if (info.frames) {
    const want = Math.round(duration * fps);
    add("frames", Math.abs(info.frames - want) <= 2, `${info.frames} frames (want ${want})`, "warn");
  }

  // ------------------------------------------------------------- the sound
  const hasAudio = info.audio && String(info.audio) !== "none";
  add("audio stream", hasAudio, String(info.audio || "none"));
  if (audio && hasAudio) {
    const loud = measureLoudness(ffmpeg, videoPath);
    if (loud.lufs !== null) {
      add("loudness", loud.lufs > -26 && loud.lufs < -9, `${loud.lufs.toFixed(1)} LUFS (target -16 to -13)`);
    }
    if (loud.peak !== null) {
      add("true peak", loud.peak < -0.1, `${loud.peak.toFixed(1)} dBFS`, "warn");
    }
  } else if (!audio) {
    add("narration", true, "silent film (no voiceover in the script)", "warn");
  }

  // ------------------------------------------------------------ black holes
  const black = findBlack(ffmpeg, videoPath).filter((b) => b.start > 1.2 && b.end < duration - 1.2);
  add("no black gap", black.length === 0, black.length ? black.map((b) => `${b.start.toFixed(1)}-${b.end.toFixed(1)}s`).join(", ") : "none", "warn");

  // ------------------------------------------------------------- captions
  const captions = script?.captions || [];
  if (audio) {
    const bad = captions.filter((c) => !c.text || c.t + c.dur > duration + 0.05);
    add("captions", captions.length > 0 && bad.length === 0, `${captions.length} lines${bad.length ? `, ${bad.length} outside the film` : ""}`);
    const overlapping = captions.filter((c, i) => i < captions.length - 1 && c.t + c.dur > captions[i + 1].t + 0.01);
    add("caption overlap", overlapping.length === 0, `${overlapping.length} overlap(s)`, "warn");
    const long = captions.filter((c) => c.text.split(" ").length > 7);
    add("caption length", long.length === 0, `${long.length} line(s) longer than 7 words`, "warn");
  } else {
    add("captions", true, "none (silent film)", "warn");
  }

  const errors = checks.filter((c) => !c.ok && c.level === "error");
  const warnings = checks.filter((c) => !c.ok && c.level !== "error");
  const summary = errors.length
    ? `${errors.length} error(s): ${errors.map((e) => e.name).join(", ")}`
    : warnings.length
      ? `pass with ${warnings.length} warning(s)`
      : "pass";
  for (const c of checks) {
    const mark = c.ok ? "ok  " : c.level === "warn" ? "warn" : "FAIL";
    log.info?.(`[qc] ${mark} ${c.name}: ${c.detail}`);
  }
  return { ok: errors.length === 0, checks, summary, warnings: warnings.length, errors: errors.length };
}
