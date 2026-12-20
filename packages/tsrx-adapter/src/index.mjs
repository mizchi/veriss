// veriss-tsrx: TSRX components (.tsrx) checked by veriss. A .tsrx module is compiled by its target's own compiler and
// the result is read by the adapter that already reads that target: the Solid target (@tsrx/solid) writes Solid 2.0 TSX
// (@if as <Show>, @for as <For> with its key, @switch as <Switch> / <Match>, @try as <Errored> / <Loading>, a scoped
// <style> as a class on every element in its scope and the CSS that selects them), which veriss-solid reads in its 2.0
// dialect. Reading the compiler's output, not the .tsrx syntax, keeps the states and the scope classes the ones the
// target renders. Positions are mapped back to the .tsrx source through the compiler's source map.
import { compile } from '@tsrx/solid';
import { parseModule } from '@tsrx/core';
import { decode } from '@jridgewell/sourcemap-codec';
import { basename } from 'node:path';
import { expandSolid, analyzeSolid } from 'veriss-solid';
import { notCompiled } from 'veriss-adapter-core';

const tsrxCode = code => code.replace(/^U_(?:SOLID|REACT)_/, 'U_TSRX_');
const renamed = list => list?.map(u => ({ ...u, code: tsrxCode(u.code) }));
const targets = ['solid'];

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

// Where the Solid target renders something other than what the .tsrx says. A keyed @for compiles to <For keyed={…}>,
// whose children Solid 2.0 calls with the item as an accessor (measured with solid-js 2.0.0-rc.3, the target's peer,
// and 2.0.5), while the target's output reads it as the item: item.title is undefined, so its text is empty.
function solidTargetGaps(ast) {
  const out = [];
  for (const node of nodesOf(ast)) {
    if (node.type !== 'JSXForExpression' || !node.key) continue;
    const pattern = node.left?.declarations?.[0]?.id;
    const names = new Set(pattern?.type === 'Identifier' ? [pattern.name] : []);
    const reads = pattern?.type !== 'Identifier' || [...nodesOf(node.body, true)].some(n => n.type === 'Identifier' && names.has(n.name));
    if (reads) out.push({ code: 'U_TSRX_FOR_KEYED_ITEM', message: `@for with a key at line ${node.loc?.start.line}: the Solid target passes the item to its markup as Solid 2.0's accessor, so reading it there renders undefined (not modeled)` });
  }
  return out;
}

// The exported components of a .tsrx module: 'default' when it has a default export, else the names of its exported
// functions.
function exportedComponents(ast) {
  if (ast.body.some(n => n.type === 'ExportDefaultDeclaration')) return ['default'];
  return ast.body.filter(n => n.type === 'ExportNamedDeclaration' && n.declaration?.type === 'FunctionDeclaration').map(n => n.declaration.id.name);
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
 * Compile a .tsrx module with the target's compiler.
 * @returns {{code: string, css: string, scopeClass: string | null, lineMap: Function}}
 */
export function compileTsrx(source, { file = 'component.tsrx', target = 'solid' } = {}) {
  if (target !== 'solid') throw new TypeError(`target: one of ${targets.join(', ')}, not ${target}`);
  // The scope class is a hash of the file name and the CSS: the base name keeps it (and the output that names it) the
  // same wherever the file is checked out.
  const name = basename(file);
  const result = compile(source, name.endsWith('.tsrx') ? name : `${name}.tsrx`);
  // @for's list is wrapped in the target's iterable helper; the list as the source writes it (padded to the same
  // length, so the source map's columns still hold) is what a state is named by.
  const code = result.code.replace(/__for_items\(([^()]*)\)/g, (m, list) => list.padEnd(m.length));
  return { code, css: result.css ?? '', scopeClass: result.cssHash ?? null, lineMap: positionMap(result.map) };
}

const unknownResult = unknowns => ({ status: 'unknown', states: [], unknowns, coverage: { states: 0, assumptions: [] }, findings: [] });

// What every entry point does first: the target, the compile and the component. Returns either {result} (nothing to
// read further) or the compiled module and the options for veriss-solid.
function prepare(source, { target = 'solid', component, file, ...options }) {
  if (!targets.includes(target)) return { result: unknownResult([{ code: 'U_TSRX_TARGET', message: `the ${target} target is not read: only ${targets.join(', ')}` }]) };
  let compiled, ast;
  try { compiled = compileTsrx(source, { file, target }); ast = parseModule(source, file ?? 'component.tsrx'); }
  catch (error) {
    // acorn's SyntaxError has loc {line, column}; a TSRX rule's error has a code TSRXnnnn and loc {start, end}
    const at = error?.loc?.start ?? (error instanceof SyntaxError ? error.loc : null);
    if (!at) throw error;
    return { result: notCompiled([{ code: /^TSRX\d+$/.test(error.code ?? '') ? error.code : 'TSRX_SYNTAX', message: error.message.replace(/ \(\d+:\d+\)$/, ''), line: at.line, column: at.column + 1 }]) };
  }
  const names = exportedComponents(ast);
  if (component === undefined && !names.includes('default')) {
    if (names.length === 1) component = names[0];
    else return { result: unknownResult([{ code: 'U_TSRX_COMPONENT', message: names.length ? `the module exports ${names.join(', ')}: name the one to check (component)` : 'the module exports no component' }]) };
  }
  return { compiled, gaps: solidTargetGaps(ast), options: { ...options, ...(file ? { file } : {}), ...(component !== undefined && component !== 'default' ? { component } : {}), solid: 2, lineMap: compiled.lineMap } };
}

export function expandTsrx(source, options = {}) {
  const { result, compiled, gaps, options: solidOptions } = prepare(source, options);
  if (result) return { states: [], css: '', unknowns: result.unknowns, assumptions: [], dynamics: [], ...(result.compileErrors ? { compileErrors: result.compileErrors } : {}) };
  const out = expandSolid(compiled.code, solidOptions);
  return { ...out, css: `${out.css ?? ''}${compiled.css}`, unknowns: [...renamed(out.unknowns), ...gaps] };
}

export function analyzeTsrx(source, options = {}) {
  const { result, compiled, gaps, options: solidOptions } = prepare(source, options);
  if (result) return result;
  // The scoped CSS is the component's, after any stylesheet given for it (options.css).
  const out = analyzeSolid(compiled.code, { ...solidOptions, css: `${solidOptions.css ?? ''}\n${compiled.css}` });
  const unknowns = [...renamed(out.unknowns), ...gaps];
  return { ...out, status: gaps.length && out.status === 'verified' ? 'unknown' : out.status, unknowns };
}
