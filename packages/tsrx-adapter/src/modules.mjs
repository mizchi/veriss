// ADR-0031 stage 4: the .tsrx modules a component imports, resolved with the caller's resolver (file -> source), and
// the components they define summarized from the leaves of the graph, so that each child is checked by its summary.
// Only the value dialect (the isle and react targets) checks children by summaries; a package import, an import that
// does not resolve to a .tsrx module and a value imported from a .ts module are read as before.
import { parseModule } from '@tsrx/core';
import { posix } from 'node:path';
import { inferSummary, unknownSummary } from 'veriss/component-summary';
import { storedSummary, createAnalysisMemo } from 'veriss-adapter-core';
import { componentSlice } from './slice.mjs';

// (Filled in by index.mjs: analyzeTsrx, and the helpers that find a component in a module.)
export const host = {};

// A summary's widths are judged without the viewport's height and block sizing, which the component checked is given:
// with them, a child's own block-axis Unknown (its slot's height) would make it Unknown at every width. Its heights
// (and the widths only block sizing decides) come from a second analysis with that height (blocks, ADR-0031).
const widthsOnly = ({ viewport, block: _block, hostBlockInset: _inset, ...options }) => {
  const { height: _height, ...widths } = viewport ?? {};
  return { ...options, ...(viewport ? { viewport: widths } : {}) };
};
// The heights of the children a slot may hold, analysed (taller children: the parent's block axis is Unknown).
const slotRange = { min: 0, max: 100000 };
const relative = spec => spec.startsWith('./') || spec.startsWith('../') || spec.startsWith('/');
const capitalized = name => /^[A-Z]/.test(name);
const nameOf = node => node?.type === 'Identifier' ? node.name : node?.type === 'Literal' ? String(node.value) : undefined;

// The options a summary is made with, as they go into its fingerprint: every layout option the caller gives, the font
// files by name (not the loaded metrics), and the host range. Functions and the summaries given are left out.
function summaryOptions(options, max) {
  const { resolve: _resolve, summaries: _summaries, textMetrics: _metrics, lineMap: _lineMap, file: _file, component: _component, ...rest } = widthsOnly(options);
  const fonts = rest.fonts ? Object.fromEntries(Object.entries(rest.fonts).map(([name, f]) => [name, f?.file ?? null])) : undefined;
  return { ...rest, ...(fonts ? { fonts } : {}), host: { min: 0, max }, ...(options.viewport?.height ? { heights: options.viewport.height } : {}) };
}

/**
 * Summarize the components a module renders, from the leaves of the graph of components.
 * @param {string} entry the entry module's file (as the resolver knows it)
 * @param {object} options analyzeTsrx's options, with resolve(file) -> source | undefined, and component (the entry's);
 *   or with store (veriss-adapter-core's createSourceStore, ADR-0032) in place of resolve: the modules are its inputs,
 *   and each summary is made once for what it is made from
 * @returns {{summaries: Map<string, object>, tags: Map<string, Map<string, string>>, cycles: string[][]}} summaries by
 *   `${file}#${component}`; tags: for each component, the summary each tag it renders (directly, or through a child of
 *   its module that may be expanded) is checked by
 */
export function summarizeModules(entry, { store, ...options } = {}) {
  const { component } = options;
  const resolve = store ? file => store.read(file) ?? undefined : options.resolve;
  if (typeof resolve !== 'function') throw new TypeError('summarizeModules needs resolve(file) -> source, or a store');
  const max = Math.ceil(Number(options.viewport?.max ?? 0));
  const modules = new Map();
  const load = file => {
    if (modules.has(file)) return modules.get(file);
    let entryOf = null;
    const source = resolve(file);
    if (typeof source === 'string') {
      try { entryOf = { file, source, ast: parseModule(source, host.compiledName(file)) }; }
      catch (error) { const at = error?.loc?.start ?? error?.loc; entryOf = { file, source, error: { code: /^TSRX\d+$/.test(error?.code ?? '') ? error.code : 'TSRX_SYNTAX', box: 'component', message: String(error?.message ?? error).replace(/ \(\d+:\d+\)$/, ''), ...(Number.isInteger(at?.line) ? { line: at.line } : {}) } }; }
    }
    modules.set(file, entryOf);
    return entryOf;
  };
  const target = (from, spec) => {
    if (!relative(spec)) return null;
    const path = posix.normalize(spec.startsWith('/') ? spec : posix.join(posix.dirname(from), spec));
    if (path.endsWith('.tsrx')) return load(path) ? path : null;
    return load(`${path}.tsrx`) ? `${path}.tsrx` : null;
  };
  // The component an exported name of a module is: {file, name}, {file, name, error} for a module that does not parse,
  // or null (not a .tsrx component this resolver finds).
  const exported = (file, name, seen = new Set()) => {
    const key = `${file}#${name}`;
    if (seen.has(key)) return null;
    seen.add(key);
    const mod = load(file);
    if (!mod) return null;
    if (mod.error) return { file, name, error: mod.error };
    for (const n of mod.ast.body) {
      if (name === 'default' && n.type === 'ExportDefaultDeclaration') return n.declaration?.type === 'Identifier' ? local(file, n.declaration.name, seen) : { file, name: 'default' };
      if (n.type !== 'ExportNamedDeclaration') continue;
      if (n.declaration?.type === 'FunctionDeclaration' && n.declaration.id?.name === name) return { file, name };
      for (const s of n.specifiers ?? []) if (nameOf(s.exported) === name) {
        if (!n.source) return local(file, nameOf(s.local), seen);
        const from = target(file, n.source.value);
        return from ? exported(from, nameOf(s.local), seen) : null;
      }
    }
    if (name !== 'default') for (const n of mod.ast.body) if (n.type === 'ExportAllDeclaration' && !n.exported) {
      const from = target(file, n.source.value), found = from && exported(from, name, seen);
      if (found) return found;
    }
    return null;
  };
  // What a name bound in a module is: a function of the module, an import, a namespace ({namespace: file}).
  const local = (file, name, seen = new Set()) => {
    const mod = load(file);
    if (!mod || mod.error) return null;
    for (const n of mod.ast.body) {
      if (n.type === 'FunctionDeclaration' && n.id?.name === name) return { file, name };
      if (n.type === 'ExportNamedDeclaration' && n.declaration?.type === 'FunctionDeclaration' && n.declaration.id?.name === name) return { file, name };
      if (n.type === 'ExportDefaultDeclaration' && /Function/.test(n.declaration?.type ?? '') && n.declaration.id?.name === name) return { file, name: 'default' };
      if (n.type !== 'ImportDeclaration') continue;
      for (const s of n.specifiers) if (s.local.name === name) {
        const from = target(file, n.source.value);
        if (!from) return null;
        if (s.type === 'ImportNamespaceSpecifier') return { namespace: from };
        return exported(from, s.type === 'ImportDefaultSpecifier' ? 'default' : nameOf(s.imported), seen);
      }
    }
    return null;
  };
  // The tags a component renders and what each resolves to (component keys), and the children of its own module.
  const nodes = new Map();
  const node = (file, name) => {
    const key = `${file}#${name}`;
    if (nodes.has(key)) return nodes.get(key);
    const entryNode = { key, file, name, tags: new Map(), sameModule: [] };
    nodes.set(key, entryNode);
    const mod = load(file);
    if (mod?.error) { entryNode.error = mod.error; return entryNode; }
    const fn = mod && host.componentNode(mod.ast, name);
    if (!fn) { entryNode.error = { code: 'U_TSRX_COMPONENT', box: 'component', message: `no component ${name} in ${file}` }; return entryNode; }
    for (const n of host.nodesOf(fn.body)) {
      if (n.type !== 'JSXElement') continue;
      const tag = n.openingElement.name;
      let found = null, written;
      if (tag.type === 'JSXIdentifier' && capitalized(tag.name)) { written = tag.name; found = local(file, tag.name); }
      else if (tag.type === 'JSXMemberExpression' && tag.object.type === 'JSXIdentifier' && !tag.object.object) {
        written = `${tag.object.name}.${tag.property.name}`;
        const ns = local(file, tag.object.name);
        found = ns?.namespace ? exported(ns.namespace, tag.property.name) : null;
      }
      if (!found || found.namespace) continue;
      const child = `${found.file}#${found.name}`;
      entryNode.tags.set(written, child);
      if (found.file === file) entryNode.sameModule.push(child);
      if (!nodes.has(child)) node(found.file, found.name);
      if (found.error) nodes.get(child).error ??= found.error;
    }
    return entryNode;
  };
  const root = node(entry, component ?? 'default');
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
  const summaries = new Map(), tagsOf = new Map();
  const fingerprintOptions = summaryOptions(options, max);
  // The summaries a component's analysis is given: its tags, and those of the children of its module it may expand.
  const given = key => {
    const out = new Map(), seen = new Set();
    const add = k => { if (seen.has(k)) return; seen.add(k); const n = nodes.get(k); for (const [tag, child] of n.tags) if (!out.has(tag)) out.set(tag, child); for (const child of n.sameModule) add(child); };
    add(key);
    return out;
  };
  for (const key of order) {
    const n = nodes.get(key);
    tagsOf.set(key, given(key));
    if (key === root.key && !options.summarizeEntry) continue;
    if (n.error) { summaries.set(key, unknownSummary({ component: n.name, file: n.file, reason: n.error, max, options: fingerprintOptions })); continue; }
    if (inCycle.has(key)) {
      summaries.set(key, unknownSummary({ component: n.name, file: n.file, max, options: fingerprintOptions,
        reason: { code: 'U_SUMMARY_CYCLE', box: 'component', message: `${n.name} (${n.file}) renders itself through ${cycles.find(c => c.includes(key)).join(' -> ')}` } }));
      continue;
    }
    const children = Object.fromEntries([...tagsOf.get(key)].filter(([, child]) => summaries.has(child)).map(([tag, child]) => [tag, summaries.get(child)]));
    const childSummaries = { ...children, ...(options.summaries ?? {}) };
    summaries.set(key, store
      // (Each summary is made from its component's part of the module: an edit of another component leaves it.)
      ? storedSummary(store, { kind: 'tsrx', file: n.file, name: n.name, named: n.file, options, given: childSummaries, fingerprintOptions, slice: componentSlice,
        make: ({ file, name, source, given, options }) => summarize({ file, name, source, given, options, max, fingerprintOptions, memo: store.analyses }) })
      : summarize({ file: n.file, name: n.name, source: componentSlice(load(n.file).source, n.name), given: childSummaries, options, max, fingerprintOptions }));
  }
  return { summaries, tags: tagsOf, entry: root.key, cycles };
}

// One component's summary from its children's (given): its widths, its heights, its min-content and max-content widths.
function summarize({ file, name, source, given, options, max, fingerprintOptions, memo = createAnalysisMemo() }) {
  // (Its analyses share a memo, the store's, else its own: some of them repeat an analysis with the same input.)
  const { resolve: _resolve, summarizeEntry: _entry, ...widths } = widthsOnly(options), rest = { ...widths, analysisMemo: memo };
  const result = host.analyzeTsrx(source, { ...rest, component: name, file, viewport: { ...rest.viewport, min: 0, max }, host: { min: 0, max }, summaries: given });
  const heights = options.viewport?.height;
  // A component that renders its children is analysed with the slot as tall as the viewport, over a range of heights
  // from 0, which stands for the children's height (slotHeights): its height is read as a function of theirs.
  const slotted = result.states.some(st => /<!--isle-boundary:slot /.test(st.html ?? ''));
  const blocks = heights ? host.analyzeTsrx(source, { ...rest, component: name, file, host: { min: 0, max }, summaries: given,
    ...(slotted ? { viewport: { ...rest.viewport, min: 0, max, height: slotRange }, slotHeights: true, scrollbars: rest.scrollbars ?? [{ name: 'overlay', inlineSize: 0, blockSize: 0 }] } : { viewport: { ...rest.viewport, min: 0, max, height: heights } }) }) : null;
  // Its min-content and max-content widths: the root in a grid column of that size, its slots empty.
  const at = size => host.analyzeTsrx(source, { ...rest, component: name, file, viewport: { ...rest.viewport, min: 0, max }, host: { min: 0, max }, summaries: given, intrinsic: size });
  const intrinsic = { min: at('min-content'), max: at('max-content') };
  // (The module's text stands for its CSS where the summary reads whether a height may follow the viewport's.)
  return inferSummary(result, { component: name, file, source, options: fingerprintOptions, dependencies: [...new Map([...(result.dependencies ?? []), ...(blocks?.dependencies ?? [])].map(d => [d.fingerprint, d])).values()], intrinsic, ...(blocks ? { blocks, css: source } : {}) });
}
