/**
 * Voice-over preparation: narration -> word timings -> captions -> ducked mix.
 *
 * One call per film, all local:
 *   1. edge-tts speaks ONE mp3 PER NARRATION LINE (src/audio/tts.py)
 *   2. the line files are joined with real silence gaps (FFmpeg) into voice.wav,
 *      and every word boundary is shifted by the start of its line
 *   3. caption lines are cut from the real spoken words, so each caption starts
 *      at the onset of its first spoken word
 *   4. the music bed is synthesised and ducked under that voice (mix.py), which
 *      also measures how far the bed drops while the voice is present
 *
 * Outputs in <outDir>/audio/: lines/line_000.mp3, voice.wav, words.json,
 * timeline.json, captions.json, mix.wav, stem-voice.wav, stem-music.wav,
 * duck.json, audio.json.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveBin } from "../render/bins.js";
import { buildCaptions, captionSummary, attachPunctuation } from "./captions.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TTS_PY = path.join(HERE, "tts.py");
const MIX_PY = path.join(HERE, "mix.py");

/** Silence between two narration lines, and before the first one (seconds). */
const LINE_GAP = 0.45;
const LEAD_IN = 0.15;

const clean = (s) => String(s).toLowerCase().replace(/[^a-z0-9']/g, "");

/**
 * Find a Python that has edge_tts installed.
 * Order: config -> $EDGE_TTS_PYTHON -> uv tool install -> python3 that imports it.
 */
export function findEdgePython(config = {}, log = console) {
  const candidates = [
    config?.audio?.python,
    process.env.EDGE_TTS_PYTHON,
    path.join(os.homedir(), ".local/share/uv/tools/edge-tts/bin/python"),
    path.join(os.homedir(), ".local/bin/edge-tts"),
  ].filter(Boolean);

  for (const c of candidates) {
    if (!existsSync(c)) continue;
    const r = spawnSync(c, ["-c", "import edge_tts"], { encoding: "utf8" });
    if (r.status === 0) return c;
  }
  for (const name of ["python3", "python"]) {
    const r = spawnSync(name, ["-c", "import edge_tts"], { encoding: "utf8" });
    if (r.status === 0) return name;
  }
  log.warn?.(
    "[voice] no Python with edge-tts found. Install it once:\n" +
      "  python3 -m pip install --user edge-tts\n" +
      "  or: uv tool install edge-tts\n" +
      "Then set EDGE_TTS_PYTHON to that python. The film still renders, without narration."
  );
  return null;
}

/** Align the script's lines to the spoken words (order + first-word match). */
export function alignLines(lines, spoken) {
  const words = (spoken || []).map((w) => ({ ...w, k: clean(w.w) })).filter((w) => w.k);
  let cursor = 0;
  const out = [];

  lines.forEach((line, index) => {
    const wanted = (String(line).match(/[A-Za-z0-9']+/g) || []).map(clean).filter(Boolean);
    const first = wanted[0];
    let hit = -1;
    if (words[cursor] && words[cursor].k === first) hit = cursor;
    else {
      for (let i = cursor; i < Math.min(words.length, cursor + 14); i++) {
        if (words[i].k === first) {
          hit = i;
          break;
        }
      }
    }
    if (hit >= 0) cursor = hit;
    const startWord = words[cursor];
    const endWord = words[Math.min(words.length - 1, cursor + Math.max(0, wanted.length - 1))];
    const t = startWord ? Math.max(0, startWord.s - 0.06) : 0;
    out.push({
      index,
      line,
      t: Number(t.toFixed(3)),
      end: Number((endWord?.e ?? t + 2).toFixed(3)),
      matched: hit >= 0,
    });
    cursor += Math.max(1, wanted.length);
  });
  return out;
}

function run(bin, args, { log, label }) {
  const r = spawnSync(bin, args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  if (r.status !== 0) {
    throw new Error(`${label} failed (exit ${r.status})\n${(r.stderr || r.stdout || "").trim().slice(0, 2000)}`);
  }
  const text = (r.stdout || "").trim();
  if (text) for (const l of text.split("\n")) log.info(`  ${l}`);
  return r;
}

const probeDuration = (ffprobe, file) => {
  const r = spawnSync(ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], {
    encoding: "utf8",
  });
  const d = Number(String(r.stdout || "").trim());
  if (!Number.isFinite(d) || d <= 0) throw new Error(`ffprobe could not read ${file}`);
  return d;
};

const concatLine = (p) => `file '${String(p).replace(/'/g, "'\\''")}'`;

/**
 * Speak each line, join the line files with silence, and return the absolute
 * word timings plus where each line starts in the joined track.
 */
function buildVoiceTrack({ lines, dir, lineDir, voice, rate, python, ffmpeg, ffprobe, log }) {
  const wordsFile = path.join(dir, "words.json");
  mkdirSync(lineDir, { recursive: true });
  writeFileSync(
    path.join(dir, "tts.json"),
    `${JSON.stringify({ lines, dir: lineDir, words: wordsFile, voice, rate }, null, 1)}\n`
  );
  log.info(`[voice] ${voice} ${rate} - ${lines.length} line(s), synthesised one line at a time`);
  run(python, [TTS_PY, path.join(dir, "tts.json")], { log, label: "edge-tts" });

  const spoken = JSON.parse(readFileSync(wordsFile, "utf8"));
  const spokenLines = Array.isArray(spoken.lines) ? spoken.lines : [];
  if (!spokenLines.length) throw new Error("edge-tts returned no lines");

  // every file in the concat list must share one PCM format
  const silence = (seconds) => {
    const file = path.join(dir, `silence_${seconds.toFixed(2)}.wav`);
    if (!existsSync(file)) {
      run(
        ffmpeg,
        ["-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-t", seconds.toFixed(2), "-c:a", "pcm_s16le", file],
        { log, label: `ffmpeg (silence ${seconds}s)` }
      );
    }
    return file;
  };

  const parts = [];
  const outLines = [];
  const words = [];
  let cursor = LEAD_IN;
  if (LEAD_IN > 0) parts.push(silence(LEAD_IN));

  for (const line of spokenLines) {
    const mp3 = path.join(lineDir, line.media);
    if (!existsSync(mp3)) throw new Error(`missing synthesised line ${line.media}`);
    const wav = path.join(lineDir, line.media.replace(/\.mp3$/, ".wav"));
    run(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", "-i", mp3, "-ar", "44100", "-ac", "2", "-c:a", "pcm_s16le", wav], {
      log,
      label: "ffmpeg (line -> wav)",
    });
    const dur = probeDuration(ffprobe, wav);
    parts.push(wav);
    outLines.push({ index: line.index, text: line.text, start: Number(cursor.toFixed(3)), dur: Number(dur.toFixed(3)) });
    for (const w of line.words) {
      words.push({ w: w.w, s: Number((cursor + w.s).toFixed(3)), e: Number((cursor + w.e).toFixed(3)) });
    }
    cursor += dur + LINE_GAP;
    parts.push(silence(LINE_GAP));
  }

  const listFile = path.join(dir, "concat.txt");
  writeFileSync(listFile, `${parts.map(concatLine).join("\n")}\n`);
  const voiceWav = path.join(dir, "voice.wav");
  run(
    ffmpeg,
    ["-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", listFile, "-c:a", "pcm_s16le", "-ar", "44100", "-ac", "2", voiceWav],
    { log, label: "ffmpeg (join narration lines)" }
  );

  const trackSeconds = probeDuration(ffprobe, voiceWav);
  const timeline = {
    voice,
    rate,
    perLine: true,
    gap: LINE_GAP,
    lead: LEAD_IN,
    trackSeconds: Number(trackSeconds.toFixed(3)),
    voiceEnd: Number((words[words.length - 1]?.e ?? 0).toFixed(3)),
    lines: outLines,
    words,
  };
  writeFileSync(path.join(dir, "timeline.json"), `${JSON.stringify(timeline, null, 1)}\n`);
  log.info(
    `[voice] ${outLines.length} line file(s) joined -> ${path.basename(voiceWav)}  ` +
      `${trackSeconds.toFixed(2)}s, gaps ${LINE_GAP}s`
  );
  return timeline;
}

/**
 * @returns {Promise<null|{mixPath, voiceWav, captions, lines, voiceEnd, duration, dir, duck}>}
 */
export async function prepareAudio({ script, outDir, config = {}, log = console, force = false }) {
  const lines = (script.voiceover || []).map((v) => String(v.line || "").trim()).filter(Boolean);
  const meta = script.meta || {};

  // A film with no narration can still have a music bed. Give the mixer a
  // silent voice track: it then produces the bed alone, at full level.
  if (!lines.length) {
    if (!meta.music) {
      log.info("[voice] no voiceover lines - the film stays silent");
      return null;
    }
    const duration = Number(meta.duration) || 45;
    const dir = path.join(outDir, "audio");
    mkdirSync(dir, { recursive: true });
    const voiceWav = path.join(dir, "voice.wav");
    const mixPath = path.join(dir, "mix.wav");
    const ffmpeg = resolveBin("ffmpeg", config);
    const python = findEdgePython(config, log);
    if (!python) return null;

    run(
      ffmpeg,
      ["-y", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", String(duration), voiceWav],
      { log, label: "silent voice track" }
    );
    run(
      python,
      [
        MIX_PY,
        "--voice", voiceWav,
        "--out", mixPath,
        "--duration", String(duration),
        "--mood", meta.music,
        "--stems", dir,
      ],
      { log, label: "mix.py" }
    );
    // the bed alone has no speech to sit under, so bring it to the same
    // loudness target the films with narration use
    run(
      ffmpeg,
      ["-y", "-loglevel", "error", "-i", mixPath, "-af", "loudnorm=I=-16:TP=-2:LRA=11", path.join(dir, "mix-norm.wav")],
      { log, label: "music loudness" }
    );
    renameSync(path.join(dir, "mix-norm.wav"), mixPath);
    log.info(`[music] no narration - music bed "${meta.music}" only`);
    return {
      mixPath,
      voiceWav,
      captions: [],
      lines: [],
      voiceEnd: 0,
      duration,
      dir,
      duck: null,
      musicOnly: true,
    };
  }

  const voice = meta.voice || config?.audio?.voice || "en-US-GuyNeural";
  const rate = meta.voiceRate || config?.audio?.rate || "+0%";
  const mood = meta.music || "emotional";
  const duration = Number(meta.duration) || 45;

  const dir = path.join(outDir, "audio");
  mkdirSync(dir, { recursive: true });
  const lineDir = path.join(dir, "lines");
  const timelineFile = path.join(dir, "timeline.json");
  const voiceWav = path.join(dir, "voice.wav");
  const mixPath = path.join(dir, "mix.wav");
  const captionsFile = path.join(dir, "captions.json");

  const ffmpeg = resolveBin("ffmpeg", config);
  const ffprobe = resolveBin("ffprobe", config);

  let timeline = null;
  const reusable =
    !force &&
    existsSync(timelineFile) &&
    existsSync(voiceWav) &&
    JSON.parse(readFileSync(timelineFile, "utf8")).lines?.length === lines.length;
  if (reusable) {
    timeline = JSON.parse(readFileSync(timelineFile, "utf8"));
    log.info(`[voice] reusing the existing per-line narration (${timeline.lines.length} line files)`);
  } else {
    const python = findEdgePython(config, log);
    if (!python) return null;
    timeline = buildVoiceTrack({ lines, dir, lineDir, voice, rate, python, ffmpeg, ffprobe, log });
  }

  const spoken = timeline.words || [];
  if (!spoken.length) {
    log.warn("[voice] no word timings - captions skipped");
    return null;
  }

  const punctuated = attachPunctuation(lines.join("\n\n"), spoken);
  const lineTimings = alignLines(lines, punctuated);
  const unmatched = lineTimings.filter((l) => !l.matched);
  if (unmatched.length) log.warn(`[voice] ${unmatched.length} line(s) did not match the spoken words (captions still follow the audio)`);

  const voiceEnd = Number(spoken[spoken.length - 1].e.toFixed(3));
  const captions = buildCaptions(punctuated, { log });
  writeFileSync(
    captionsFile,
    `${JSON.stringify({ voice, rate, lines: lineTimings, captions, words: punctuated }, null, 1)}\n`
  );

  // a film must be long enough to hold its own narration
  const needed = Number((voiceEnd + 1.2).toFixed(1));
  const finalDuration = needed > duration ? needed : duration;
  if (needed > duration) log.warn(`[voice] narration ends at ${voiceEnd.toFixed(1)}s - extending the film to ${finalDuration}s`);

  const python = findEdgePython(config, log);
  if (!python) return null;
  run(
    python,
    [
      MIX_PY,
      "--voice", voiceWav,
      "--out", mixPath,
      "--duration", String(finalDuration),
      "--mood", mood,
      "--stems", dir,
    ],
    { log, label: "mix.py" }
  );

  let duck = null;
  const duckFile = path.join(dir, "duck.json");
  if (existsSync(duckFile)) duck = JSON.parse(readFileSync(duckFile, "utf8"));

  const summary = {
    voice,
    rate,
    mood,
    duration: finalDuration,
    voiceEnd,
    lines: lineTimings.length,
    lineFiles: timeline.lines?.length || 0,
    lineGap: timeline.gap,
    captions: captionSummary(captions),
    duck,
    files: {
      wav: path.basename(voiceWav),
      mix: path.basename(mixPath),
      captions: path.basename(captionsFile),
      timeline: path.basename(timelineFile),
    },
  };
  writeFileSync(path.join(dir, "audio.json"), `${JSON.stringify(summary, null, 1)}\n`);
  log.info(
    `[voice] ${summary.lines} lines, ${summary.captions.lines} captions, ` +
      `speech ${voiceEnd.toFixed(1)}s of ${finalDuration}s, bed "${mood}" -> ${path.basename(mixPath)}`
  );
  if (duck) log.info(`[voice] bed duck: ${duck.musicSpeakDb} dBFS under the voice, ${duck.musicGapDb} dBFS between lines (drop ${duck.dropDb} dB)`);

  return { mixPath, voiceWav, captions, lines: lineTimings, voiceEnd, duration: finalDuration, dir, duck };
}
