// An incremental store (ADR-0032): inputs, and values derived from them by pure functions that record what they read.
// After an input changes, a derived value is computed again only where something it read last time changed; and a
// value computed again to an equal result leaves the values that read it as they were (early cutoff). No dependency on
// veriss: what it stores is the adapters' business.
//
// The soundness of a cached value rests on every read going through the store: a derived function reads inputs with
// q.input() and other values by calling their derived functions, and nothing else that can change (no file, no global).

/**
 * @returns {{
 *   set: (key: string, value: unknown, equals?: (a: unknown, b: unknown) => boolean) => void,
 *   input: (key: string) => unknown,
 *   read: (key: string) => unknown,
 *   derived: <K, V>(name: string, compute: (q: {input: (key: string) => unknown}, key: K) => V, options?: {equals?: (a: V, b: V) => boolean}) => ((key: K) => V) & {forget: (key: K) => void},
 *   keys: () => string[],
 *   stats: () => Map<string, number>,
 * }}
 */
// load: the value of an input read before it was set (a file read on first use), or undefined to refuse it. A loaded
// input is set without a new revision: nothing computed before could have read it. A driver that sets every key
// again before its next reads (with the value read again) makes a change to one of them a change.
export function createIncremental({ load } = {}) {
  let revision = 0;
  const inputs = new Map(); // key -> {value, changedAt}
  const frames = []; // the derived computations running, innermost last: {query, key, deps}
  const computed = new Map(); // name -> how many times it was computed

  const record = dep => { frames.at(-1)?.deps.push(dep); };

  function set(key, value, equals = Object.is) {
    const kept = inputs.get(key);
    if (kept && equals(kept.value, value)) return;
    revision++;
    inputs.set(key, { value, changedAt: revision });
  }

  const current = key => {
    let kept = inputs.get(key);
    if (!kept && load) { const value = load(key); if (value !== undefined) inputs.set(key, kept = { value, changedAt: revision }); }
    if (!kept) throw new Error(`input ${key} is not set`);
    return kept.value;
  };
  function input(key) {
    if (!frames.length) throw new Error(`input ${key} read outside a derived computation: the read would not be tracked`);
    // (Recorded before the read: a computation that recovers from a missing input is computed again once it is set.)
    record({ input: key });
    return current(key);
  }
  // An input read from anywhere: tracked inside a derived computation, a plain read outside one (code that is run
  // every time, as a driver's, may read what it likes).
  const read = key => frames.length ? input(key) : current(key);
  const q = Object.freeze({ input });

  // Whether a dependency changed after `since` (bringing a derived one up to date first). A dependency that cannot be
  // brought up to date (it throws) counts as changed: the reader computes again and meets the error itself.
  const changedSince = (dep, since) => {
    if (dep.input !== undefined) { const kept = inputs.get(dep.input); return !kept || kept.changedAt > since; }
    try { return dep.query.ensure(dep.key).changedAt > since; } catch { return true; }
  };

  function derived(name, compute, { equals = Object.is } = {}) {
    const memo = new Map(); // key -> {value, changedAt, verifiedAt, deps}
    const query = { name };
    const run = key => {
      const at = frames.findIndex(f => f.query === query && f.key === key);
      if (at >= 0) throw new Error(`cycle: ${[...frames.slice(at), { query, key }].map(f => `${f.query.name}(${f.key})`).join(' -> ')}`);
      const frame = { query, key, deps: [] };
      frames.push(frame);
      let value;
      try { value = compute(q, key); }
      catch (error) { memo.delete(key); throw error; }
      finally { frames.pop(); }
      computed.set(name, (computed.get(name) ?? 0) + 1);
      const old = memo.get(key);
      // (Backdated: an equal result keeps the revision it changed at, so what read it does not compute again.)
      const entry = { value, changedAt: old && equals(old.value, value) ? old.changedAt : revision, verifiedAt: revision, deps: frame.deps };
      memo.set(key, entry);
      return entry;
    };
    query.ensure = key => {
      const entry = memo.get(key);
      if (entry && entry.verifiedAt === revision) return entry;
      if (entry && !frames.some(f => f.query === query && f.key === key) && !entry.deps.some(dep => changedSince(dep, entry.verifiedAt))) {
        entry.verifiedAt = revision;
        return entry;
      }
      return run(key);
    };
    const value = key => {
      record({ query, key });
      return query.ensure(key).value;
    };
    // (For a key that will not be asked for again; asked for all the same, it is computed again.)
    value.forget = key => { memo.delete(key); };
    return value;
  }

  return { set, input, read, derived, keys: () => [...inputs.keys()], stats: () => new Map(computed) };
}
