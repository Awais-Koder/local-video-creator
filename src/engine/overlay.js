/**
 * DOM overlay layer: text, counters, popups, captions, fades and the thumbnail
 * title card. The overlay lives above the canvas and is captured with the frame,
 * which gives crisp typography without 3D text meshes.
 *
 * Elements are created once (at build time) and animated by the GSAP timeline,
 * so the overlay is as seekable/deterministic as the 3D scene.
 */

const mk = (tag, cls, parent) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (parent) parent.appendChild(el);
  return el;
};

/** Format a number for a counter: money, number, compact. */
export function formatValue(value, spec = {}) {
  const format = spec.format || "money";
  const decimals = Number.isFinite(spec.decimals) ? spec.decimals : 0;
  const n = Number(value) || 0;
  const abs = Math.abs(n);

  let text;
  if (format === "compact") {
    text =
      abs >= 1e6
        ? `${(abs / 1e6).toFixed(abs >= 1e7 ? 0 : 1)}M`
        : abs >= 1e3
          ? `${(abs / 1e3).toFixed(abs >= 1e4 ? 0 : 1)}K`
          : abs.toFixed(0);
  } else {
    text = abs.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }

  const prefix = spec.prefix ?? (format === "money" ? "$" : "");
  return `${n < 0 ? "-" : ""}${prefix}${text}${spec.suffix ?? ""}`;
}

export class Overlay {
  constructor(root, { width, height, thumbnail, style, design = [720, 1280] } = {}) {
    this.root = root;
    this.width = width;
    this.height = height;
    this.root.innerHTML = "";

    // The layout is designed for 720x1280. A higher vertical resolution scales
    // it up instead of shrinking every element to the top-left corner.
    const scale = width / design[0];
    this.root.style.width = `${design[0]}px`;
    this.root.style.height = `${design[1]}px`;
    this.root.style.transformOrigin = "0 0";
    this.root.style.transform = `scale(${scale})`;

    this.applyStyle(style);

    this.fadeEl = mk("div", "ov-fade");
    this.root.appendChild(this.fadeEl);

    this.thumbEl = null;
    this.setThumbnail(thumbnail);
  }

  /**
   * Channel look: accent colour + caption style. Applied as CSS variables, so
   * every element (cards, numbers, captions) follows without new code.
   */
  applyStyle({ accent, caption } = {}) {
    if (accent && /^#?[0-9a-f]{3,8}$/i.test(String(accent))) {
      this.root.style.setProperty("--accent", String(accent).startsWith("#") ? accent : `#${accent}`);
    }
    this.root.dataset.captions = caption === "plain" ? "plain" : "box";
  }

  /** Big social-ready title card, only visible in thumbnail mode. */
  setThumbnail({ title = "", subtitle = "" } = {}) {
    this.thumbEl = mk("div", "thumb-card");
    const scrim = mk("div", "thumb-scrim", this.thumbEl);
    const box = mk("div", "thumb-box", this.thumbEl);
    const kicker = mk("div", "thumb-kicker", box);
    kicker.textContent = "A 3D SHORT";
    const h = mk("h1", "thumb-title", box);
    h.textContent = (title || "").toUpperCase();
    if (subtitle) {
      const s = mk("div", "thumb-sub", box);
      s.textContent = subtitle;
    }
    this.root.appendChild(this.thumbEl);
    return this.thumbEl;
  }

  addText({ text, style = "title", pos = "center" }) {
    const outer = mk("div", `ov ov-text ov-${style} pos-${pos}`);
    const inner = mk("div", "ov-inner", outer);
    inner.textContent = text;
    inner.style.opacity = "0";
    this.root.appendChild(outer);
    return { outer, inner };
  }

  addCounter({ label = "", value = 0, pos = "top", format = "money", prefix, suffix, decimals, size }) {
    const outer = mk("div", `ov ov-counter pos-${pos}${size ? ` counter-${size}` : ""}`);
    const inner = mk("div", "ov-inner", outer);
    if (label) {
      const l = mk("div", "counter-label", inner);
      l.textContent = String(label).toUpperCase();
    }
    const valueEl = mk("div", "counter-value", inner);
    valueEl.textContent = formatValue(value, { format, prefix, suffix, decimals });
    inner.style.opacity = "0";
    this.root.appendChild(outer);
    return { outer, inner, valueEl, spec: { format, prefix, suffix, decimals } };
  }

  addPopup({ text, kind = "info", pos = "center" }) {
    const outer = mk("div", `ov ov-popup pos-${pos}`);
    const inner = mk("div", "ov-inner", outer);
    const pill = mk("div", `popup-pill kind-${kind}`, inner);
    pill.textContent = text;
    inner.style.opacity = "0";
    this.root.appendChild(outer);
    return { outer, inner, pill };
  }

  addCaption({ text }) {
    const outer = mk("div", "ov ov-caption");
    const inner = mk("div", "ov-inner", outer);
    const bar = mk("div", "caption-bar", inner);
    bar.textContent = text;
    inner.style.opacity = "0";
    this.root.appendChild(outer);
    return { outer, inner, bar };
  }

  setThumbMode(on) {
    this.root.classList.toggle("thumb-mode", !!on);
  }

  dispose() {
    this.root.innerHTML = "";
  }
}
