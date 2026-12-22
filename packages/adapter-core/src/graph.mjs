// ADR-0031 stage 5: the components a component renders, summarized from the leaves of the graph, for any adapter. The
// adapter says what a component renders (nodeOf: its tags and the component each resolves to) and how one is analysed
// (analyze: its analysis, given the summaries of its children and the options); the summaries are made as veriss-tsrx
// makes them (stage 4): the widths without block sizing, the heights with it (a component that renders its children
// over a range of their heights), and its min-content and max-content widths.
import { inferSummary, unknownSummary } from 'veriss/component-summary';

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
 * @param {(file: string, name: string, options: object) => object} analyze a component's analysis (analyzeStates' result)
 * @param {object} options the analysis options of the component checked (viewport, heights, the layout options)
 * @param {(file: string) => string} [label] the file as a summary names it (in its messages and fingerprint)
 * @returns {{summaries: Map<string, object>, tags: Map<string, Map<string, string>>, entry: string, cycles: string[][]}}
 */
export function summarizeGraph({ entry, nodeOf, analyze, options = {}, label = file => file }) {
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
  const fingerprintOptions = summaryOptions(options, max);
  for (const key of order) {
    const n = nodes.get(key);
    tags.set(key, n.tags);
    if (key === root.key) continue;
    if (n.error) { summaries.set(key, unknownSummary({ component: n.name, file: label(n.file), reason: n.error, max, options: fingerprintOptions })); continue; }
    if (inCycle.has(key)) {
      summaries.set(key, unknownSummary({ component: n.name, file: label(n.file), max, options: fingerprintOptions,
        reason: { code: 'U_SUMMARY_CYCLE', box: 'component', message: `${n.name} (${label(n.file)}) renders itself through ${cycles.find(c => c.includes(key)).join(' -> ')}` } }));
      continue;
    }
    const given = Object.fromEntries([...n.tags].filter(([, child]) => summaries.has(child)).map(([tag, child]) => [tag, summaries.get(child)]));
    // (The descendants' elements are the child's too: a rule of a parent may reach them.)
    const descendants = Object.values(given).flatMap(s => s.markup?.elements ?? []);
    const rest = widthsOnly(options), at = more => analyze(n.file, n.name, { ...rest, summaries: given, host: { min: 0, max }, ...more });
    const result = at({ viewport: { ...rest.viewport, min: 0, max } });
    const heights = options.viewport?.height;
    // A component that renders its children is analysed with the slot as tall as the viewport, over a range of heights
    // from 0, which stands for the children's height (slotHeights): its height is read as a function of theirs.
    const slotted = (result.states ?? []).some(st => /<!--isle-boundary:slot /.test(st.html ?? ''));
    const blocks = heights ? at(slotted ? { viewport: { ...rest.viewport, min: 0, max, height: slotRange }, slotHeights: true, scrollbars: rest.scrollbars ?? overlay } : { viewport: { ...rest.viewport, min: 0, max, height: heights } }) : null;
    const intrinsic = { min: at({ viewport: { ...rest.viewport, min: 0, max }, intrinsic: 'min-content' }), max: at({ viewport: { ...rest.viewport, min: 0, max }, intrinsic: 'max-content' }) };
    summaries.set(key, inferSummary(result, { component: n.name, file: label(n.file), source: n.source, options: fingerprintOptions, css: result.analyzedCSS,
      dependencies: [...new Map([...(result.dependencies ?? []), ...(blocks?.dependencies ?? [])].map(d => [d.fingerprint, d])).values()],
      intrinsic, markup: { elements: descendants }, ...(blocks ? { blocks } : {}) }));
  }
  return { summaries, tags, entry: root.key, cycles };
}
