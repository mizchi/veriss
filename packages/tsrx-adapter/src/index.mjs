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
import { parseModule } from '@tsrx/core';
import { decode } from '@jridgewell/sourcemap-codec';
import { parse } from '@babel/parser';
import { basename } from 'node:path';
import { expandSolid, analyzeSolid } from 'veriss-solid';
import { notCompiled, analyzeStates } from 'veriss-adapter-core';
import { expandValues, scopeClasses } from './values.mjs';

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

/**
 * Compile a .tsrx module with the Solid target's compiler: the solid dialect's input, and in every dialect the scoped
 * CSS and the scope classes on each element (TSRX's scope pre-pass, shared by its targets).
 * @returns {{code: string, css: string, scopeClass: string | null, lineMap: Function}}
 */
export function compileTsrx(source, { file = 'component.tsrx' } = {}) {
  // The scope class is a hash of the file name and the CSS: the base name keeps it (and the output that names it) the
  // same wherever the file is checked out.
  const name = basename(file);
  const result = compile(source, name.endsWith('.tsrx') ? name : `${name}.tsrx`);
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
  try { compiled = compileTsrx(source, { file }); ast = parseModule(source, file ?? 'component.tsrx'); }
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
    return { compiled, ast, fn, dialect: 'value', options: { ...options, ...(file ? { file } : {}) } };
  }
  // the gaps of the component checked; of the whole module when it is not found here (the reader reports that)
  const gaps = solidTargetGaps(componentNode(ast, component ?? 'default') ?? ast);
  return { compiled, gaps, dialect: 'solid', options: { ...options, ...(file ? { file } : {}), ...(component !== undefined && component !== 'default' ? { component } : {}), solid: 2, lineMap: compiled.lineMap } };
}

// The value dialect's expansion, with what it cannot read of the module's styles.
function expandValueDialect(source, { compiled, ast, fn, options }) {
  const out = expandValues(ast, fn, { source, scope: scopeClasses(compiled), eachCounts: options.eachCounts, maxStates: options.maxStates, sourceLines: options.sourceLines });
  // a theme (a <style> assigned to a name, or applied with apply) puts classes the scope map does not carry
  const styles = ast.metadata?.styles;
  if (styles?.assigned?.length || [...(styles?.standalone ?? [])].some(s => s.metadata?.styleApplies?.length))
    out.unknowns.push({ code: 'U_TSRX_STYLE_APPLY', message: 'a <style> assigned to a name or applied with apply: the classes it puts on elements are not read' });
  return { ...out, css: compiled.css };
}

export function expandTsrx(source, options = {}) {
  const prepared = prepare(source, options);
  const { result, compiled, gaps, options: solidOptions } = prepared;
  if (result) return { states: [], css: '', unknowns: result.unknowns, assumptions: [], dynamics: [], ...(result.compileErrors ? { compileErrors: result.compileErrors } : {}) };
  if (prepared.dialect === 'value') return expandValueDialect(source, prepared);
  const out = expandSolid(compiled.code, solidOptions);
  return { ...out, css: `${out.css ?? ''}${compiled.css}`, unknowns: [...renamed(out.unknowns), ...gaps] };
}

export function analyzeTsrx(source, options = {}) {
  const prepared = prepare(source, options);
  const { result, compiled, gaps, options: solidOptions } = prepared;
  if (result) return result;
  if (prepared.dialect === 'value') {
    const expanded = expandValueDialect(source, prepared);
    const { css = '', eachCounts, maxStates, sourceLines, file, ...rest } = prepared.options;
    return analyzeStates({ ...expanded, css: `${css}\n${expanded.css}` }, rest);
  }
  // The scoped CSS is the component's, after any stylesheet given for it (options.css).
  const out = analyzeSolid(compiled.code, { ...solidOptions, css: `${solidOptions.css ?? ''}\n${compiled.css}` });
  const unknowns = [...renamed(out.unknowns), ...gaps];
  return { ...out, status: gaps.length && out.status === 'verified' ? 'unknown' : out.status, unknowns };
}
