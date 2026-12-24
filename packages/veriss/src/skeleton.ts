// Compile a verified SPA outlet into a small, inert picture of its layout.
import postcss from 'postcss';
import {geometryRules} from './skeleton-styles.ts';
import {baseStyle, partStyle, emptyStyle} from './skeleton-vocabulary.ts';
import {compileSelector, matches, PARENT} from './layout/selectors.ts';
import {normalizeTree} from './tree.ts';
import {analyzeHTML, htmlBoxTree} from './html.ts';
import {exact, sub} from './layout/linear.ts';
import {mayStartAboveFold} from './first-view-geometry.ts';
import {verissValue} from './veriss-attribute.ts';
import type {LayoutOptions, LayoutAffine} from './layout-contracts.ts';
import type { Box } from './layout/types.ts';

export interface SkeletonOptions extends Pick<LayoutOptions, 'css' | 'boxes' | 'images' | 'trustImageAttributes'> {
  viewport: {min: number; max: number; height: {min: number; max: number}};
}
export interface SkeletonPlan {status: 'ready'; parts: number; css: string}
export type PackedSkeleton = readonly [0, number, string] | readonly [1, number, string, ...string[]];

export {packSkeleton} from './skeleton-pack.ts';

const unknown = (...reasons: any[]) => ({status: 'unknown', reasons});
const coefficients = (a: LayoutAffine) => [a.coefficient, a.heightCoefficient ?? '0', a.constant];
const same = (a: LayoutAffine, b: { coefficient: string; constant: string; } | LayoutAffine | undefined) => a && b && coefficients(a).every((v, i) => v === coefficients(b)[i]);
const zero = {coefficient: '0', constant: '0'};
const full = {coefficient: '1', constant: '0'};

// Keep rational breakpoints and dimensions exact for CSS calc(), including strict edges.
function term(value: string, unit: string, scale = 1n) {
  const [n, d = '1'] = value.split('/');
  const numerator = BigInt(n) * scale, denominator = BigInt(d);
  return numerator % denominator === 0n ? `${numerator / denominator}${unit}` : `${numerator}${unit} / ${denominator}`;
}
function length(a: LayoutAffine | { coefficient: string; heightCoefficient: string; constant: string; }) {
  const terms = coefficients(a).flatMap((v, i) => v === '0' ? [] : [term(v, ['cqw', 'vh', 'px'][i], i < 2 ? 100n : 1n)]);
  if (!terms.length) return '0';
  const expr = terms.join(' + ').replaceAll(' + -', ' - ');
  return terms.length === 1 && !expr.includes('/') ? expr : `calc(${expr})`;
}
function relativeTop(top: LayoutAffine, origin: LayoutAffine) {
  if (same(origin, zero)) return length(top);
  const fraction = (v: string) => {const [n, d = '1'] = v.split('/'); return {n: BigInt(n), d: BigInt(d)};};
  const [coefficient, heightCoefficient, constant] = coefficients(top).map((v, i) =>
    exact(sub(fraction(v), fraction(coefficients(origin)[i]))));
  return length({coefficient, heightCoefficient, constant});
}
function bound(value: string) {
  const px = term(value, 'px');
  return px.includes('/') ? `calc(${px})` : px;
}
function condition(row: any, viewport: { min: number; max: number; height: { min: number; max: number; }; }) {
  const clauses = [];
  for (const [axis, range, domain] of [['width', row.range, viewport], ['height', row.heightRange, viewport.height]]) {
    if (range.minExact !== String(domain.min) || !range.minInclusive) clauses.push(`(${axis}${range.minInclusive ? '>=' : '>'}${bound(range.minExact)})`);
    if (range.maxExact !== String(domain.max) || !range.maxInclusive) clauses.push(`(${axis}${range.maxInclusive ? '<=' : '<'}${bound(range.maxExact)})`);
  }
  return clauses.join(' and ');
}

// For a single responsive breakpoint, emit shared geometry once and just the changed
// properties in the override. A part missing on one side keeps its zero-height default.
function complementary(a: string, b: string) {
  const match = /^\((width|height)([<>]=?)([^)]+)\)$/.exec(a);
  if (!match) return false;
  const opposite: Record<string, any> = {'>=': '<', '<': '>=', '>': '<=', '<=': '>'};
  return b === `(${match[1]}${opposite[match[2]]}${match[3]})`;
}

// Only the outlet's contents and aria-busy change in the light DOM. Selectors which can
// observe them must keep matching the same persistent shell elements, including the outlet.
function changedShellSelector(html: string, path: string, css: string) {
  const sensitive = /:(?:has\(|empty\b)|\[\s*aria-busy\b/i;
  if (!sensitive.test(css)) return null;
  const sheet = postcss.parse(css);
  const sources = new Set<string>();
  sheet.walkAtRules(/^scope$/i, rule => { if (sensitive.test(rule.params)) sources.add('@scope ' + rule.params); });
  sheet.walkRules(rule => { for (const source of rule.selectors) if (sensitive.test(source)) sources.add(source); });
  if (!sources.size) return null;
  const {root} = normalizeTree(htmlBoxTree(html).tree, 'page');
  const shell: Box[] = [];
  let outlet, svg = false;
  function visit(box: Box, parent?: Box) {
    if (parent) box[PARENT] = parent;
    if (!box.path.startsWith(path + '/')) shell.push(box);
    if (box.path === path) outlet = box;
    if (box.svgTree?.length) svg = true;
    for (const child of [...(box.children ?? []), ...(box.inline ?? [])]) visit(child, box);
  }
  visit(root);
  if (!outlet) return 'unresolved outlet';
  const checks = [];
  for (const source of sources) {
    // SVG descendants and conditional scope roots are not represented by this match comparison.
    if ((source as any).startsWith('@scope ') || (svg && /:has\(/i.test(source as any))) return source;
    let sel;
    try { sel = compileSelector(source); } catch { return source; }
    const state = new Set([sel.state, sel.pseudoElement && '::' + sel.pseudoElement].filter(Boolean));
    const match = (box: Box) => matches(sel, box, state);
    checks.push({source, match, before: shell.map(match)});
  }
  (outlet as any).attributes = {...(outlet as any).attributes, 'aria-busy': 'true'};
  (outlet as any).children = [{tag: 'div', classes: [], attributes: {inert: '', 'aria-hidden': 'true'}, path: path + '/0', [PARENT]: outlet}];
  (outlet as any).inline = [];
  (outlet as any).text = false;
  (outlet as any).whitespace = false;
  return checks.find(({match, before}) => shell.some((box, i) => match(box) !== before[i]))?.source ?? null;
}

export function generateSkeleton(source: string, {css, viewport, boxes, images, trustImageAttributes}: SkeletonOptions): SkeletonPlan | {status: 'unknown'; reasons: string[]} {
  if (!viewport?.height) throw new TypeError('A skeleton needs a viewport width and height range');
  const {tree} = htmlBoxTree(source);
  const document = tree.tag === 'html';
  const html = document ? source : `<!doctype html><html><body>${source}</body></html>`;
  const report = analyzeHTML(html, {css, viewport, boxes, images, trustImageAttributes, name: 'page',
    scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]});
  if (report.status !== 'verified') return unknown(...new Set(report.diagnostics.map(d => d.code))) as any;
  const nodes: { box: Box; path: string }[] = [];
  function visit(box: Box, path: string) {
    nodes.push({box, path});
    for (const [i, child] of (box.children ?? []).entries()) visit(child, `${path}/${i}`);
    for (const [i, child] of (box.inline ?? []).entries()) visit(child, `${path}/inline-${i}`);
  }
  visit(tree, document ? 'page' : 'page/0/0');
  const skeleton = (box: Box) => verissValue(box.attributes?.['data-veriss'], 'skeleton');
  const outlets = document ? nodes.filter(({box}) => skeleton(box) === 'outlet') : [nodes[0]];
  if (outlets.length !== 1) return unknown('Mark exactly one outlet with data-veriss="skeleton: outlet" in the document') as any;
  const {box: outlet, path: name} = outlets[0];
  const changed = changedShellSelector(html, name, css);
  if (changed) return unknown('The loading shell may change selector matches: ' + changed) as any;
  const marked = nodes.filter(({box, path}) => path.startsWith(name + '/') && skeleton(box) === 'placeholder').map(n => n.path);
  const paths = marked.length ? marked : (outlet.children ?? []).map((_: Box, i: number) => `${name}/${i}`);
  const selected = new Set([name, ...paths]);
  const rows = report.sizes.filter(r => selected.has(r.path));
  const roots = rows.filter(r => r.path === name);
  if (roots.some(r => r.childMarginCollapsedThrough)) return unknown('Child margins collapse through the outlet and change the position of the surrounding shell') as any;
  const origin = roots[0]?.rect?.blockStart;
  if (!origin || roots.some(r => r.display !== 'block' || r.position !== 'static' || !r.rect ||
      !same(r.rect.inlineStart, zero) || !same(r.rect.blockStart, origin) || !same(r.rect.inlineSize, full) ||
      !same(r.rect.inlineSize, r.contentInlineSize) || !same(r.rect.blockSize, r.contentBlockSize))) {
    return unknown('The outlet must be a full-width static block without padding or borders and have a consistent block origin') as any;
  }
  const parts = new Map();
  const variants = new Map();
  for (const row of rows) {
    if (!row.rect || !row.heightRange || row.region?.constraints.some(c => c.coefficient !== '0' && (c.heightCoefficient ?? '0') !== '0')) {
      return unknown('The selected geometry needs a non-rectangular or unresolved viewport region') as any;
    }
    const {inlineStart, blockStart, inlineSize, blockSize} = row.rect;
    let part = 0, geometry: Record<string, string> = {height: length(blockSize)};
    if (row.path !== name) {
      if (!mayStartAboveFold(row) || same(inlineSize, zero) || same(blockSize, zero)) continue;
      if (!parts.has(row.path)) parts.set(row.path, parts.size + 1);
      part = parts.get(row.path);
      geometry = {left: length(inlineStart), top: relativeTop(blockStart, origin), width: same(inlineSize, full) ? '100%' : length(inlineSize), ...geometry};
    }
    if (!variants.has(part)) variants.set(part, new Map());
    const states = variants.get(part);
    const query = condition(row, viewport);
    if (states.has(query) && JSON.stringify(states.get(query)) !== JSON.stringify(geometry)) return unknown('A viewport region has multiple geometries') as any;
    states.set(query, geometry);
  }
  const groups = new Map();
  function emit(query: string, part: number, geometry: { height: string; left?: string; top?: string; width?: string }, inherited: any) {
    const decls = Object.entries(geometry).filter(([p, v]) => inherited[p] !== v).map(([p, v]) => `${p}:${v}`);
    if (!decls.length) return;
    if (!groups.has(query)) groups.set(query, []);
    groups.get(query).push([part, decls]);
  }
  const defaults = {left: '0', top: '0', width: '100%', height: '0'};
  for (const [part, states] of variants) {
    const entries = [...states];
    if (entries.length === 2 && complementary(entries[0][0], entries[1][0])) {
      const [[, base], [when, other]] = entries;
      emit('', part, base, defaults);
      emit(when, part, other, base);
    } else for (const [when, geometry] of entries) emit(when, part, geometry, defaults);
  }
  const rules = geometryRules(groups, parts.size);
  const domain = `(${viewport.min}px <= width <= ${viewport.max}px) and (${viewport.height.min}px <= height <= ${viewport.height.max}px)`;
  return {status: 'ready', parts: parts.size, css: baseStyle + (parts.size ? partStyle : emptyStyle) + (rules ? `@media ${domain}{${rules}}` : '')};
}
