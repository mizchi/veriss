// veriss-tsrx: TSRX components (.tsrx) checked by veriss, in one of two dialects chosen by the target (options.target):
//
// - 'react' and 'isle': the value dialect (values.mjs). An expression is a JavaScript value, as the language says and
//   as these targets render it: an @for item is the item and its index a number.
// - 'solid' (the default): what the Solid target renders. Its Solid 2.0 output does not keep that meaning everywhere
//   (a keyed @for hands its children accessors), so it is read from the output itself, as follows.
//
// In the solid dialect a .tsrx module is compiled by the target's compiler and the result is read by the adapter that
// already reads that target: the Solid target (@tsrx/solid) writes Solid 2.0 TSX
// (@if as <Show>, @for as <For> with its key, @switch as <Switch> / <Match>, @try as <Errored> / <Loading>, a scoped
// <style> as a class on every element in its scope and the CSS that selects them), which veriss-solid reads in its 2.0
// dialect. Reading the compiler's output, not the .tsrx syntax, keeps the states and the scope classes the ones the
// target renders. Positions are mapped back to the .tsrx source through the compiler's source map.
import { compile } from '@tsrx/solid';
import { parseModule, getStyleElementStylesheet } from '@tsrx/core';
import { decode } from '@jridgewell/sourcemap-codec';
import { parse } from '@babel/parser';
import { basename } from 'node:path';
import { expandSolid, analyzeSolid } from 'veriss-solid';
import { notCompiled, analyzeStates } from 'veriss-adapter-core';
import { expandValues, scopeClasses } from './values.mjs';
import { summarizeModules, host as modulesHost } from './modules.mjs';

export { summarizeModules };

const tsrxCode = code => code.replace(/^U_(?:SOLID|REACT)_/, 'U_TSRX_');
const renamed = list => list?.map(u => ({ ...u, code: tsrxCode(u.code) }));
// the targets read, and the dialect each is read in
const dialects = { solid: 'solid', react: 'value', isle: 'value' };
const targets = Object.keys(dialects);

// The nodes under a node, position data skipped; a function's body is left out when skipFunctions (what a handler
// reads is not markup).
const nodesOf = function* (node, skipFunctions) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) yield* nodesOf(n, skipFunctions); return; }
  if (typeof node.type !== 'string') return;
  yield node;
  if (skipFunctions && /Function/.test(node.type)) return;
  for (const [k, v] of Object.entries(node)) if (k !== 'loc' && k !== 'metadata') yield* nodesOf(v, skipFunctions);
};

// Where the Solid target renders something other than what the .tsrx says. An @for with a key or an index compiles to
// <For keyed={…}> or <For keyed={false}>, whose children Solid 2.0 calls with the item as an accessor (and, keyed, the
// index too), while the target's output reads them as values: item.title is undefined, so its text is empty, and
// i === 0 is false. Measured with solid-js 2.0.0-rc.3 (the target's peer), 2.0.5 and 2.0.6; an @for with neither
// renders the item, and so does one whose item is destructured (the target reads it through a memo; measured with
// 2.0.6, but any destructuring is still taken as a read here).
function solidTargetGaps(scope) {
  const out = [];
  const reads = (body, name) => name && [...nodesOf(body, true)].some(n => n.type === 'Identifier' && n.name === name);
  for (const node of nodesOf(scope)) {
    if (node.type !== 'JSXForExpression' || !(node.key || node.index)) continue;
    const pattern = node.left?.declarations?.[0]?.id;
    const item = pattern?.type !== 'Identifier' || reads(node.body, pattern.name);
    const line = node.loc?.start.line;
    if (node.key && (item || reads(node.body, node.index?.name))) out.push({ code: 'U_TSRX_FOR_KEYED_ITEM', message: `@for with a key at line ${line}: the Solid target passes the item and the index to its markup as Solid 2.0's accessors, so reading them there renders undefined (not modeled)` });
    else if (!node.key && item) out.push({ code: 'U_TSRX_FOR_INDEXED_ITEM', message: `@for with an index at line ${line}: the Solid target passes the item to its markup as Solid 2.0's accessor, so reading it there renders undefined (not modeled)` });
  }
  return out;
}

// The exported components of a .tsrx module: 'default' when it has a default export, else the names of its exported
// functions.
function exportedComponents(ast) {
  if (ast.body.some(n => n.type === 'ExportDefaultDeclaration')) return ['default'];
  return ast.body.filter(n => n.type === 'ExportNamedDeclaration' && n.declaration?.type === 'FunctionDeclaration').map(n => n.declaration.id.name);
}
// The function node of a component ('default' or an exported name).
function componentNode(ast, name) {
  // export default C; names a function declared apart
  const named = ast.body.find(n => n.type === 'ExportDefaultDeclaration' && n.declaration?.type === 'Identifier');
  if (name === 'default' && named) name = named.declaration.name;
  for (const n of ast.body) {
    if (name === 'default' && n.type === 'ExportDefaultDeclaration' && /Function/.test(n.declaration?.type)) return n.declaration;
    if (n.type === 'ExportNamedDeclaration' && n.declaration?.type === 'FunctionDeclaration' && n.declaration.id.name === name) return n.declaration;
    if (n.type === 'FunctionDeclaration' && n.id?.name === name) return n;
  }
  return null;
}

// A position in the compiled module ({line: 1-based, column: 0-based}) as the position in the .tsrx source it was
// compiled from: the last mapped segment at or before it on its line.
const positionMap = map => {
  const lines = decode(map.mappings);
  return ({ line, column }) => {
    let found;
    for (const seg of lines[line - 1] ?? []) { if (seg[0] > column) break; if (seg.length >= 4) found = seg; }
    return found ? { line: found[2] + 1, column: found[3] } : { line, column };
  };
};

// The name a module is compiled and parsed under: its base name, as .tsrx. The scope class of each <style> is a hash
// of it, so the same file checked out anywhere has the same classes, and the parse's metadata names the compiler's.
const compiledName = file => { const name = basename(file); return name.endsWith('.tsrx') ? name : `${name}.tsrx`; };
/**
 * Compile a .tsrx module with the Solid target's compiler: the solid dialect's input, and in every dialect the scoped
 * CSS and the scope classes on each element (TSRX's scope pre-pass, shared by its targets).
 * @returns {{code: string, css: string, scopeClass: string | null, lineMap: Function}}
 */
export function compileTsrx(source, { file = 'component.tsrx' } = {}) {
  // The scope class is a hash of the file name and the CSS: the base name keeps it (and the output that names it) the
  // same wherever the file is checked out.
  const result = compile(source, compiledName(file));
  // @for's list is wrapped in the target's iterable helper; the list as the source writes it (padded to the same
  // length, so the source map's columns still hold) is what a state is named by. Only the helper's calls are
  // unwrapped: text or a string that spells it is markup.
  let code = result.code;
  const calls = [...nodesOf(parse(code, { sourceType: 'module', plugins: ['jsx', 'typescript'] }).program)]
    .filter(n => n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === '__for_items' && n.arguments.length === 1);
  for (const call of calls.sort((a, b) => b.start - a.start)) {
    const list = code.slice(call.arguments[0].start, call.arguments[0].end);
    if (!list.includes('\n')) code = code.slice(0, call.start) + list.padEnd(call.end - call.start) + code.slice(call.end);
  }
  return { code, css: result.css ?? '', scopeClass: result.cssHash ?? null, lineMap: positionMap(result.map) };
}

// The source with the keyword of each await expression replaced by spaces.
function withoutAwait(source, ast) {
  let out = source;
  for (const n of nodesOf(ast)) if (n.type === 'AwaitExpression' && source.startsWith('await', n.start)) out = out.slice(0, n.start) + '     ' + out.slice(n.start + 5);
  return out;
}

const unknownResult = unknowns => ({ status: 'unknown', states: [], unknowns, coverage: { states: 0, assumptions: [] }, findings: [] });

// What every entry point does first: the target, the compile and the component. Returns either {result} (nothing to
// read further) or the compiled module and the options for veriss-solid.
// The target a module is written for, when the options do not say: the one it imports from (isle, react, solid-js or
// @solidjs/web), else the Solid target.
function importedTarget(ast) {
  const from = ast.body.filter(n => n.type === 'ImportDeclaration').map(n => n.source.value);
  if (from.some(s => s === 'isle' || s.startsWith('isle/'))) return 'isle';
  if (from.some(s => s === 'react' || s.startsWith('react/') || s === 'react-dom')) return 'react';
  return 'solid';
}

function prepare(source, { target, component, file, ...options }) {
  if (target !== undefined && !targets.includes(target)) return { result: unknownResult([{ code: 'U_TSRX_TARGET', message: `the ${target} target is not read: only ${targets.join(', ')}` }]) };
  let compiled, ast;
  // parsed under the name it is compiled under: the scope hash of each <style> (its metadata) is a hash of that name
  try {
    ast = parseModule(source, compiledName(file ?? 'component.tsrx'));
    // (The value dialect takes only the stylesheet from the Solid compile, which refuses await: an async component's
    // awaits are blanked there, keeping every offset. The Solid dialect reads the compiled code and keeps the refusal.)
    compiled = compileTsrx(dialects[target ?? importedTarget(ast)] === 'value' ? withoutAwait(source, ast) : source, { file });
  }
  catch (error) {
    // acorn's SyntaxError has loc {line, column}; a TSRX rule's error has a code TSRXnnnn and loc {start, end}
    const at = error?.loc?.start ?? (error instanceof SyntaxError ? error.loc : null);
    if (!at) throw error;
    return { result: notCompiled([{ code: /^TSRX\d+$/.test(error.code ?? '') ? error.code : 'TSRX_SYNTAX', message: error.message.replace(/ \(\d+:\d+\)$/, ''), line: at.line, column: at.column + 1 }]) };
  }
  target ??= importedTarget(ast);
  const names = exportedComponents(ast);
  if (component === undefined && !names.includes('default')) {
    if (names.length === 1) component = names[0];
    else return { result: unknownResult([{ code: 'U_TSRX_COMPONENT', message: names.length ? `the module exports ${names.join(', ')}: name the one to check (component)` : 'the module exports no component' }]) };
  }
  if (dialects[target] === 'value') {
    const fn = componentNode(ast, component ?? 'default');
    if (!fn) return { result: unknownResult([{ code: 'U_TSRX_COMPONENT', message: `no component ${component ?? 'default export'} in the module` }]) };
    return { compiled, ast, fn, component: component ?? 'default', dialect: 'value', options: { ...options, ...(file ? { file } : {}) } };
  }
  // the gaps of the component checked; of the whole module when it is not found here (the reader reports that)
  const checked = componentNode(ast, component ?? 'default') ?? ast;
  const gaps = solidTargetGaps(checked);
  return { compiled, ast, gaps, blocks: styleBlocks(checked), dialect: 'solid', options: { ...options, ...(file ? { file } : {}), ...(component !== undefined && component !== 'default' ? { component } : {}), solid: 2, lineMap: compiled.lineMap } };
}

// The <style> blocks of a module that a check reads: those written in the components it renders. The compiler writes
// every block of the module into one stylesheet, each rule scoped by its block's tsrx-<hash> class; a rule of another
// component cannot match what is checked, so it would only be reported as matching nothing.
const styleBlocks = scopes => [...nodesOf(scopes)].filter(n => n.type === 'JSXStyleElement');
// The module's CSS with each top-level rule (or at-rule) scoped to a block not read blanked out, its newlines kept so
// the lines of the rest stay. A rule that names no block's class (a :global rule) is kept: it applies wherever the
// module's stylesheet does.
function ownCSS(css, blocks) {
  const read = new Set(blocks.map(b => b.metadata?.styleScopeHash).filter(Boolean));
  let out = '', start = 0, depth = 0;
  const flush = end => {
    const rule = css.slice(start, end), hashes = rule.match(/\btsrx-[0-9a-z]+\b/g) ?? [];
    out += hashes.length && !hashes.some(h => read.has(h)) ? rule.replace(/[^\n]/g, ' ') : rule;
    start = end;
  };
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '/' && css[i + 1] === '*') { const e = css.indexOf('*/', i + 2); i = e < 0 ? css.length : e + 1; continue; }
    if (c === '"' || c === "'") { let j = i + 1; while (j < css.length && css[j] !== c) j += css[j] === '\\' ? 2 : 1; i = j; continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) flush(i + 1);
    else if (c === ';' && depth === 0) flush(i + 1);
  }
  flush(css.length);
  return out;
}
// A selector warning at the line of its rule in the .tsrx: the rule as written in a block the check reads (its scope
// class taken away), in the block whose class the selector names.
function atStyleLines(result, source, blocks) {
  if (!result.selectors?.warnings?.length) return result;
  const lineAt = offset => source.slice(0, offset).split('\n').length;
  const lineOfRule = selector => {
    const hash = /\.(tsrx-[0-9a-z]+)/.exec(selector ?? '')?.[1];
    if (!hash) return undefined;
    const bare = selector.replace(/\.tsrx-[0-9a-z]+/g, '').trim();
    const pattern = new RegExp(`(^|[\\s{};,])(${bare.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')})\\s*[{,]`);
    // the blocks of the selector's scope first (the scope's class is its first block's)
    const order = [...blocks].sort((a, b) => (b.metadata?.styleScopeHash === hash) - (a.metadata?.styleScopeHash === hash));
    for (const b of order) {
      const from = b.openingElement.end, m = pattern.exec(source.slice(from, b.closingElement.start));
      if (m) return lineAt(from + m.index + m[1].length);
    }
    return undefined;
  };
  const warnings = result.selectors.warnings.map(w => w.sourceLine !== undefined || w.nesting ? w : { ...w, ...(lineOfRule(w.selector) ? { sourceLine: lineOfRule(w.selector) } : {}) });
  return { ...result, selectors: { ...result.selectors, warnings } };
}

// The selectors the compiler removed, as matching no element in the scope of their <style> (the elements inside the one
// holding it). It writes each as a comment: a rule as /* (unused) selector { … } */, one selector of a list as
// /* (unused) selector */, and a rule with nothing left in it (its nested rules all removed) as /* (empty) rule */.
// The browser never applies them, and the analysis never sees them, so each is reported here, at its line in a block the
// check reads, with its whole selector (a nested rule's, its parents' with it). The rules are read from the blocks as
// the compiler parses them. A selector, or an emptied rule, written as well where the compiler kept it is not reported:
// which of them it removed is not known. In an emptied rule only the rules with declarations are reported: the
// compiler removes such a rule only for matching nothing, while an empty rule (.tag {}) is emptied whatever it matches.
function prunedSelectors(css, source, read, all) {
  const spaced = text => text.replace(/\s+/g, ' ').trim();
  const counted = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  const removed = new Map(), emptied = new Map();
  for (const [, kind, text] of css.matchAll(/\/\* \((unused|empty)\) ([\s\S]*?)\*\//g)) {
    if (kind === 'empty') { counted(emptied, text.replace(/\*\\\//g, '*/')); continue; }
    const head = text.split('{')[0];
    let depth = 0, from = 0;
    for (let i = 0; i <= head.length; i++) {
      const c = head[i];
      if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth--;
      else if ((c === ',' && depth === 0) || i === head.length) { const part = spaced(head.slice(from, i)); if (part) counted(removed, part); from = i + 1; }
    }
  }
  if (!removed.size && !emptied.size) return [];
  // Each rule of the blocks: its selectors as written, each with its whole selector and offset in the module.
  const rules = [];
  const visit = (nodes, block, base, text, parent) => {
    for (const node of nodes ?? []) {
      if (node.type === 'Atrule') { visit(node.block?.children, block, base, text, parent); continue; }
      if (node.type !== 'Rule') continue;
      const parts = node.prelude.children.map(sel => {
        const written = spaced(text.slice(sel.start, sel.end));
        const whole = parent ? parent.parts.flatMap(p => p.whole.map(w => written.includes('&') ? written.replaceAll('&', w) : `${w} ${written}`)) : [written];
        return { written, whole, offset: base + sel.start };
      });
      const rule = { block, parts, text: text.slice(node.start, node.end), node, children: [] };
      rules.push(rule);
      parent?.children.push(rule);
      visit(node.block?.children, block, base, text, rule);
    }
  };
  for (const block of all) { const sheet = getStyleElementStylesheet(block); if (sheet) visit(sheet.children, block, sheet.sourceStart, sheet.source); }
  const lineAt = offset => source.slice(0, offset).split('\n').length;
  const reading = new Set(read.map(b => b.start));
  const warnings = [];
  const report = (block, part) => {
    if (!reading.has(block.start)) return;
    const selector = part.whole.join(', ');
    warnings.push({ code: 'W_CSS_SELECTOR_UNMATCHED', selector, sourceLine: lineAt(part.offset), message: `${selector} matches no element inside the element holding its <style>, so the tsrx compiler removes the rule (that element and its ancestors are outside the <style>'s scope)` });
  };
  const declares = rule => rule.node.block?.children?.some(n => n.type === 'Declaration');
  const within = rule => [rule, ...rule.children.flatMap(within)];
  // (An emptied rule is written whole in its comment: neither it nor a rule in it is one an /* (unused) */ names.)
  const inEmptied = new Set();
  for (const [text, count] of emptied) {
    const at = rules.filter(r => r.text === text);
    if (at.length !== count) continue;
    for (const r of at) for (const inner of within(r)) { inEmptied.add(inner); if (declares(inner)) for (const part of inner.parts) report(inner.block, part); }
  }
  for (const [written, count] of removed) {
    const at = rules.filter(r => !inEmptied.has(r)).flatMap(r => r.parts.filter(p => p.written === written).map(part => ({ block: r.block, part })));
    if (at.length === count) for (const { block, part } of at) report(block, part);
  }
  return warnings;
}
const withPruned = (result, prepared, source, read) => {
  if (!prepared.options.selectors) return result;
  const pruned = prunedSelectors(prepared.compiled.css ?? '', source, read, styleBlocks(prepared.ast));
  return pruned.length ? { ...result, selectors: { ...(result.selectors ?? {}), warnings: [...(result.selectors?.warnings ?? []), ...pruned] } } : result;
};

// The value dialect's expansion, with what it cannot read of the module's styles.
function expandValueDialect(source, { compiled, ast, fn, options }) {
  const out = expandValues(ast, fn, { source, scope: scopeClasses(compiled), eachCounts: options.eachCounts, maxStates: options.maxStates, sourceLines: options.sourceLines, summaries: Object.keys(options.summaries ?? {}) });
  // a theme (a <style> assigned to a name, or applied with apply) puts classes the scope map does not carry
  const styles = ast.metadata?.styles;
  if (styles?.assigned?.length || [...(styles?.standalone ?? [])].some(s => s.metadata?.styleApplies?.length))
    out.unknowns.push({ code: 'U_TSRX_STYLE_APPLY', message: 'a <style> assigned to a name or applied with apply: the classes it puts on elements are not read' });
  return { ...out, css: ownCSS(compiled.css, styleBlocks(out.components)) };
}

export function expandTsrx(source, options = {}) {
  const prepared = prepare(source, options);
  const { result, compiled, gaps, options: solidOptions } = prepared;
  if (result) return { states: [], css: '', unknowns: result.unknowns, assumptions: [], dynamics: [], ...(result.compileErrors ? { compileErrors: result.compileErrors } : {}) };
  if (prepared.dialect === 'value') return expandValueDialect(source, prepared);
  const out = expandSolid(compiled.code, solidOptions);
  return { ...out, css: `${out.css ?? ''}${ownCSS(compiled.css, prepared.blocks)}`, unknowns: [...renamed(out.unknowns), ...gaps] };
}

export function analyzeTsrx(source, options = {}) {
  // resolve (file -> source): the .tsrx modules this one imports are resolved and their components summarized from the
  // leaves (modules.mjs); each child is then checked by its summary, as with options.summaries (which win).
  // With store (ADR-0032) in place of resolve, the modules are the store's inputs, this one the source given.
  if ((typeof options.resolve === 'function' || options.store) && options.file) {
    const { resolve: _resolve, store, ...rest } = options;
    // (The text given is the file's in the store, whether or not it reads as a component: another module's check reads it.)
    if (store) store.set(options.file, source);
    const probe = prepare(source, rest);
    if (probe.result || probe.dialect !== 'value') return analyzeTsrx(source, rest);
    // The component prepare chose (a module's only export when none is named) is the graph's entry too.
    const graph = summarizeModules(options.file, { ...rest, component: probe.component, ...(store ? { store } : { resolve: file => file === options.file ? source : options.resolve(file) }), ...(options.target ? {} : { target: importedTarget(probe.ast) }) });
    const summaries = Object.fromEntries([...graph.tags.get(graph.entry)].filter(([, child]) => graph.summaries.has(child)).map(([tag, child]) => [tag, graph.summaries.get(child)]));
    return analyzeTsrx(source, { ...rest, summaries: { ...summaries, ...(options.summaries ?? {}) } });
  }
  const prepared = prepare(source, options);
  const { result, compiled, gaps, options: solidOptions } = prepared;
  if (result) return result;
  if (prepared.dialect === 'value') {
    const run = summaries => {
      const options = { ...prepared.options, summaries };
      const expanded = expandValueDialect(source, { ...prepared, options });
      const { css = '', eachCounts, maxStates, sourceLines, file, ...rest } = options;
      return { expanded, result: withPruned(atStyleLines(analyzeStates({ ...expanded, css: `${css}\n${expanded.css}` }, rest), source, styleBlocks(expanded.components)), prepared, source, styleBlocks(expanded.components)) };
    };
    const summaries = prepared.options.summaries ?? {}, first = run(summaries);
    // ADR-0031: a child is checked by its summary; where the parent's layout asks for the child's own size
    // (U_LAYOUT_CHILD_SIZE), one defined in this module is expanded instead (its own size is then known).
    const asked = new Set(first.result.states.flatMap(s => s.report.diagnostics ?? []).filter(d => d.code === 'U_LAYOUT_CHILD_SIZE').map(d => d.child));
    const expand = first.expanded.summarized.filter(c => c.local && asked.has(c.name)).map(c => c.name);
    if (!expand.length) return first.result;
    const again = run(Object.fromEntries(Object.entries(summaries).filter(([name]) => !expand.includes(name))));
    return { ...again.result, expanded: expand };
  }
  // The scoped CSS is the component's, after any stylesheet given for it (options.css).
  // (veriss-solid does not expand a child component: the blocks read are the component's own)
  const out = withPruned(atStyleLines(analyzeSolid(compiled.code, { ...solidOptions, css: `${solidOptions.css ?? ''}\n${ownCSS(compiled.css, prepared.blocks)}` }), source, prepared.blocks), prepared, source, prepared.blocks);
  const unknowns = [...renamed(out.unknowns), ...gaps];
  return { ...out, status: gaps.length && out.status === 'verified' ? 'unknown' : out.status, unknowns };
}

Object.assign(modulesHost, { analyzeTsrx, componentNode, nodesOf, compiledName });
