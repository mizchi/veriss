// ADR-0031 stage 5: the components a component renders, summarized from the leaves of the graph, for any adapter. The
// adapter says what a component renders (nodeOf: its tags and the component each resolves to) and how one is analysed
// (analyze: its analysis, given the summaries of its children and the options); the summaries are made as veriss-tsrx
// makes them (stage 4): the widths without block sizing, the heights with it (a component that renders its children
// over a range of their heights), and its min-content and max-content widths.
import { inferSummary, unknownSummary } from 'veriss/component-summary';
import { createIncremental } from './incremental.mjs';
import { createAnalysisMemo, pruneAnalysisMemo } from './analysis-memo.mjs';

// A file's text; null where there is none (or what is there is not a regular file: reading a FIFO would not return);
// an Unreadable where there is one that cannot be read.
class Unreadable { constructor(error) { this.error = error; } }
const fsRead = file => {
  const fs = globalThis.process?.getBuiltinModule?.('node:fs');
  if (!fs || !file) return null;
  try { if (!fs.statSync(file).isFile()) return null; } catch { return null; }
  try { return fs.readFileSync(file, 'utf8'); } catch (error) { return error.code === 'ENOENT' ? null : new Unreadable(error); }
};

/**
 * The files of a component graph as the inputs of an incremental store (ADR-0032): read on first use (load, a file's
 * text or null), each summary made once for its component, options and children's summaries. refresh() reads every
 * file again: one that changed (or was created, or removed) is a change, and only what read it is made again.
 * analyses: the memo the summaries' analyses share (createAnalysisMemo), pruned at each refresh to what the last
 * check used, as the summaries made beside one another for resolvers that answer differently are (storedSummary's
 * resolve). unreadable(file): the error of a file that is there and cannot be read (read gives null for it, as for one
 * that is not there), for a resolver that must not go on to its next candidate. (The font files are not inputs: a store is for one set of them.)
 */
export function createSourceStore({ load = fsRead } = {}) {
  const inc = createIncremental({ load }), analyses = createAnalysisMemo();
  const store = { inc, analyses, read: file => { const text = inc.read(file); return text instanceof Unreadable ? null : text; },
    unreadable: file => { const text = inc.read(file); return text instanceof Unreadable ? text.error : undefined; }, set: (file, text) => inc.set(file, text),
    refresh: () => { for (const key of inc.keys()) inc.set(key, load(key)); pruneAnalysisMemo(analyses); retireSummaries(store); } };
  return store;
}

// Drops the summaries no check has taken since the last refresh, where there is another of the same key.
function retireSummaries(store) {
  for (const [id, made] of store.summaries?.made ?? []) {
    const used = [...made.values()].some(one => one.used);
    for (const [at, one] of made) {
      if (used && !one.used) { made.delete(at); store.summary.forget(JSON.stringify([id, at])); }
      one.used = false;
    }
  }
}

/**
 * A module resolver that reads through the store: what it names is read as the store has it (its own text where the
 * store has none), and what it answers while a summary is made is kept with the summary (see storedSummary's resolve).
 * @param {(specifier: string, importer: string) => {file: string, source: string} | null} resolve
 */
export function storeResolver(store, resolve) {
  return (specifier, importer) => {
    const r = resolve(specifier, importer), text = r && store.read(r.file), inStore = typeof text === 'string';
    store.resolved?.set(JSON.stringify([specifier, importer]), JSON.stringify(r ? Object.entries({ ...r, source: inStore ? null : r.source ?? null }).sort(([a], [b]) => a < b ? -1 : 1) : null));
    return inStore ? { ...r, source: text } : r;
  };
}
// What a call of the resolver answered, or answers now, by specifier and importer.
const resolving = (store, run) => {
  const outer = store.resolved, answers = store.resolved = new Map();
  try { return { value: run(), answers }; } finally { store.resolved = outer; }
};
const answersAs = (store, resolve, answers) => {
  try {
    const now = resolving(store, () => { for (const key of answers.keys()) resolve(...JSON.parse(key)); }).answers;
    return [...answers].every(([key, answer]) => now.get(key) === answer);
  } catch { return false; }
};

// A value as text, for a key made of it: equal text, equal value. Bigints, Maps and Sets by their content; a function has
// none to compare, so a value holding one cannot be a key.
export const contentKey = value => JSON.stringify(value, (key, v) => {
  if (typeof v === 'bigint') return { $bigint: String(v) };
  if (v instanceof Map) return { $map: [...v] };
  if (v instanceof Set) return { $set: [...v] };
  if (typeof v === 'function') throw new TypeError(`contentKey: ${key} is a function`);
  return v;
});

// A summary's widths are judged without the viewport's height and block sizing (its heights come from a second
// analysis with them).
export const widthsOnly = ({ viewport, block: _block, hostBlockInset: _inset, ...options }) => {
  const { height: _height, ...widths } = viewport ?? {};
  return { ...options, ...(viewport ? { viewport: widths } : {}) };
};
// The heights of the children a slot may hold, analysed (taller children: the parent's block axis is Unknown).
const slotRange = { min: 0, max: 100000 };
const overlay = [{ name: 'overlay', inlineSize: 0, blockSize: 0 }];

// The options a summary is made with, as they go into its fingerprint: every layout option, the font files by name,
// the host range. Functions and the summaries given are left out.
export function summaryOptions(options, max) {
  const { summaries: _summaries, textMetrics: _metrics, lineMap: _lineMap, file: _file, component: _component, ...rest } = widthsOnly(options);
  const plain = Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v !== 'function'));
  const fonts = plain.fonts ? Object.fromEntries(Object.entries(plain.fonts).map(([name, f]) => [name, f?.file ?? null])) : undefined;
  return { ...plain, ...(fonts ? { fonts } : {}), host: { min: 0, max }, ...(options.viewport?.height ? { heights: options.viewport.height } : {}) };
}

/**
 * @param {{file: string, name: string}} entry the component checked
 * @param {(file: string, name: string) => {tags: Map<string, {file: string, name: string} | null>, error?: object, source?: string}} nodeOf
 *   what a component renders: each tag (as the adapter marks it) and the component it is, or null (not one of the graph)
 * @param {(file: string, name: string, options: object, source?: string) => object} analyze a component's analysis
 *   (analyzeStates' result) of its module's source (the one given, when the summary is made from a slice or a store)
 * @param {object} options the analysis options of the component checked (viewport, heights, the layout options)
 * @param {(file: string) => string} [label] the file as a summary names it (in its messages and fingerprint)
 * @param {object} [store] an incremental store (createSourceStore): each summary is made once for what it is made from
 * @param {*} [variant] what else analyze makes a summary with (the adapter's options it holds apart from options), by
 *   content: a stored summary is keyed by it too
 * @param {(text: string, name: string) => string} [slice] the part of a module a child's summary is made from (see
 *   storedSummary); analyze is given it as its fourth argument, the source
 * @param {(file: string) => object} [nodeOptions] the options of one node's summary, over options (the CSS of the page
 *   around it, where it differs from one component to another)
 * @param {(specifier: string, importer: string) => object | null} [resolve] the resolver analyze reads modules with
 *   (storeResolver), where the caller gives one (see storedSummary)
 * @returns {{summaries: Map<string, object>, tags: Map<string, Map<string, string>>, entry: string, cycles: string[][]}}
 */
export function summarizeGraph({ entry, nodeOf, analyze, options = {}, label = file => file, store, variant, slice, nodeOptions, resolve }) {
  const max = Math.ceil(Number(options.viewport?.max ?? 0));
  const keyOf = ({ file, name }) => `${file}#${name}`;
  const nodes = new Map();
  const node = ref => {
    const key = keyOf(ref);
    if (nodes.has(key)) return nodes.get(key);
    const n = { key, file: ref.file, name: ref.name, tags: new Map() };
    nodes.set(key, n);
    let read;
    try { read = nodeOf(ref.file, ref.name); }
    catch (error) { read = { tags: new Map(), error: { code: 'U_SUMMARY_MODULE', box: 'component', message: String(error?.message ?? error) } }; }
    if (read.error) n.error = read.error;
    // (The source is in the summary's fingerprint, as a store's summary reads it.)
    if (typeof read.source === 'string') n.source = read.source;
    for (const [tag, child] of read.tags ?? []) if (child) n.tags.set(tag, node(child).key);
    return n;
  };
  const root = node(entry);
  // Tarjan's strongly connected components: the components of a cycle (or one that renders itself).
  const index = new Map(), low = new Map(), stack = [], onStack = new Set(), order = [], cycles = [];
  let counter = 0;
  const visit = key => {
    index.set(key, counter); low.set(key, counter); counter++; stack.push(key); onStack.add(key);
    for (const child of new Set(nodes.get(key).tags.values())) {
      if (!index.has(child)) { visit(child); low.set(key, Math.min(low.get(key), low.get(child))); }
      else if (onStack.has(child)) low.set(key, Math.min(low.get(key), index.get(child)));
    }
    if (low.get(key) === index.get(key)) {
      const scc = [];
      let k;
      do { k = stack.pop(); onStack.delete(k); scc.push(k); } while (k !== key);
      if (scc.length > 1 || [...nodes.get(key).tags.values()].includes(key)) cycles.push(scc.reverse());
      order.push(...scc);
    }
  };
  visit(root.key);
  const inCycle = new Set(cycles.flat());
  const summaries = new Map(), tags = new Map();
  for (const key of order) {
    const n = nodes.get(key);
    tags.set(key, n.tags);
    if (key === root.key) continue;
    // (A node's own options (nodeOptions) are its summary's: in its fingerprint and its key in a store.)
    const own = nodeOptions ? { ...options, ...nodeOptions(n.file) } : options, fingerprintOptions = summaryOptions(own, max);
    if (n.error) { summaries.set(key, unknownSummary({ component: n.name, file: label(n.file), reason: n.error, max, options: fingerprintOptions })); continue; }
    if (inCycle.has(key)) {
      summaries.set(key, unknownSummary({ component: n.name, file: label(n.file), max, options: fingerprintOptions,
        reason: { code: 'U_SUMMARY_CYCLE', box: 'component', message: `${n.name} (${label(n.file)}) renders itself through ${cycles.find(c => c.includes(key)).join(' -> ')}` } }));
      continue;
    }
    const given = Object.fromEntries([...n.tags].filter(([, child]) => summaries.has(child)).map(([tag, child]) => [tag, summaries.get(child)]));
    // (Without a store the summary is made from the same slice: the results do not depend on the store.)
    const sliced = slice && typeof n.source === 'string' ? { ...n, source: slice(n.source, n.name) } : n;
    summaries.set(key, store ? summaryIn(store, { n, given, options: own, max, label, analyze, fingerprintOptions, variant, slice, resolve }) : summarize({ n: sliced, given, options: own, max, label, analyze, fingerprintOptions }));
  }
  return { summaries, tags, entry: root.key, cycles };
}

// One component's summary from its children's (the analyses at its widths, its heights and its intrinsic widths).
function summarize({ n, given, options, max, label, analyze, fingerprintOptions, memo = createAnalysisMemo() }) {
    // (The descendants' elements are the child's too: a rule of a parent may reach them.)
    const descendants = Object.values(given).flatMap(s => s.markup?.elements ?? []);
    // (Its analyses share a memo: the store's, else its own.)
    const rest = widthsOnly(options), at = more => analyze(n.file, n.name, { ...rest, summaries: given, host: { min: 0, max }, analysisMemo: memo, ...more }, n.source);
    const result = at({ viewport: { ...rest.viewport, min: 0, max } });
    const heights = options.viewport?.height;
    // A component that renders its children is analysed with the slot as tall as the viewport, over a range of heights
    // from 0, which stands for the children's height (slotHeights): its height is read as a function of theirs.
    const slotted = (result.states ?? []).some(st => /<!--isle-boundary:slot /.test(st.html ?? ''));
    const blocks = heights ? at(slotted ? { viewport: { ...rest.viewport, min: 0, max, height: slotRange }, slotHeights: true, scrollbars: rest.scrollbars ?? overlay } : { viewport: { ...rest.viewport, min: 0, max, height: heights } }) : null;
    const intrinsic = { min: at({ viewport: { ...rest.viewport, min: 0, max }, intrinsic: 'min-content' }), max: at({ viewport: { ...rest.viewport, min: 0, max }, intrinsic: 'max-content' }) };
    return inferSummary(result, { component: n.name, file: label(n.file), source: n.source, options: fingerprintOptions, css: result.analyzedCSS,
      dependencies: [...new Map([...(result.dependencies ?? []), ...(blocks?.dependencies ?? [])].map(d => [d.fingerprint, d])).values()],
      intrinsic, markup: { elements: descendants }, ...(blocks ? { blocks } : {}) });
}

/**
 * A component's summary as a derived value of the store, keyed by what it is made from: the component (whose source
 * it reads through the store), its file as the summary names it, the options (as the fingerprint takes them, with the
 * page's CSS and the stylesheet given) and its children's summaries by content. A child changed to an equal summary
 * leaves the key, and so the parent, as it was. kind names the adapter's way of making one (make); the options, make
 * and the children's summaries a key names are kept beside it (content-addressed: one key, one content), those of the
 * first summary with that key.
 * slice (optional): the part of a module's text a component's summary is made from (slice(text, name)), the rest
 * blanked, its positions kept. The summary is made from it and reads it as a derived value of the store: an edit of the
 * module that leaves the component's part as it was leaves its summary too. (The adapter's slice must keep what the
 * analysis of the component reads: the summary is made from nothing else.)
 * resolve (optional, a storeResolver): the resolver make reads modules with. It is the caller's, so it is not in the key:
 * a summary is taken only where resolve answers each import read to make it as it was answered then, else one is made
 * beside it. (By its answers, not by the function: a resolver is often made anew for each check.)
 * text (optional): the module's text where the store has none (a resolver's module that is no file). The summary is made
 * from it, and it is in the key.
 * @param {{kind: string | Array, file: string, name: string, named: string, text?: string, options: object, given: object,
 *   fingerprintOptions: object, make: (input: {file: string, name: string, named: string, source: string | null,
 *   given: object, options: object}) => object, slice?: (text: string, name: string) => string,
 *   resolve?: (specifier: string, importer: string) => object | null}} input
 */
export function storedSummary(store, { kind, file, name, named, text: own, options, given, fingerprintOptions, make, slice, resolve }) {
  // (Read here too: a file that appears, or goes, changes which of the two the summary is made from.)
  const virtual = typeof own === 'string' && typeof store.read(file) !== 'string' ? own : undefined;
  // (A function among the options (page, which wraps the markup analysed) or in kind has no content to key the summary
  // by: such a summary is made for this call alone, its source still read through the store.)
  const alone = () => { const text = virtual ?? store.read(file); return make({ file, name, named, source: slice && typeof text === 'string' ? slice(text, name) : text, given, options }); };
  if (Object.values(options).some(v => typeof v === 'function')) return alone();
  let optionsKey, givenKey;
  try { optionsKey = contentKey([kind, { options: fingerprintOptions, pageCSS: options.pageCSS ?? null, css: options.css ?? null }]); givenKey = contentKey(given); }
  catch (error) { if (error instanceof TypeError) return alone(); throw error; }
  const kept = store.summaries ??= { given: new Map(), options: new Map(), made: new Map() };
  if (!kept.options.has(optionsKey)) kept.options.set(optionsKey, { options, slice });
  kept.given.set(givenKey, given);
  store.slice ??= store.inc.derived('slice', (q, key) => {
    const [oKey, file, name] = JSON.parse(key), text = store.read(file);
    return typeof text === 'string' ? kept.options.get(oKey).slice(text, name) : text;
  });
  store.summary ??= store.inc.derived('summary', (q, key) => {
    const [id, at] = JSON.parse(key), [file, name, named, oKey, gKey, text] = JSON.parse(id), { options, slice } = kept.options.get(oKey), one = kept.made.get(id).get(at);
    // (The source is read through the store, or its slice: the summary depends on it.)
    const { value, answers } = resolving(store, () => one.make({ file, name, named, source: typeof text === 'string' ? slice ? slice(text, name) : text : slice ? store.slice(JSON.stringify([oKey, file, name])) : store.read(file), given: kept.given.get(gKey), options }));
    one.answers = answers;
    return value;
  });
  // The summaries made of the same key, each with the make that made it and what its imports resolved to.
  const id = JSON.stringify([file, name, named, optionsKey, givenKey, virtual]);
  if (!kept.made.has(id)) kept.made.set(id, new Map());
  const made = kept.made.get(id), agrees = one => !resolve || answersAs(store, resolve, one.answers);
  for (const [at, one] of made) {
    if (!agrees(one)) continue;
    // (Brought up to date, it may have read other imports, or resolved them otherwise: asked again.)
    let summary;
    try { summary = store.summary(JSON.stringify([id, at])); } catch { made.delete(at); continue; }
    if (agrees(one)) { one.used = true; return summary; }
  }
  const at = kept.next = (kept.next ?? 0) + 1;
  made.set(at, { make, answers: new Map(), used: true });
  try { return store.summary(JSON.stringify([id, at])); } catch (error) { made.delete(at); throw error; }
}

function summaryIn(store, { n, given, options, label, analyze, fingerprintOptions, variant, slice, resolve }) {
  return storedSummary(store, { kind: variant === undefined ? 'graph' : ['graph', variant], file: n.file, name: n.name, named: label(n.file), text: n.source, options, given, fingerprintOptions, slice, resolve,
    make: ({ file, name, named, source, given, options }) => summarize({ n: { file, name, source }, given, options, max: fingerprintOptions.host.max, label: () => named, analyze, fingerprintOptions, memo: store.analyses }) });
}
