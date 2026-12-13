/**
 * Local mock writer: a deterministic, valid script with no network.
 *
 * It is not one template. Each channel format gets its own structure, so a
 * story, an explainer and a list are genuinely different films (pace, beats,
 * graphics, set, palette) even before the AI is switched on:
 *
 *   story      hook, a turn, a close-up on the strongest line, quiet actions
 *   explainer  a question, three numbered points with cards and a counter
 *   list       five counted items with big numbers and fast cuts
 *
 * Timings are derived from the narration word counts, so the beats land near
 * the words instead of on a fixed grid.
 */

const round = (n) => Math.round(n * 10) / 10;

const sentences = (text) =>
  String(text || "")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

const words = (s) => String(s || "").split(/\s+/).filter(Boolean).length;

/** Cut narration down to the film's word budget, keeping the last line. */
function fitBudget(lines, budget) {
  const out = lines.filter(Boolean);
  const count = () => out.reduce((n, l) => n + words(l), 0);
  while (out.length > 2 && count() > budget) out.splice(out.length - 2, 1);
  while (count() > budget && out.length) {
    const last = out[out.length - 1].split(/\s+/);
    last.pop();
    if (last.length > 3) out[out.length - 1] = last.join(" ");
    else break;
  }
  return out;
}

/** One line after another, at the speaking rate; returns { line, t, end }. */
function schedule(lines, { start = 0.9, wps = 2.5, gap = 0.32 } = {}) {
  let t = start;
  return lines.map((line) => {
    const dur = Math.max(1.1, words(line) / wps);
    const out = { line, t: round(t), end: round(t + dur) };
    t += dur + gap;
    return out;
  });
}

function cameraBeats({ dur, moves, targets, every = 3.2, start = 1.2 }) {
  const out = [];
  let i = 0;
  for (let t = start; t < dur - 1.4; t += every, i++) {
    out.push({
      t: round(t),
      dur: Math.min(every, 2.4),
      camera: moves[i % moves.length],
      to: targets[i % targets.length],
    });
  }
  return out;
}

const CARD = (line, max = 4) =>
  String(line)
    .replace(/[^A-Za-z0-9' ]/g, "")
    .split(/\s+/)
    .slice(0, max)
    .join(" ")
    .toUpperCase();

export function mockReply({ idea, channel, duration }) {
  const [minDur, maxDur] = channel.duration || [30, 60];
  const dur = Math.min(maxDur, Math.max(minDur, Number(duration) || Math.round((minDur + maxDur) / 2)));
  const budget = Math.max(16, Math.round((dur - 5) * 2.5));
  const set = (channel.allowedSets || [channel.set || "room"])[0] || "room";
  const isCafe = set === "cafe";

  const premise = sentences(idea.premise);
  const hook = premise[0] || idea.title;
  const rest = premise.slice(1, 4);
  const cta = channel.cta || "Follow for more.";
  const format = channel.format || "story";

  // ------------------------------------------------------------ narration
  const fillerStory = [
    "For a moment, nothing about it looked wrong.",
    "Then one small detail stopped making sense.",
    "The answer was closer than he thought.",
  ];
  const fillerExplainer = [
    "There are three parts to this, and they are simple.",
    "First, the structure. Second, the density. Third, the effect.",
    "Each one explains the next.",
  ];
  const fillerList = [
    "Here are five things most people never notice.",
    "Each one is small, and each one changes the picture.",
  ];

  let spoken;
  if (format === "explainer") spoken = [hook, ...rest, fillerExplainer[0], fillerExplainer[1], cta];
  else if (format === "list") spoken = [fillerList[0], ...rest, fillerList[1], cta];
  else spoken = [hook, rest[0] || fillerStory[0], fillerStory[1], cta];

  // pad with sensible lines until the film has enough words to fill it
  const pad = format === "explainer" ? fillerExplainer : format === "list" ? fillerList : fillerStory;
  let p = 0;
  while (spoken.reduce((n, l) => n + words(l), 0) < budget * 0.75 && p < pad.length) {
    spoken.splice(spoken.length - 1, 0, pad[p++]);
  }
  spoken = fitBudget(spoken, budget);

  const timed = schedule(spoken);
  const lastEnd = timed[timed.length - 1]?.end ?? dur - 2;

  // ------------------------------------------------------------- the scene
  const palette =
    format === "explainer"
      ? ["#e6e0d4", "#7fb0c9"]
      : format === "list"
        ? ["#b3bda4", "#c9a27f"]
        : ["#c9b79c", "#8fa3b8"];

  const characters = [
    { id: "HOST", model: "mannequin", color: palette[0], at: "seatA", facing: "table" },
    { id: "GUEST", model: "mannequin", color: palette[1], at: isCafe ? "seatB" : "seatB", facing: "table" },
  ];

  const props =
    format === "explainer"
      ? [
          { id: "cup1", type: "cup", at: "table" },
          { id: "phone1", type: "phone", at: "table", offset: [0.28, 0, 0.12] },
        ]
      : format === "list"
        ? [
            { id: "cash1", type: "cashStack", at: "table" },
            { id: "phone1", type: "phone", at: "table", offset: [-0.3, 0, 0.1] },
          ]
        : [{ id: "laptop1", type: "laptop", at: "table" }];

  const beats = [
    { t: 0, dur: 0.7, fade: "in" },
    { t: 0.25, dur: 2.0, text: idea.title.toUpperCase().slice(0, 24), style: "title", pos: "top" },
  ];

  if (format === "list") {
    // five big numbers, one per item, with fast cuts between them
    const itemLines = timed.slice(1, 6);
    itemLines.forEach((item, i) => {
      beats.push({ t: round(Math.max(0.6, item.t - 0.1)), dur: Math.min(2.2, item.end - item.t + 0.4), text: `${i + 1}`, style: "title", pos: "center" });
      beats.push({
        t: round(Math.max(0.7, item.t + 0.1)),
        dur: 1.4,
        counter: { from: 0, to: (i + 1) * 7, label: `ITEM ${i + 1}`, format: "number", prefix: "" },
      });
    });
    beats.push(...cameraBeats({ dur, moves: ["push-in", "close-up", "pan", "orbit", "push-in", "close-up"], targets: ["HOST", "GUEST", "table", "HOST", "GUEST", "table"], every: 2.6 }));
  } else if (format === "explainer") {
    // three point cards + one counting number, then a takeaway card
    const points = timed.slice(1, 4);
    points.forEach((pt, i) => {
      beats.push({ t: round(Math.max(0.6, pt.t - 0.15)), dur: Math.min(2.6, pt.end - pt.t + 0.5), text: `POINT ${i + 1}`, style: "kicker", pos: "top" });
    });
    if (points[1]) {
      beats.push({
        t: round(points[1].t + 0.4),
        dur: 1.8,
        counter: { from: 0, to: 9, label: "PERCENT", format: "number", suffix: "%" },
      });
    }
    beats.push(...cameraBeats({ dur, moves: ["push-in", "pan", "close-up", "pull-back", "orbit", "push-in"], targets: ["HOST", "table", "GUEST", "HOST", "table", "GUEST"], every: 3.0 }));
    beats.push({ t: round(lastEnd + 0.2), dur: 1.4, spotlight: { on: true, intensity: 0.6, target: "HOST" } });
    beats.push({ t: round(lastEnd + 0.3), dur: 2.4, text: "THE TAKEAWAY", style: "kicker", pos: "bottom" });
  } else {
    // story: a quiet turn, a close-up on the strongest line, then a pull back
    beats.push(...cameraBeats({ dur, moves: ["push-in", "close-up", "pan", "pull-back", "close-up", "pull-back"], targets: ["HOST", "GUEST", "table", "HOST", "GUEST", "HOST"], every: 3.6 }));
    const acts = [
      ["lookAtCamera", timed[1]?.t ?? 3],
      ["headDown", timed[2]?.t ?? 9],
      ["lookAtCamera", round(lastEnd - 1.4)],
    ];
    for (const [action, t] of acts) {
      if (t > 0.5 && t < dur - 1) beats.push({ t: round(t), dur: 1.7, action, who: "HOST" });
    }
  }

  beats.push({ t: round(Math.max(lastEnd + 1.0, dur - 1.5)), dur: 1.2, fade: "out" });
  beats.sort((a, b) => a.t - b.t);

  return {
    script: {
      meta: {
        title: idea.title,
        duration: Math.max(dur, Math.round(lastEnd + 2.0)),
        fps: 30,
        quality: "medium",
        resolution: [...(channel.resolution || [720, 1280])],
        music: channel.music,
        channel: channel.id,
        style: channel.style,
        voice: channel.voice,
        voiceRate: channel.voiceRate,
        thumbnail: { t: Math.min(dur - 1, Math.round(lastEnd * 0.6 * 10) / 10), title: idea.title.toUpperCase().slice(0, 24), subtitle: channel.name },
      },
      set: { id: set },
      characters,
      props,
      beats,
      voiceover: timed.map((l) => ({ t: l.t, line: l.line })),
    },
    publish: {
      title: idea.title,
      description: `${idea.premise}\n\n${cta}`,
      hashtags: (channel.hashtags || []).map((t) => String(t).replace(/^#/, "")),
    },
    _mock: true,
  };
}
