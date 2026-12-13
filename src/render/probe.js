/**
 * File probe for finished renders.
 *
 * Uses ffprobe when it is installed, otherwise parses `ffmpeg -i` output.
 * ffprobe is optional: Phase 1 renders only need the numbers for the log and
 * meta.txt, and Phase 2 QC can require ffprobe explicitly.
 */
import { spawnSync } from "node:child_process";

function runProbe(bin, args) {
  const r = spawnSync(bin, args, { encoding: "utf8", maxBuffer: 1024 * 1024 * 8 });
  return { status: r.status, stdout: r.stdout || "", stderr: r.stderr || "" };
}

function parseFfmpegInfo(text) {
  const duration = /Duration:\s*(\d+):(\d+):(\d+\.\d+)/.exec(text);
  const video = /Stream #\d+:\d+.*?Video:\s*(\w+).*?,\s*(\d{2,5})x(\d{2,5})/.exec(text);
  const fps = /,\s*([\d.]+)\s*fps/.exec(text);
  const audio = /Stream #\d+:\d+.*?Audio:\s*(\w+)/.exec(text);
  const channels = /Audio:.*?,\s*(mono|stereo)/.exec(text);

  return {
    duration: duration
      ? Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3])
      : 0,
    width: video ? Number(video[2]) : 0,
    height: video ? Number(video[3]) : 0,
    fps: fps ? Number(fps[1]) : 0,
    codec: video ? video[1] : null,
    audio: audio ? audio[1] : null,
    audioChannels: channels ? (channels[1] === "stereo" ? 2 : 1) : 0,
    bytes: 0,
    source: "ffmpeg",
  };
}

export function probe(ffprobe, file, { ffmpeg = null, log = console } = {}) {
  if (ffprobe) {
    const r = runProbe(ffprobe, [
      "-v", "error",
      "-print_format", "json",
      "-show_format",
      "-show_streams",
      file,
    ]);
    if (r.status === 0) {
      const data = JSON.parse(r.stdout || "{}");
      const video = (data.streams || []).find((s) => s.codec_type === "video");
      const audio = (data.streams || []).find((s) => s.codec_type === "audio");
      const [num, den] = String(video?.avg_frame_rate || "0/1").split("/").map(Number);
      return {
        duration: Number(data.format?.duration || 0),
        width: video?.width || 0,
        height: video?.height || 0,
        fps: den ? num / den : 0,
        codec: video?.codec_name || null,
        audio: audio ? audio.codec_name : null,
        audioChannels: audio?.channels || 0,
        bytes: Number(data.format?.size || 0),
        source: "ffprobe",
      };
    }
    log.warn(`[probe] ffprobe failed, trying ffmpeg: ${r.stderr.split("\n")[0]}`);
  }

  if (ffmpeg) {
    // ffmpeg -i exits with status 1 but prints the stream table we need
    const r = runProbe(ffmpeg, ["-hide_banner", "-i", file]);
    return parseFfmpegInfo(`${r.stdout}\n${r.stderr}`);
  }

  throw new Error("no ffprobe and no ffmpeg available for the file check");
}
