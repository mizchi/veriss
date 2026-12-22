// ADR-0032 stage 5: the analyses of the summaries repeat some with the same input. Within one summary (its widths,
// heights, min-content and max-content), a pass the four make alike. Across summaries, the same component's: its
// summary names its file from the file checked (c/Leaf.vue from App.vue, Leaf.vue from c/Mid.vue), so a store keeps
// two, made from the same analyses. They share a memo: the same markup with the same options is analysed once. (An
// analysis reads nothing but its input: a memo keyed by the input's content is never stale.)
import { analyzeHTML } from 'veriss/html';

/** A memo of analyses: give it as analysisMemo to each analysis that may share one. hits: the analyses read from it. */
export const createAnalysisMemo = () => ({ results: new Map(), ids: new WeakMap(), next: 0, used: new Set(), hits: 0 });

/** Drops the entries not used since the last prune (a store prunes its memo at each refresh: what one check uses). */
export function pruneAnalysisMemo(memo) {
  for (const key of memo.results.keys()) if (!memo.used.has(key)) memo.results.delete(key);
  memo.used.clear();
}

// The input as text: equal text, equal input. A function is itself (the same one, the same id); Maps, Sets and bigints
// by their content.
const keyOf = (memo, input) => JSON.stringify(input, (key, v) => {
  if (typeof v === 'function') { if (!memo.ids.has(v)) memo.ids.set(v, ++memo.next); return { $fn: memo.ids.get(v) }; }
  if (typeof v === 'bigint') return { $bigint: String(v) };
  if (v instanceof Map) return { $map: [...v] };
  if (v instanceof Set) return { $set: [...v] };
  return v;
});

/**
 * analyzeHTML, read from options.analysisMemo when it has the same input. (A copy each way: a caller may change the
 * report it is given. A report that cannot be copied is not kept.)
 */
export function analyzeHTMLIn(html, { analysisMemo: memo, ...options }) {
  if (!memo) return analyzeHTML(html, options);
  const key = keyOf(memo, [html, options]);
  memo.used.add(key);
  if (memo.results.has(key)) { memo.hits++; return structuredClone(memo.results.get(key)); }
  const report = analyzeHTML(html, options);
  try { memo.results.set(key, structuredClone(report)); } catch { /* not kept */ }
  return report;
}
