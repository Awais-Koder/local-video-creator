/**
 * FFmpeg encode + probe.
 *
 * Frames (PNG sequence) + optional music bed -> H.264 MP4 with AAC audio.
 * When there is no music, a silent AAC track is added so the file is always
 * social-platform ready (and Phase 2 can mux voice over it).
 */
import { spawnSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import path from "node:path";

export function run(bin, args, { log = console, label = "" } = {}) {
  const r = spawnSync(bin, args, { encoding: "utf8", maxBuffer: 1024 * 1024 * 32 });
  if (r.status !== 0) {
    throw new Error(
      `${label || bin} failed (exit ${r.status})\n${r.stderr || r.stdout || ""}`.slice(0, 4000)
    );
  }
  return r;
}

export function encodeVideo({
  ffmpeg,
  outDir,
  fps,
  videoPath,
  musicFile = null,
  crf = 19,
  preset = "medium",
  audioBitrate = "128k",
  duration,
  frameExt = "png",
  log = console,
}) {
  const pattern = path.join(outDir, "frames", `frame_%05d.${frameExt === "jpg" ? "jpg" : "png"}`);
  const args = ["-y", "-hide_banner", "-loglevel", "error"];

  args.push("-framerate", String(fps), "-i", pattern);

  const hasMusic = musicFile && existsSync(musicFile);
  if (hasMusic) {
    args.push("-stream_loop", "-1", "-i", musicFile);
  } else {
    args.push("-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo");
  }

  args.push(
    "-map", "0:v:0",
    "-map", "1:a:0",
    "-c:v", "libx264",
    "-preset", preset,
    "-crf", String(crf),
    "-pix_fmt", "yuv420p",
    "-profile:v", "high",
    "-level", "4.1",
    "-g", String(fps * 2),
    "-keyint_min", String(fps),
    "-sc_threshold", "0",
    "-c:a", "aac",
    "-b:a", audioBitrate,
    "-ar", "44100",
    "-ac", "2",
    "-shortest",
    "-movflags", "+faststart",
    "-t", String(duration),
    videoPath
  );

  log.info(`[encode] ffmpeg ${hasMusic ? "with music" : "silent track"} -> ${path.basename(videoPath)}`);
  run(ffmpeg, args, { log, label: "ffmpeg encode" });

  const size = existsSync(videoPath) ? statSync(videoPath).size : 0;
  if (!size) throw new Error("ffmpeg produced no output file");
  return { path: videoPath, bytes: size, hasMusic };
}
