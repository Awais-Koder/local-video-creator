/**
 * A tiny generic registry. One instance per library kind (sets, characters,
 * props, actions, cameras). Adding a library item = register one module.
 * Nothing else in the engine changes, so new items cannot break old scripts.
 */
export class Registry {
  constructor(kind) {
    this.kind = kind;
    this.items = new Map();
  }

  /** factory(payload) -> item. meta is documentation for the script-writer prompt. */
  register(id, factory, meta = {}) {
    if (this.items.has(id)) {
      console.warn(`[registry:${this.kind}] duplicate id "${id}" - replaced`);
    }
    this.items.set(id, { id, factory, meta: { id, ...meta } });
    return this;
  }

  has(id) {
    return this.items.has(id);
  }

  get(id) {
    return this.items.get(id);
  }

  /** Build an item, or null when the id is unknown (caller warns and falls back). */
  create(id, payload) {
    const entry = this.items.get(id);
    if (!entry) return null;
    try {
      return entry.factory(payload);
    } catch (err) {
      console.warn(`[registry:${this.kind}] failed to build "${id}":`, err?.message || err);
      return null;
    }
  }

  ids() {
    return [...this.items.keys()];
  }

  /** Full metadata list - used by the Phase 2 prompt builder and the README. */
  manifest() {
    return [...this.items.values()].map((e) => e.meta);
  }
}
