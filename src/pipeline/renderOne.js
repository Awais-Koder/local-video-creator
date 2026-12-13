/**
 * Render one script to a finished MP4. This is the single render path: the CLI,
 * the queue and any future tool all call it.
 *
 *   1. read + repair the script (never throws on bad input)
 *   2. voice-over + captions + ducked mix (when the script has voiceover lines)
 *   3. headless Chrome captures every frame of a prepared copy of the script
 *   4. FFmpeg encodes H.264 + the mix, ffprobe confirms the file
 *
 * The script that the page loads is a copy in <out>/<slug>/script.json: the
 * original stays untouched, and the copy carries the captions and the amended
 * duration, so the picture and the voice always end together.
 */
import path from "node:path";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";

import { normalizeScript } from "../engine/schema.js";
import { captureJob, cleanFrames } from "../render/capture.js";
import { encodeVideo } from "../render/encode.js";
import { probe } from "../render/probe.js";
import { PROJECT_ROOT, resolveBin, findChrome } from "../render/bins.js";
import { prepareAudio } from "../audio/prepare.js";

export function renderPaths({ outRoot, slug }) {
  const outDir = path.join(outRoot, slug);
  return {
    outDir,
    videoPath: path.join(outDir, "video.mp4"),
    thumbPath: path.join(outDir, "thumbnail.png"),
    scriptCopy: path.join(outDir, "script.json"),
    audioDir: path.join(outDir, "audio"),
  };
}

/** `/out/x/script.json` for the static server, or null when outside the root. */
function serverPath(file) {
  const rel = path.relative(PROJECT_ROOT, file);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  return `/${rel.split(path.sep).join("/")}`;
}

/**
 * @param {object} opts
 * @param {string} opts.file        script path (absolute or project-relative)
 * @param {object} opts.config      config/render.json
 * @param {object} opts.server      { url } from startStaticServer
 * @param {object} [opts.options]   quality, fps, duration, gl, capture, keepFrames, noEncode, voice, mix
 * @param {object} [opts.log]
 * @returns {Promise<object>} summary
 */
export async function renderOne({ file, config, server, options = {}, log = console }) {
  const started = Date.now();
  const abs = path.isAbsolute(file) ? file : path.resolve(PROJECT_ROOT, file);
  if (!existsSync(abs)) throw new Error(`missing script: ${file}`);

  const raw = JSON.parse(readFileSync(abs, "utf8"));
  const { script, warnings } = normalizeScript(raw, file);

  const qualityId = String(options.quality || script.meta.quality);
  const fps = Number(options.fps || script.meta.fps);
  const outRoot = path.resolve(PROJECT_ROOT, options.out || "out");
  const p = renderPaths({ outRoot, slug: script.meta.slug });
  mkdirSync(p.outDir, { recursive: true });

  // ---------------------------------------------------------- voice + mix
  let audio = null;
  const wantsVoice =
    options.voice !== false &&
    ((Array.isArray(raw.voiceover) && raw.voiceover.length > 0) || !!raw.meta?.music);
  if (wantsVoice) {
    try {
      audio = await prepareAudio({ script, outDir: p.outDir, config, log, force: !!options.forceVoice });
      if (audio && audio.duration > script.meta.duration) script.meta.duration = audio.duration;
    } catch (err) {
      log.warn(`[voice] failed: ${err.message}`);
      log.warn("[voice] rendering the film silent - fix the voice and render again");
    }
  }
  if (audio?.captions?.length) script.captions = audio.captions;
  if (options.duration) script.meta.duration = Number(options.duration);

  const duration = Number(script.meta.duration);
  const [width, height] = script.meta.resolution;

  // the page loads this copy: normalized, with captions and the final duration
  writeFileSync(p.scriptCopy, `${JSON.stringify(script, null, 1)}\n`);
  const scriptServerPath = serverPath(p.scriptCopy) || serverPath(abs);

  log.info(
    `[render] "${script.meta.title}" -> ${path.relative(PROJECT_ROOT, p.outDir)}  ` +
      `${width}x${height} @ ${fps}fps, ${duration}s, quality=${qualityId}, frames=${Math.round(duration * fps)}`
  );
  for (const w of warnings) log.warn(`[schema] ${w}`);

  const result = await captureJob({
    baseUrl: server.url,
    scriptPath: scriptServerPath,
    quality: qualityId,
    width,
    height,
    fps,
    duration,
    outDir: p.outDir,
    chromePath: findChrome(config),
    gl: options.gl || config.chrome?.gl || "gl",
    fallbackToSoftware: config.chrome?.fallbackToSoftware !== false,
    captureFormat: options.capture || config.encode?.captureFormat || "jpeg",
    log,
    onProgress: (done, total, ms) => {
      if (done % 30 !== 0 && done !== total) return;
      const per = ms / done / 1000;
      const eta = (total - done) * per;
      log.info(
        `[frames] ${done}/${total} (${((done / total) * 100).toFixed(1)}%)  ${per.toFixed(2)} s/frame  ` +
          `eta ${Math.floor(eta / 60)}m${String(Math.round(eta % 60)).padStart(2, "0")}s`
      );
    },
  });

  // -------------------------------------------------------------- encode
  const ffmpeg = resolveBin("ffmpeg", config);
  let ffprobe = null;
  try {
    ffprobe = resolveBin("ffprobe", config);
  } catch {
    log.info("[render] ffprobe not found - ffmpeg will be used for the file check");
  }

  let videoInfo = null;
  if (!options.noEncode) {
    const musicFile =
      (typeof raw.music === "object" && raw.music?.file && path.resolve(PROJECT_ROOT, raw.music.file)) ||
      options.mix ||
      null;
    encodeVideo({
      ffmpeg,
      outDir: p.outDir,
      fps,
      videoPath: p.videoPath,
      musicFile: audio?.mixPath || (musicFile && existsSync(musicFile) ? musicFile : null),
      crf: config.encode.crf,
      preset: config.encode.preset,
      audioBitrate: config.encode.audioBitrate,
      duration,
      frameExt: result.frameExt || "jpeg",
      log,
    });
    try {
      videoInfo = probe(ffprobe, p.videoPath, { log, ffmpeg });
      log.info(
        `[probe] ${videoInfo.width}x${videoInfo.height} @ ${videoInfo.fps.toFixed(2)}fps  ` +
          `${videoInfo.duration.toFixed(2)}s  ${videoInfo.codec}/${videoInfo.audio}  ` +
          `${(videoInfo.bytes / 1024 / 1024).toFixed(1)} MB`
      );
    } catch (err) {
      log.warn(`[probe] ${err.message}`);
    }
  }

  // ---------------------------------------------------------------- meta
  const engineWarnings = result.info?.warnings || warnings;
  const bytes = existsSync(p.videoPath) ? statSync(p.videoPath).size : 0;
  const meta = [
    `Title: ${script.meta.title}`,
    `Slug: ${script.meta.slug}`,
    `Channel: ${script.meta.channel || "-"}`,
    `Story: ${file}`,
    `Rendered: ${new Date().toISOString()}`,
    `Format: ${width}x${height} @ ${fps}fps, ${duration}s, ${result.frames} frames`,
    `Quality: ${qualityId}`,
    `Graphics: ${result.gl} - ${result.gpu?.renderer || "unknown"}`,
    `Encoding: ${result.seconds.toFixed(1)}s (${(result.seconds / result.frames).toFixed(2)} s/frame)`,
    audio
      ? `Audio: ${audio.lines.length} narration lines, ${audio.captions.length} captions, bed "${audio.mood}", ducked mix`
      : "Audio: silent",
    videoInfo
      ? `Video: ${path.basename(p.videoPath)} ${videoInfo.width}x${videoInfo.height} ${videoInfo.fps.toFixed(2)}fps ` +
        `${videoInfo.duration.toFixed(2)}s ${videoInfo.codec}/${videoInfo.audio} ${(videoInfo.bytes / 1024 / 1024).toFixed(1)}MB`
      : `Video: ${options.noEncode ? "not encoded" : path.basename(p.videoPath)}`,
    `Thumbnail: thumbnail.png`,
    `Warnings (${engineWarnings.length}):`,
    ...(engineWarnings.length ? engineWarnings.map((w) => `  - ${w}`) : ["  - none"]),
  ].join("\n");
  writeFileSync(path.join(p.outDir, "meta.txt"), `${meta}\n`);

  if (!options.keepFrames) cleanFrames(p.outDir);

  return {
    script,
    warnings: engineWarnings,
    outDir: p.outDir,
    videoPath: p.videoPath,
    thumbPath: p.thumbPath,
    scriptCopy: p.scriptCopy,
    audio,
    videoInfo,
    bytes,
    quality: qualityId,
    frames: result.frames,
    gl: result.gl,
    gpu: result.gpu,
    renderMs: Date.now() - started,
    captureSeconds: result.seconds,
    encode: !options.noEncode,
  };
}
