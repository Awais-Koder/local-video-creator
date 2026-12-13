# Generative 3D Video Studio

A local studio that turns an idea into a finished vertical video:

```
idea -> AI script (JSON) -> queue -> 3D render -> voice + captions + music -> QC -> publish
```

No AI video generation, no cloud render, no paid services. Three.js scene, GSAP
timeline, headless Chrome captures every frame on your GPU, FFmpeg encodes,
edge-tts speaks the narration, SQLite records every film and every upload.

The engine is **generic**: nothing in it is written for one video. A script only
chooses library items (sets, characters, props, actions, camera moves) and
times. Add a channel preset and you have a different kind of video from the same
engine.

| done | what |
|---|---|
| Phase 1 | engine, `room` set, mannequin + GLTF characters, 14 actions, camera moves, counters, text, popups, fades, spotlight, thumbnails, GPU render pipeline |
| Phase 2 | AI script writer (OpenRouter/DeepSeek) + prompt from the live library, idea bank, render queue, auto QC, edge-tts voice-over, word-timed captions, ducked music bed |
| Phase 3 | `cafe` set, `cup`/`phone`/`plant` props, `wave`/`point`/`checkPhone` actions, channel presets, YouTube + Facebook publishing, SQLite record |
| Reel build | `street` set (rain option), `slipFall`/`clap` actions, torn costume, `sky` beats (night -> dawn -> morning), camera `dist` |

---

## 1. Setup on a fresh laptop

Requirements: **Node.js 18+**, **Chrome or Chromium**, **FFmpeg**, **python3 with edge-tts**.

```bash
# 1. Node packages (three, gsap, puppeteer-core - about 40 MB)
npm install

# 2. Chrome (headless render). Debian/Ubuntu/Mint:
sudo apt install -y chromium-browser     # or install Google Chrome
#    then check config/render.json -> chrome.executablePath

# 3. FFmpeg / FFprobe, one copy for all projects
mkdir -p ../shared/tools
ln -sfn ../../2dvids/tools/ffmpeg ../shared/tools/ffmpeg
curl -L -o /tmp/ff.tar.xz https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz
tar -xJf /tmp/ff.tar.xz -C /tmp && cp /tmp/ffmpeg-*-static/ffprobe ../shared/tools/
chmod +x ../shared/tools/ffprobe

# 4. Voice (free, offline after the first run)
python3 -m pip install --user edge-tts     # or: uv tool install edge-tts

# 5. AI key (one line, never committed)
cp .env.example .env && nano .env          # put OPENROUTER_API_KEY=...
```

The engine finds binaries in this order:
`config/render.json` -> `$FFMPEG_BIN` / `$FFPROBE_BIN` -> `../shared/tools` ->
`../2dvids/tools` -> `PATH`. Nothing is installed twice. Fonts are local
(`assets/fonts/*.woff2`, SIL Open Font License) so renders work offline.

## 2. Make a video

```bash
npm run write  -- --channel story --next          # AI writes the script into queue/
npm run write  -- --channel story --next --mock   # no key needed: local template writer
npm run queue                                      # render + voice + QC, one film at a time
npm run publish -- <slug>                          # YouTube + Facebook, recorded in SQLite
```

One script by hand:

```bash
npm run render -- stories/startup_pact.json        # ~2 min for a 60 s film on the GPU
npm run still  -- stories/startup_pact.json --at 12,35,57 --thumb
npm run voice  -- queue/my_story.json              # narration + captions + mix only
```

Output per film in `out/<slug>/`:

| file | content |
|---|---|
| `video.mp4` | H.264 High, yuv420p, AAC 128k, faststart |
| `thumbnail.png` | best frame + big title (720x1280) |
| `meta.txt` | title, format, timings, GPU, warnings |
| `script.json` | the exact script the page rendered (with captions) |
| `captions.json` | word timings + caption lines (`audio/`) |
| `audio/mix.wav` | voice + music, ducked and normalised |
| `qc.json` | every measured check |
| `publish.json` | title, description, tags for YouTube/Facebook |

## 3. The AI script writer

`npm run write -- --channel <id> --next|--idea <id>|--title "..." --premise "..."`

- **Provider**: `config/ai.json` -> `openrouter` (default model
  `deepseek/deepseek-chat`) or `deepseek` direct. Keys live in `.env`.
- **The prompt is generated from the library** (`src/ai/prompt.js` +
  `src/library/blueprint.js`): the model only sees sets, positions, anchors,
  props, actions and camera moves that really exist. It cannot invent an item.
- **Validation + repair loop**: the reply is checked against the library and the
  film's word budget. Errors go back to the model with a "fix these" note, up to
  `fixAttempts` times. The raw reply of a failed attempt is saved to
  `queue/failed/` for debugging.
- **`--print-prompt`** prints the exact prompt, so you can paste it into any
  chat window by hand:

  ```bash
  npm run prompt -- --channel explainer --idea why_ice_floats
  ```
- **`--mock`** writes a valid script from a local template, with no network. Use
  it to test the pipeline, or as a worked example of the format.

The idea bank lives in `stories/ideas.json` and in SQLite:

```bash
npm run ideas -- --seed
npm run ideas -- --list --channel story
npm run ideas -- --add --channel list --title "..." --premise "..."
```

## 4. Channels = types of video

A channel is one file in `config/channels/`: voice, pace, tone, length, look,
music, hashtags, call to action, allowed sets, YouTube category.

```json
{
  "id": "explainer", "name": "Plain Answers", "format": "explainer",
  "voice": "en-US-AriaNeural", "voiceRate": "+2%", "duration": [30, 45],
  "tone": "clear, friendly, concrete", "set": "cafe",
  "allowedSets": ["cafe", "room"], "music": "uplifting",
  "style": { "accent": "#57d0ff", "look": "cool", "caption": "plain" },
  "hashtags": ["#explained", "#learn"], "cta": "Follow for one clear answer a day."
}
```

Shipped: `story` (night room, emotional, 20-30 s), `explainer` (bright cafe,
numbered points, 20-30 s), `list` (five counted items, fast cuts, 20-30 s) and
`story-hd` (the story channel at 1080x1920). Copy a file, change it, done.

**Aspect** is a channel property: `"aspect": "9:16"` (720x1280) or
`"9:16-hd"` (1080x1920). The overlay is laid out for 720x1280 and scales with
the frame, so a higher vertical resolution is a one-word change. Only 9:16
shapes are listed on purpose: another ratio would need a new layout, not a new
number.

A new channel with no ideas of its own reuses an unused idea from a channel with
the same `format`, so a new type of film can be produced on day one.

`style.look` (`warm|cool|neutral|night`) changes the scene tint and exposure;
`style.caption` (`box|plain`) changes the caption treatment; `style.accent`
tints the caption bar.

## 5. Voice, captions, music

Per film, automatically (`src/audio/prepare.js`):

1. **edge-tts** speaks the script's `voiceover` lines, no key and no cost.
2. **Word boundaries** map back to the script lines.
3. **Captions** are cut from the real spoken words (`src/audio/captions.js`),
   punctuation restored from the script, max 6 words / 34 characters per line.
4. **Music** is synthesised (`src/audio/mix.py`): chords, drone, pulse and air
   per mood (`emotional|tense|uplifting|calm|neutral|none`), then **ducked**
   under the narration by an envelope follower and normalised to about -14 LUFS.

If the narration runs longer than the script, the film is extended to hold it.
If edge-tts is missing, the film still renders, silent, with a warning.

## 6. Queue and QC

```bash
npm run queue                          # one pass over queue/*.json
npm run watch                          # keep running; render new files as they land
npm run queue -- --limit 2 --quality low
```

Each script: **preflight** (is every action, prop, camera move and character in
the library?) -> render -> measure -> one retry if the measurement fails -> move
to `queue/done/` or `queue/failed/` -> record in SQLite.

Preflight rejects a script before any GPU time is spent, with a readable reason,
for example:

```
unknown prop type "desk"; t=0.5s: unknown action "danceBreak" (have: idle, walk, sit, ...);
t=3s: unknown camera move "dolly-zoom-crash"; t=6s: beat targets unknown character "GHOST"
```

That reason is stored on the video row (`status = failed`) and in the `jobs`
table (`stage = preflight`), and the batch continues with the next script.

QC (`src/qc/qc.js`) measures the finished file, not the intention:

| check | rule |
|---|---|
| resolution, fps, codec | must match the script |
| duration | within 0.45 s of the script |
| audio stream | present when the script has narration |
| loudness | -26 .. -9 LUFS integrated |
| true peak | below -0.1 dBFS |
| black gap | no black segment over 0.8 s inside the film |
| captions | exist, inside the film, no overlap, max 7 words |

## 7. Publish (YouTube + Facebook)

The upload code is ported from `2dvids/studio/ui/social.mjs`, and by default it
reads the **same secrets file**, so an already-connected channel keeps working
(`config/publish.json` -> `secretsFile`).

```bash
# once
npm run publish -- --yt-id <client-id> --yt-secret <client-secret>
npm run publish -- --connect-youtube          # prints a URL, waits for the callback
npm run publish -- --facebook-token <user-token>
npm run publish -- --facebook-pages
npm run publish -- --facebook-page <page-id>

# per film
npm run publish -- my_slug                       # both platforms, public
npm run publish -- my_slug --platform youtube --privacy unlisted
npm run publish -- my_slug --schedule 2026-12-14T18:00
npm run publish -- --pending --platform youtube  # everything not yet uploaded
npm run publish -- my_slug --dry-run             # show the payload, upload nothing
```

The YouTube redirect URI for the Google Cloud OAuth client is
`http://127.0.0.1:4780/api/social/youtube/callback`.

## 8. The record (SQLite)

`data/studio.db`, through Node's built-in `node:sqlite` (nothing to compile).

| table | rows |
|---|---|
| `ideas` | the idea bank + which idea became which film |
| `videos` | one row per film: paths, size, duration, quality, QC, render time |
| `uploads` | one row per platform per film, **unique(video_id, platform)** |
| `jobs` | every render attempt, with the error if it failed |

```bash
npm run db                # counts + the latest films
npm run db -- --videos    # every film, with its uploads or its failure reason
npm run db -- --uploads   # the upload proof: platform id + URL
npm run db -- --jobs      # render attempts, including preflight rejections
npm run verify            # does every row match the MP4 on disk? (exits 1 on a mismatch)
```

A film that is already on a platform is never sent again unless you pass
`--force` (which replaces the row). The `(video_id, platform)` unique key is the
last line of defence: a second insert throws
`youtube is already recorded for "<slug>" (one upload per video + platform)`.
`npm run db -- --forget-upload <id>` also removes a record, so a video can be
published again.

## 9. How it works

```
JSON -> normalizeScript()      validate + repair, collect warnings
     -> sets/characters/props  build the scene once
     -> resolveBeats()         who moves where, path + lane, visibility,
                               camera keyframes, door + prop state
     -> buildTimeline()        ONE paused GSAP timeline (camera, overlays, spotlight, captions)
     -> renderAt(t)            tl.time(t) + poses + door + composer.render()
```

`renderAt(t)` is a pure function of time: any frame can be rendered in any
order, which is what makes the capture deterministic. Character actions are
sampled from progress, never integrated frame to frame.

**Hardware GPU is the default.** Chrome runs through ANGLE on the Mesa OpenGL
driver. The render log and `meta.txt` print the real renderer string, e.g.
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-U), OpenGL 4.6)`.

| backend | frame capture | s/frame | 60 s film (1800 frames) |
|---|---|---|---|
| GPU (`gl`) | JPEG q95 | **0.067** | **~2 minutes** |
| GPU (`gl`) | PNG | 0.25 - 0.28 | ~8 minutes |
| software (`swiftshader`) | PNG | 0.50 | ~15 minutes |

If the GPU cannot start, the render logs a warning and retries with SwiftShader.
Force software with `--gl swiftshader`. The same machine, backend and script
produce byte-identical frames.

## 10. Script format

See **[stories/SCHEMA.md](stories/SCHEMA.md)**. Short version:

```json
{
  "meta": { "title": "The Pact", "duration": 60, "fps": 30, "resolution": [720, 1280],
            "channel": "story", "music": "emotional",
            "style": { "accent": "#ffb15c", "look": "warm", "caption": "box" } },
  "set": { "id": "room" },
  "characters": [{ "id": "YOU", "model": "mannequin", "color": "#ff7a1a", "at": "seatA" }],
  "props": [{ "id": "laptopYOU", "type": "laptop", "at": "table", "offset": [-0.42, 0, -0.28] }],
  "beats": [
    { "t": 0,  "dur": 3, "action": "sit", "who": "YOU", "to": "seatA" },
    { "t": 3,  "dur": 5, "counter": { "from": 1000000, "to": 0, "label": "THE COMPANY" } },
    { "t": 8,  "dur": 4, "camera": "push-in", "to": "table" },
    { "t": 55, "dur": 4, "text": "KEEP THE ONE WHO STAYED.", "style": "title" },
    { "t": 58, "dur": 2, "fade": "out" }
  ],
  "voiceover": [{ "t": 0.4, "line": "..." }],
  "publish": { "title": "...", "description": "...", "hashtags": ["..."] }
}
```

Unknown actions, props, characters, sets or camera moves produce a console
warning and are skipped. **A bad script never crashes a render.**

## 11. Extending the library

Each item is one small module plus one line in its `index.js`. Adding one cannot
break existing scripts.

| what | where | contract |
|---|---|---|
| Action | `src/library/actions/<name>.js` | `{ id, meta:{moves?}, sample({p,time,phase,...}) -> { pose } }` |
| Set | `src/library/sets/<name>.js` | `build({quality}) -> { group, positions, anchors, obstacles?, doors?, update? }` |
| Prop | `src/library/props/<name>.js` | `build({params,quality}) -> { object, update? }` |
| Character | `src/library/characters/<name>.js` | `build({color,height}) -> { root, bones, setPose(pose), height }` |
| Camera move | `src/library/cameras/moves.js` | `solve(fromPose, target) -> toPose` |

Pose = `{ hips: [rx, ry, rz], ..., rootY }` in degrees. Bones: `hips spine chest
neck head shoulderL/R upperArmL/R forearmL/R handL/R thighL/R shinL/R footL/R`.

Obstacles are footprints `{ minX, maxX, minZ, maxZ, top }`: characters route
around them and the camera rides over them instead of clipping through a table.

Your own rigged model: drop a GLB in `assets/models/`, then
`{ "model": "gltf", "file": "assets/models/hero.glb", "color": "#ff7a1a" }`.
Bones are matched by name (Mixamo naming works). Missing file -> warning +
mannequin fallback.

## 12. Current limitations (honest list)

- **Mannequins, not humanoid actors.** The built-in character is a procedural
  capsule mannequin: readable and riggable, not a realistic human. Drop in a
  rigged GLB for real characters.
- **Three sets.** `room` (night interior), `cafe` (bright interior) and `street`
  (night road: kerbs, lamps, SAFE/RISK signs, buildings, lit door at the end).
  All procedural, so nothing is downloaded. A camera beat can carry `dist` to
  frame a big place: `{"camera": "pan", "to": "signSafe", "dist": 6}`.
- **The music is synthesised**, not licensed tracks. It is a bed, not a score.
  Point `music` at a file (`{"file": "assets/music/x.mp3"}`) when you have one.
- **Crowds at a door overlap.** Keep group sizes at 3 or fewer for clean shots.
- **The camera cuts, it does not always glide.** When a beat names a subject more
  than 1.5 m from the current one, the engine cuts to a wide shot of the new
  subject and then plays the move. Deliberate film language.
- **Publishing is untested against live accounts here.** The code is the same
  path `2dvids` already uses, but this build could not send a real upload.

## 13. Troubleshooting

| symptom | fix |
|---|---|
| `Cannot find "ffmpeg"` | set `FFMPEG_BIN`, or create `../shared/tools/ffmpeg` |
| `Cannot find Chrome` | set `config.chrome.executablePath` or `CHROME_PATH` |
| `No OPENROUTER_API_KEY` | put it in `.env`, or use `--mock` / `--print-prompt` |
| `no Python with edge-tts` | `python3 -m pip install --user edge-tts`, or set `EDGE_TTS_PYTHON` |
| Render is very slow | `--quality low`, or check the GPU line in the log |
| QC says `duration` | the narration is longer than the film; the film is extended automatically, render again |
| Text looks plain | check `assets/fonts/*.woff2` exist (Bebas Neue + Inter) |
| A beat does nothing | look for `[engine] ... skipped` in the log and in `meta.txt` |

## 14. Put it on GitHub

The repo is already a git repo on branch `main`, with one commit. Rendered
films, the database, `node_modules` and every `.env` stay out of git (see
`.gitignore`).

```bash
# first time: create an empty repo on github.com, then
git remote add origin git@github.com:<your-name>/videos-creator.git
git push -u origin main
```

After a clone, install and run:

```bash
npm install          # three, gsap, puppeteer-core
cp .env.example .env # add OPENROUTER_API_KEY if you want the AI writer
npm run render -- stories/one_chair_two_dreams.json
```

You also need FFmpeg and a Chrome build; see section 2.
