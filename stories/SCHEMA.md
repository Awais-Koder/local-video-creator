# Beat script format (v1)

A beat script is plain JSON. The engine reads it, builds the scene and the
timeline, and renders. You never write JavaScript for a video.

Everything is optional except `meta`, `set` and `beats`. Missing or wrong
values are repaired and written to the render log (and to `meta.txt`). Unknown
library items are skipped with a warning, so a broken script still renders.

---

## Top level

```jsonc
{
  "meta": {
    "title": "The Pact",          // used for logs + thumbnail default
    "slug": "startup_pact",       // output folder name (auto from title if missing)
    "duration": 60,               // seconds, 1..600
    "fps": 30,                    // 1..60
    "resolution": [720, 1280],    // even numbers (H.264)
    "quality": "medium",          // low | medium | high (CLI --quality overrides)
    "thumbnail": {
      "t": 57.6,                  // which frame to grab
      "title": "KEEP THE ONE WHO STAYED",
      "subtitle": "A 60-second story"
    },
    "channel": "story",           // optional: which channel preset made it
    "aspect": "9:16",             // 9:16 = 720x1280, 9:16-hd = 1080x1920 (channel decides)
    "voice": "en-US-GuyNeural",   // optional: edge-tts voice (else the channel's)
    "voiceRate": "-4%",           // optional: edge-tts rate
    "music": "emotional",         // bed mood: emotional|tense|uplifting|calm|neutral|none
    "style": {                    // optional look (else the channel's)
      "accent": "#ffb15c",        // tints captions and cards
      "look": "warm",             // warm|cool|neutral|night (tint + exposure)
      "caption": "box"            // box|plain
    }
  },
  "set": { "id": "room" },        // or just "room"
  "characters": [ ... ],
  "props": [ ... ],
  "beats": [ ... ],
  "voiceover": [ { "t": 0, "line": "..." } ],   // narration, one line per idea
  "captions": [ { "t": 0.4, "dur": 1.8, "text": "..." } ],  // written by the audio step
  "publish": { "title": "...", "description": "...", "hashtags": ["..."] }
}
```

### Narration, captions and music (Phase 2)

`voiceover` is the only thing you write by hand. The pipeline speaks it, measures
where every word lands, cuts the `captions` from the real audio and mixes the
music bed under it. All of it is written to `out/<slug>/audio/`.

- `voiceover[].t` is when the line is meant to start. The captions follow the
  **spoken** words, not this number, so a fast or slow read stays in sync.
- `music` is a mood name (`emotional`, `tense`, `uplifting`, `calm`, `neutral`,
  `none`) synthesised by `src/audio/mix.py`. Use
  `{ "file": "assets/music/x.mp3", "gain": -18 }` for your own track.
- The narration sets the level (-18 dBFS RMS). The bed sits at -30 dBFS and
  ducks further under every word.
- If the speech runs longer than `meta.duration`, the film is extended so the
  last word is never cut.

`publish` is what YouTube and Facebook get. The AI writes it; a hand-written
script can skip it and fall back to `meta.title` + the channel's copy.
}
```

---

## Characters

```jsonc
{
  "id": "YOU",                   // unique; every beat refers to this id
  "model": "mannequin",          // "mannequin" | "gltf"
  "color": "#ff7a1a",            // body colour (any hex)
  "height": 1.0,                 // 0.6 .. 1.3 scale
  "at": "seatA",                 // named position in the set
  "facing": "table",             // optional: face another position/anchor
  "torn": false                 // optional: torn, dirty clothes with rips
}
```

`torn: true` is a build-time look, so a clean-to-torn change is two characters:
hide the clean one and show the torn one at the same position (see
`stories/safe_vs_risk.json`).

`model: "gltf"` also takes `"file": "assets/models/hero.glb"`. If the file is
missing the engine warns and uses the mannequin.

---

## Props

```jsonc
{
  "id": "laptopYOU",             // unique; used by "prop" beats
  "type": "laptop",              // see PROP list
  "at": "table",                 // anchor (table/lamp/door/window) or position
  "offset": [-0.42, 0, -0.28],   // metres, added to the anchor
  "rotation": [0, 180, 0],       // degrees
  "scale": 1,
  "color": "#c8b070",            // optional per-prop tint
  "screen": "#4ea9ff",           // laptop screen accent
  "t": 0,                        // appears at this time (hidden before)
  "params": {}                   // prop specifics, see below
}
```

| prop | params |
|---|---|
| `table` | `width`, `depth`, `height` |
| `chair` | – |
| `laptop` | `accent` (screen colour), `mode` (`code` \| `chart`) |
| `cashStack` | `bundles` (1..8) |
| `door` | `color`, `open` |
| `lamp` | `color`, `intensity` |

---

## Beats

A beat is an object with a time `t` (seconds) and **exactly one op**
(`action`, `camera`, `counter`, `popup`, `text`, `fade`, `spotlight`, `prop`,
`caption`, `marker`, `sky`, or `show`/`hide`).

`dur` is the length of the beat in seconds (default 2).

### Action

```jsonc
{ "t": 0, "dur": 3, "action": "sit", "who": "YOU", "to": "seatA" }
{ "t": 8, "dur": 4, "action": "leaveThroughDoor", "who": ["F1","F2","F3"] }
```

`who`: one id or an array. `to`: a position name or another character id
(alias: `at`).

| action | moving? | what it does |
|---|---|---|
| `idle` | no | stand, breathe, small sway |
| `walk` | yes | walk to `to` (routes around the table) |
| `sit` | yes | walk to the seat, lower into it |
| `stand` | yes | rise from the seat and walk to `to` |
| `type` | no | seated at the laptop, hands working, head nods |
| `handshake` | no | both characters raise their right arm and shake |
| `headDown` | no | dejected: head down, shoulders dropped |
| `lookAtCamera` | no | turn the head toward the camera |
| `celebrate` | no | both arms up, small jump |
| `enterDoor` | yes | come in from outside through the door |
| `leaveThroughDoor` | yes | walk to the door, out, then hide |

Movement is constant speed along a polyline. The engine adds a lane offset per
character so a group does not walk in one line.

### Camera

```jsonc
{ "t": 10, "dur": 5, "camera": "push-in", "to": "table", "ease": "power2.inOut" }
```

| move | result |
|---|---|
| `static` | hold framing (retarget if `to` is given) |
| `push-in` | dolly to 3.2 m from the target |
| `pull-back` | widen to 6.3 m |
| `orbit` | arc 30 degrees around the target |
| `pan` | slide to another subject |
| `close-up` | 1.75 m portrait at head height |

`to` = position / anchor / character id. If the new subject is more than 1.5 m
from the current one the engine **cuts** to a wide shot of it, then plays the
move.

Add `"dist"` in metres to frame a big place. Rooms need 2-6 m; an open street
needs 8-14 m.

```jsonc
{ "t": 3, "dur": 2.4, "camera": "pan", "to": "signSafe", "dist": 7 }
```

### Sky (time of day)

```jsonc
{ "t": 20, "dur": 3.5, "sky": "dawn" }
```

Blends the background, fog, exposure and the main lights over `dur` seconds.
Values: `night`, `dawn`, `morning`. No sky beat = the channel look stays as is.

### Counter

```jsonc
{ "t": 4, "dur": 6, "counter": {
    "from": 1000000, "to": 0,
    "label": "THE COMPANY",
    "format": "money",            // money | number | compact
    "prefix": "$", "suffix": "",
    "decimals": 0,
    "pos": "top",                 // top | center | bottom
    "size": "large"               // optional: large | small
  },
  "hold": 8.0                     // seconds on screen (default = dur), true = forever
}
```

### Text

```jsonc
{ "t": 50, "dur": 6, "text": "KEEP THE ONE WHO STAYED.",
  "style": "title",               // title | body | kicker | quote
  "pos": "center",                // top | center | bottom
  "hold": 3 }                     // optional extra screen time
```

### Popup

```jsonc
{ "t": 14, "dur": 2.5, "popup": "FIRST SALE +$120", "kindHint": "success",
  "pos": "center" }
// or { "popup": { "text": "...", "kind": "fail", "pos": "bottom" } }
```

`kind`: `info` (dark), `success` (green), `fail` (red). If missing, text
containing "REJECT" becomes `fail`, everything else `info`.

### Fade

```jsonc
{ "t": 0,  "dur": 1.2, "fade": "in" }    // black -> picture
{ "t": 58, "dur": 1.3, "fade": "out" }   // picture -> black
```

If the script has no `fade: in`, the film still opens from black (0.6 s).

### Spotlight

```jsonc
{ "t": 56, "dur": 1.8, "spotlight": { "on": true, "target": "stageMid", "intensity": 1.2 } }
```

One spot in the ceiling. `on: false` fades it out. It also draws a soft visible
cone.

### Prop / door state

```jsonc
{ "t": 6.5,  "dur": 0.8, "prop": "cashA", "show": false }
{ "t": 45.0, "dur": 0.8, "prop": "cashA", "show": true }
{ "t": 52.5, "dur": 1.0, "prop": "door", "open": false }   // "door" = the set door
```

`prop` matches a prop id, or `"door"` for the set's own door. Doors also open
automatically when a character walks near them.

### Visibility

```jsonc
{ "t": 53, "hide": ["F1", "F2", "F3"] }
{ "t": 20, "show": ["F1"], "who": "F1" }
```

### Caption (Phase 2)

```jsonc
{ "t": 12, "dur": 2.5, "caption": "One line of subtitle" }
```

---

## Library lists (what a script may use)

**Sets:** `room`

**Positions in `room`:** `seatA`, `seatB`, `center`, `stageL`, `stageR`,
`doorInside`, `doorway`, `exit`, `line1`..`line5`

**Anchors in `room`:** `table`, `door`, `lamp`, `window`, `stageMid`

**Characters:** `mannequin`, `gltf`

**Props:** `table`, `chair`, `laptop`, `cashStack`, `door`, `lamp`

**Actions:** `idle`, `walk`, `sit`, `stand`, `type`, `handshake`, `headDown`,
`lookAtCamera`, `celebrate`, `enterDoor`, `leaveThroughDoor`

**Camera moves:** `static`, `push-in`, `pull-back`, `orbit`, `pan`, `close-up`

---

## Determinism rules

- Every action is a pure function of progress and time. The engine never adds
  "delta" motion, so frame 900 looks the same whether it was rendered after
  frame 899 or on its own.
- All tweens are explicit `fromTo` with `overwrite:false`, so seeking backwards
  gives exact values.
- Procedural geometry and textures use a seeded PRNG (`makeRng`). Never use
  `Math.random()` in library code.

## Common mistakes

| mistake | result |
|---|---|
| `"who": "you"` (wrong case) | warning, beat skipped |
| two `text` beats at the same `pos` | they overlap on screen |
| `dur` longer than the gap to the next beat | the next action takes over |
| beats after `meta.duration` | cut off, warning in `meta.txt` |
