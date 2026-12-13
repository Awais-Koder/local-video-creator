#!/usr/bin/env python3
"""Synthesise a narration with edge-tts, ONE AUDIO FILE PER LINE.

    <python-with-edge-tts> src/audio/tts.py job.json

job.json:
  { "lines": ["...", "..."], "dir": "out/x/audio/lines",
    "words": "out/x/audio/words.json", "voice": "en-US-GuyNeural",
    "rate": "-4%" }

Why per line: each line is spoken on its own, so a line can be timed, re-spoken
or replaced without touching the others, and the line gaps in the film are the
real pauses of the voice, not a guess. prepare.js concatenates the line files
with silence in between and shifts the word timings by the real line offsets.

Output:
  <dir>/line_000.mp3, line_001.mp3, ...
  words.json:
    { "voice", "rate", "perLine": true,
      "lines": [ { "index", "text", "media", "words": [{ "w", "s", "e" }] } ] }

WordBoundary events give offset/duration in 100-nanosecond ticks, and their
`s`/`e` values are seconds from the START OF THAT LINE. No speech recognition
and no API key: we already know the text.
"""
import asyncio
import json
import os
import sys

import edge_tts


async def speak_line(text, voice, rate, pitch, out_path):
    words = []
    audio_bytes = 0
    comm = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch, boundary="WordBoundary")
    with open(out_path, "wb") as f:
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
                audio_bytes += len(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                start = chunk["offset"] / 1e7
                end = (chunk["offset"] + chunk["duration"]) / 1e7
                words.append({"w": chunk["text"], "s": round(start, 3), "e": round(end, 3)})
    return words, audio_bytes


async def run(job):
    lines = [str(l).strip() for l in job.get("lines", []) if str(l).strip()]
    if not lines:
        raise SystemExit("tts: no lines to speak")
    voice = job.get("voice", "en-US-GuyNeural")
    rate = job.get("rate", "+0%")
    pitch = job.get("pitch", "+0Hz")
    line_dir = job.get("dir") or os.path.join(os.path.dirname(job["words"]), "lines")
    os.makedirs(line_dir, exist_ok=True)
    os.makedirs(os.path.dirname(job["words"]) or ".", exist_ok=True)

    out_lines = []
    total_bytes = 0
    total_words = 0
    for index, text in enumerate(lines):
        media = os.path.join(line_dir, f"line_{index:03d}.mp3")
        words, nbytes = await speak_line(text, voice, rate, pitch, media)
        if not words or nbytes == 0:
            raise SystemExit(f"tts: line {index + 1} came back empty: {text[:60]!r}")
        total_bytes += nbytes
        total_words += len(words)
        out_lines.append(
            {
                "index": index,
                "text": text,
                "media": os.path.basename(media),
                "bytes": nbytes,
                "words": words,
            }
        )
        print(
            f"tts: line {index + 1}/{len(lines)}  {nbytes / 1024:.0f} KB  "
            f"{len(words)} words  {words[0]['s']:.2f}-{words[-1]['e']:.2f}s",
            flush=True,
        )

    with open(job["words"], "w") as f:
        json.dump({"voice": voice, "rate": rate, "perLine": True, "lines": out_lines}, f, indent=1)

    print(f"tts: {voice} {rate}  {total_bytes / 1024:.0f} KB  {total_words} words in {len(lines)} line(s)", flush=True)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit("usage: tts.py job.json")
    with open(sys.argv[1]) as fh:
        asyncio.run(run(json.load(fh)))
