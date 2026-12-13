#!/usr/bin/env python3
"""Music bed + narration -> a ducked, normalised mix.

    python3 src/audio/mix.py --voice out/x/audio/voice.wav --out out/x/audio/mix.wav \
        --duration 53 --mood emotional --stems out/x/audio

The music is synthesised here (chords, drone, pulse, air), so there is no
licensing, no download, and the bed always matches the exact film length.
The narration sets the level and the music ducks under it by an envelope
follower, so words are never buried.
"""
import json
import math
import os
import random
import struct
import sys
import wave

SR = 44100
SEMITONE = lambda m: 440.0 * (2.0 ** ((m - 69) / 12.0))

# mood -> (progression, bar seconds, pulse, brightness)
MOODS = {
    "emotional": ([("A", 2), ("F", 0), ("D", 2), ("E", 0)], 3.4, True, 1.0),
    "tense":     ([("D", 2), ("A#", 0), ("G", 2), ("A", 0)], 3.0, True, 0.8),
    "uplifting": ([("C", 0), ("G", 0), ("A", 2), ("F", 0)], 3.0, True, 1.15),
    "calm":      ([("F", 0), ("C", 0), ("D", 2), ("A#", 0)], 4.0, False, 0.85),
    "neutral":   ([("C", 0), ("A", 2), ("F", 0), ("G", 0)], 3.6, False, 1.0),
    "none":      ([], 4.0, False, 1.0),
}

ROOT_NOTE = {"C": 48, "C#": 49, "D": 50, "D#": 51, "E": 52, "F": 53, "F#": 54,
             "G": 55, "G#": 56, "A": 57, "A#": 58, "B": 59}

TRIAD = {0: [0, 4, 7], 2: [0, 3, 7]}  # 0 = major, 2 = minor


def read_wav(path):
    w = wave.open(path, "rb")
    n, ch, sw, sr = w.getnframes(), w.getnchannels(), w.getsampwidth(), w.getframerate()
    raw = w.readframes(n)
    w.close()
    if sw != 2:
        raise SystemExit(f"{path}: expected 16-bit wav")
    if sr != SR:
        raise SystemExit(f"{path}: expected {SR} Hz, got {sr}")
    data = struct.unpack("<%dh" % (n * ch), raw)
    left = [0.0] * n
    right = [0.0] * n
    if ch == 1:
        for i in range(n):
            v = data[i] / 32768.0
            left[i] = right[i] = v
    else:
        for i in range(n):
            left[i] = data[i * 2] / 32768.0
            right[i] = data[i * 2 + 1] / 32768.0
    return left, right


def write_wav(path, left, right, peak=0.95):
    n = len(left)
    hi = max(1e-9, max(max(abs(v) for v in left), max(abs(v) for v in right)))
    g = peak / hi
    buf = bytearray()
    for i in range(n):
        l = max(-1.0, min(1.0, math.tanh(left[i] * g * 1.05)))
        r = max(-1.0, min(1.0, math.tanh(right[i] * g * 1.05)))
        buf += struct.pack("<hh", int(l * 32767), int(r * 32767))
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    w = wave.open(path, "wb")
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(bytes(buf))
    w.close()
    return g


def synth_music(total, mood):
    left = [0.0] * total
    right = [0.0] * total
    dur = total / SR
    prog, bar, pulse, bright = MOODS.get(mood, MOODS["neutral"])
    if not prog:
        return left, right

    # 1. low drone with a slow swell
    for f, g in [(55.0, 0.15), (82.41, 0.07), (110.0, 0.05)]:
        inc = 2 * math.pi * f / SR
        for i in range(total):
            t = i / SR
            env = min(1.0, t / 2.0) * (0.78 + 0.22 * math.sin(2 * math.pi * 0.085 * t + f * 0.01))
            v = math.sin(inc * i) * g * env
            left[i] += v
            right[i] += v * 0.97

    # 2. pads: one chord per bar, open voicing, slow attack and release
    for b in range(int(dur / bar) + 1):
        name, quality = prog[b % len(prog)]
        root = ROOT_NOTE[name]
        notes = [root + n for n in TRIAD[quality]] + [root + 12]
        start = b * bar
        length = int(min(bar + 1.5, dur - start) * SR)
        if length <= 0:
            continue
        for j, midi in enumerate(notes):
            f = SEMITONE(midi)
            inc = 2 * math.pi * f / SR
            gain = (0.05 if j < 2 else 0.032) * bright * (0.75 + 0.25 * min(1.0, start / max(1.0, dur * 0.7)))
            pan = (j - 1.5) / 1.5 * 0.45
            i0 = int(start * SR)
            for k in range(length):
                t = k / SR
                a = min(1.0, t / 0.6) * min(1.0, max(0.0, (bar + 1.5 - t) / 1.3))
                v = (math.sin(inc * k) + 0.16 * math.sin(2 * inc * k)) * gain * a
                idx = i0 + k
                if idx < total:
                    left[idx] += v * (1 - pan) * 0.5 + v * 0.5
                    right[idx] += v * (1 + pan) * 0.5 + v * 0.5

    # 3. a soft pulse marking the pace
    if pulse:
        t = 1.2
        while t < dur - 1.5:
            n = int(0.4 * SR)
            i0 = int(t * SR)
            ph = 0.0
            for k in range(n):
                tt = k / SR
                f = 62.0 * math.exp(-tt * 8.0) + 34.0
                ph += 2 * math.pi * f / SR
                v = math.sin(ph) * 0.12 * math.exp(-tt * 7.0)
                if i0 + k < total:
                    left[i0 + k] += v
                    right[i0 + k] += v
            t += bar / 2

    # 4. air: very quiet room tone
    rnd = random.Random(4)
    lp = 0.0
    for i in range(total):
        lp += (rnd.uniform(-1, 1) - lp) * 0.012
        left[i] += lp * 0.05
        right[i] += lp * 0.045
    return left, right


def duck(voice, music, amount=0.7):
    env = 0.0
    out = [0.0] * len(music)
    for i in range(len(music)):
        a = abs(voice[i]) if i < len(voice) else 0.0
        env += (a - env) * (0.0025 if a > env else 0.00035)
        out[i] = music[i] * (1.0 - amount * min(1.0, env * 7.0))
    return out


def option(args, name, fallback=None):
    for i, a in enumerate(args):
        if a == name and i + 1 < len(args):
            return args[i + 1]
        if a.startswith(name + "="):
            return a.split("=", 1)[1]
    return fallback


def rms(buf):
    return math.sqrt(sum(v * v for v in buf) / max(1, len(buf)))


def main():
    argv = sys.argv[1:]
    voice_path = option(argv, "--voice")
    out_path = option(argv, "--out")
    duration = float(option(argv, "--duration", "0"))
    mood = option(argv, "--mood", "emotional")
    stems = option(argv, "--stems", os.path.dirname(out_path or "") or ".")
    music_db = float(option(argv, "--music-db", "-30"))
    duck_amount = float(option(argv, "--duck", "0.72"))
    music_on = "--no-music" not in argv and mood != "none"
    if not voice_path or not out_path:
        raise SystemExit("usage: mix.py --voice voice.wav --out mix.wav --duration 53 [--mood emotional]")

    voice_l, voice_r = read_wav(voice_path)
    voice_dur = len(voice_l) / SR
    total = int((max(duration, voice_dur) + 0.7) * SR)
    voice_l += [0.0] * max(0, total - len(voice_l))
    voice_r += [0.0] * max(0, total - len(voice_r))

    music_l, music_r = synth_music(total, mood if music_on else "none")

    # narration first, then the bed relative to it: voice -18 dBFS RMS,
    # music -30 dBFS RMS before ducking.
    v_rms = max(1e-6, math.sqrt((rms(voice_l) ** 2 + rms(voice_r) ** 2) / 2))
    v_gain = (10 ** (-18 / 20)) / v_rms
    voice_l = [v * v_gain for v in voice_l]
    voice_r = [v * v_gain for v in voice_r]

    if music_on:
        m_rms = max(1e-6, math.sqrt((rms(music_l) ** 2 + rms(music_r) ** 2) / 2))
        m_gain = (10 ** (music_db / 20)) / m_rms
        music_l = duck(voice_l, [v * m_gain for v in music_l], duck_amount)
        music_r = duck(voice_r, [v * m_gain for v in music_r], duck_amount)
    else:
        m_gain = 0.0
        music_l = [0.0] * total
        music_r = [0.0] * total

    left = [voice_l[i] + music_l[i] for i in range(total)]
    right = [voice_r[i] + music_r[i] for i in range(total)]

    # short fades at both ends so the bed never starts with a click
    fi = int(0.15 * SR)
    fo = int(1.2 * SR)
    for buf in (voice_l, voice_r, music_l, music_r):
        for i in range(min(fi, total)):
            buf[i] *= i / fi
        for i in range(min(fo, total)):
            buf[total - 1 - i] *= i / fo
    left = [voice_l[i] + music_l[i] for i in range(total)]
    right = [voice_r[i] + music_r[i] for i in range(total)]

    g = write_wav(out_path, left, right)
    if stems:
        write_wav(os.path.join(stems, "stem-voice.wav"), [v * g for v in voice_l], [v * g for v in voice_r], peak=0.99)
        write_wav(os.path.join(stems, "stem-music.wav"), [v * g for v in music_l], [v * g for v in music_r], peak=0.99)
    with open(os.path.join(stems or ".", "mix.json"), "w") as fh:
        json.dump({
            "mood": mood if music_on else "none", "musicDb": music_db, "duck": duck_amount,
            "gain": round(g, 3), "samples": total, "seconds": round(total / SR, 2),
            "voiceSeconds": round(voice_dur, 2), "out": out_path,
        }, fh, indent=1)
    print(f"mix: {total/SR:.2f}s  voice {voice_dur:.2f}s  bed {mood if music_on else 'off'}  x{g:.2f} -> {out_path}")


if __name__ == "__main__":
    main()
