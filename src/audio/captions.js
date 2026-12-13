/**
 * Word timings -> caption lines.
 *
 * Captions are burned into the picture by the engine overlay, one short line
 * at a time, cut on punctuation and on speech gaps. They follow the actual
 * spoken words, not the script's estimate, so they stay in sync even when the
 * voice reads faster or slower than planned.
 */

const MAX_WORDS = 6;
const MAX_CHARS = 34;
const MIN_DUR = 0.55;

const cleanWord = (s) => String(s).toLowerCase().replace(/[^a-z0-9']/g, "");

/**
 * edge-tts reports words without punctuation. Put the .!?,;: back from the
 * script text so captions read like sentences and break in the right places.
 */
export function attachPunctuation(narration, words) {
  const out = (words || []).map((w) => ({ ...w }));
  const tokens = [...String(narration || "").matchAll(/[\p{L}\p{N}']+|[.!?…,;:]/gu)].map((m) => m[0]);
  let wi = 0;
  let last = -1;
  for (const tok of tokens) {
    if (/^[.!?…,;:]$/.test(tok)) {
      if (last >= 0) out[last].w = out[last].w.replace(/[.!?,;:]+$/, "") + tok;
      continue;
    }
    const k = cleanWord(tok);
    if (!k) continue;
    let hit = -1;
    for (let i = wi; i < Math.min(out.length, wi + 4); i++) {
      if (cleanWord(out[i].w) === k) {
        hit = i;
        break;
      }
    }
    if (hit >= 0) {
      wi = hit + 1;
      last = hit;
    }
  }
  return out;
}

export function buildCaptions(words, { maxWords = MAX_WORDS, maxChars = MAX_CHARS, log = console } = {}) {
  const list = (words || []).filter((w) => w && typeof w.w === "string" && w.w.trim());
  if (!list.length) return [];

  const groups = [];
  let cur = [];

  const flush = () => {
    if (cur.length) {
      groups.push(cur);
      cur = [];
    }
  };

  for (let i = 0; i < list.length; i++) {
    const w = list[i];
    const next = list[i + 1];
    const text = cur.map((x) => x.w).join(" ");
    const wouldBe = `${text} ${w.w}`.trim();
    if (cur.length && (cur.length >= maxWords || wouldBe.length > maxChars)) flush();
    cur.push(w);
    const endsSentence = /[.!?…]$/.test(w.w);
    const endsClause = /[,;:]$/.test(w.w) && cur.length >= 3;
    const gap = next ? next.s - w.e : Infinity;
    if (endsSentence || endsClause || gap > 0.7) flush();
  }
  flush();

  const captions = groups.map((g, i) => {
    const start = Math.max(0, g[0].s - 0.08);
    const last = g[g.length - 1];
    const nextGroup = groups[i + 1];
    const hardEnd = last.e + 0.35;
    const nextStart = nextGroup ? nextGroup[0].s - 0.12 : Infinity;
    const end = Math.max(start + MIN_DUR, Math.min(hardEnd, Math.max(hardEnd, nextStart)));
    return {
      t: Number(start.toFixed(2)),
      dur: Number(Math.max(MIN_DUR, end - start).toFixed(2)),
      text: g.map((x) => x.w).join(" ").trim(),
    };
  });

  // no two captions may overlap: trim the earlier one
  for (let i = 0; i < captions.length - 1; i++) {
    const a = captions[i];
    const b = captions[i + 1];
    if (a.t + a.dur > b.t) a.dur = Number(Math.max(MIN_DUR, b.t - a.t).toFixed(2));
  }

  const long = captions.filter((c) => c.text.split(" ").length > maxWords);
  if (long.length) log.warn?.(`[captions] ${long.length} line(s) longer than ${maxWords} words`);
  return captions;
}

/** Caption lines for a whole film: number, words, readable duration. */
export function captionSummary(captions) {
  const total = captions.reduce((s, c) => s + c.dur, 0);
  const words = captions.reduce((s, c) => s + c.text.split(" ").length, 0);
  return { lines: captions.length, words, speakingSeconds: Number(total.toFixed(1)) };
}
