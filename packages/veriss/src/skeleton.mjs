// Compile a verified SPA outlet into a small, inert picture of its layout.
import postcss from 'postcss';
import {compileSelector, matches, PARENT} from './layout/selectors.mjs';
import {normalizeTree} from './tree.mjs';
import {analyzeHTML, htmlBoxTree} from './html.mjs';
import {exact, sub} from './layout/linear.mjs';
import {mayStartAboveFold} from './first-view-geometry.mjs';

const unknown = (...reasons) => ({status: 'unknown', reasons});
const coefficients = a => [a.coefficient, a.heightCoefficient ?? '0', a.constant];
const same = (a, b) => a && b && coefficients(a).every((v, i) => v === coefficients(b)[i]);
const zero = {coefficient: '0', constant: '0'};
const full = {coefficient: '1', constant: '0'};

// Keep rational breakpoints and dimensions exact for CSS calc(), including strict edges.
function term(value, unit, scale = 1n) {
  const [n, d = '1'] = value.split('/');
  const numerator = BigInt(n) * scale, denominator = BigInt(d);
  return numerator % denominator === 0n ? `${numerator / denominator}${unit}` : `${numerator}${unit} / ${denominator}`;
}
function length(a) {
  const terms = coefficients(a).flatMap((v, i) => v === '0' ? [] : [term(v, ['cqw', 'vh', 'px'][i], i < 2 ? 100n : 1n)]);
  if (!terms.length) return '0';
  const expr = terms.join(' + ').replaceAll(' + -', ' - ');
  return terms.length === 1 && !expr.includes('/') ? expr : `calc(${expr})`;
}
function relativeTop(top, origin) {
  if (same(origin, zero)) return length(top);
  const fraction = v => {const [n, d = '1'] = v.split('/'); return {n: BigInt(n), d: BigInt(d)};};
  const [coefficient, heightCoefficient, constant] = coefficients(top).map((v, i) =>
    exact(sub(fraction(v), fraction(coefficients(origin)[i]))));
  return length({coefficient, heightCoefficient, constant});
}
function bound(value) {
  const px = term(value, 'px');
  return px.includes('/') ? `calc(${px})` : px;
}
function condition(row, viewport) {
  const clauses = [];
  for (const [axis, range, domain] of [['width', row.range, viewport], ['height', row.heightRange, viewport.height]]) {
    if (range.minExact !== String(domain.min) || !range.minInclusive) clauses.push(`(${axis}${range.minInclusive ? '>=' : '>'}${bound(range.minExact)})`);
    if (range.maxExact !== String(domain.max) || !range.maxInclusive) clauses.push(`(${axis}${range.maxInclusive ? '<=' : '<'}${bound(range.maxExact)})`);
  }
  return clauses.join(' and ');
}

// For a single responsive breakpoint, emit shared geometry once and just the changed
// properties in the override. A part missing on one side keeps its zero-height default.
function complementary(a, b) {
  const match = /^\((width|height)([<>]=?)([^)]+)\)$/.exec(a);
  if (!match) return false;
  const opposite = {'>=': '<', '<': '>=', '>': '<=', '<=': '>'};
  return b === `(${match[1]}${opposite[match[2]]}${match[3]})`;
}

// Only the outlet's contents and aria-busy change in the light DOM. Selectors which can
// observe them must keep matching the same persistent shell elements, including the outlet.
function changedShellSelector(html, path, css) {
  const sensitive = /:(?:has\(|empty\b)|\[\s*aria-busy\b/i;
  if (!sensitive.test(css)) return null;
  const sheet = postcss.parse(css);
  const sources = new Set();
  sheet.walkAtRules(/^scope$/i, rule => { if (sensitive.test(rule.params)) sources.add('@scope ' + rule.params); });
  sheet.walkRules(rule => { for (const source of rule.selectors) if (sensitive.test(source)) sources.add(source); });
  if (!sources.size) return null;
  const {root} = normalizeTree(htmlBoxTree(html).tree, 'page');
  const shell = [];
  let outlet, svg = false;
  function visit(box, parent) {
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
    if (source.startsWith('@scope ') || (svg && /:has\(/i.test(source))) return source;
    let sel;
    try { sel = compileSelector(source); } catch { return source; }
    const state = new Set([sel.state, sel.pseudoElement && '::' + sel.pseudoElement].filter(Boolean));
    const match = box => matches(sel, box, state);
    checks.push({source, match, before: shell.map(match)});
  }
  outlet.attributes = {...outlet.attributes, 'aria-busy': 'true'};
  outlet.children = [{tag: 'div', classes: [], attributes: {inert: '', 'aria-hidden': 'true'}, path: path + '/0', [PARENT]: outlet}];
  outlet.inline = [];
  outlet.text = false;
  outlet.whitespace = false;
  return checks.find(({match, before}) => shell.some((box, i) => match(box) !== before[i]))?.source ?? null;
}

export function generateSkeleton(source, {css, viewport, boxes, images, trustImageAttributes}) {
  if (!viewport?.height) throw new TypeError('A skeleton needs a viewport width and height range');
  const {tree} = htmlBoxTree(source);
  const document = tree.tag === 'html';
  const html = document ? source : `<!doctype html><html><body>${source}</body></html>`;
  const report = analyzeHTML(html, {css, viewport, boxes, images, trustImageAttributes, name: 'page',
    scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]});
  if (report.status !== 'verified') return unknown(...new Set(report.diagnostics.map(d => d.code)));
  const nodes = [];
  function visit(box, path) {
    nodes.push({box, path});
    for (const [i, child] of (box.children ?? []).entries()) visit(child, `${path}/${i}`);
    for (const [i, child] of (box.inline ?? []).entries()) visit(child, `${path}/inline-${i}`);
  }
  visit(tree, document ? 'page' : 'page/0/0');
  const outlets = document ? nodes.filter(({box}) => Object.hasOwn(box.attributes ?? {}, 'data-skeleton-outlet')) : [nodes[0]];
  if (outlets.length !== 1) return unknown('Mark exactly one outlet with data-skeleton-outlet in the document');
  const {box: outlet, path: name} = outlets[0];
  const changed = changedShellSelector(html, name, css);
  if (changed) return unknown('The loading shell may change selector matches: ' + changed);
  const marked = nodes.filter(({box, path}) => path.startsWith(name + '/') && Object.hasOwn(box.attributes ?? {}, 'data-skeleton')).map(n => n.path);
  const paths = marked.length ? marked : (outlet.children ?? []).map((_, i) => `${name}/${i}`);
  const selected = new Set([name, ...paths]);
  const rows = report.sizes.filter(r => selected.has(r.path));
  const roots = rows.filter(r => r.path === name);
  if (roots.some(r => r.childMarginCollapsedThrough)) return unknown('Child margins collapse through the outlet and change the position of the surrounding shell');
  const origin = roots[0]?.rect?.blockStart;
  if (!origin || roots.some(r => r.display !== 'block' || r.position !== 'static' || !r.rect ||
      !same(r.rect.inlineStart, zero) || !same(r.rect.blockStart, origin) || !same(r.rect.inlineSize, full) ||
      !same(r.rect.inlineSize, r.contentInlineSize) || !same(r.rect.blockSize, r.contentBlockSize))) {
    return unknown('The outlet must be a full-width static block without padding or borders and have a consistent block origin');
  }
  const parts = new Map();
  const variants = new Map();
  for (const row of rows) {
    if (!row.rect || !row.heightRange || row.region?.constraints.some(c => c.coefficient !== '0' && (c.heightCoefficient ?? '0') !== '0')) {
      return unknown('The selected geometry needs a non-rectangular or unresolved viewport region');
    }
    const {inlineStart, blockStart, inlineSize, blockSize} = row.rect;
    let selector = 'div', geometry = {height: length(blockSize)};
    if (row.path !== name) {
      if (!mayStartAboveFold(row) || same(inlineSize, zero) || same(blockSize, zero)) continue;
      if (!parts.has(row.path)) parts.set(row.path, parts.size + 1);
      selector = `i:nth-child(${parts.get(row.path)})`;
      geometry = {left: length(inlineStart), top: relativeTop(blockStart, origin), width: same(inlineSize, full) ? '100%' : length(inlineSize), ...geometry};
    }
    if (!variants.has(selector)) variants.set(selector, new Map());
    const states = variants.get(selector);
    const query = condition(row, viewport);
    if (states.has(query) && JSON.stringify(states.get(query)) !== JSON.stringify(geometry)) return unknown('A viewport region has multiple geometries');
    states.set(query, geometry);
  }
  const groups = new Map();
  function emit(query, selector, geometry, inherited) {
    const decls = Object.entries(geometry).filter(([p, v]) => inherited[p] !== v).map(([p, v]) => `${p}:${v}`);
    if (!decls.length) return;
    if (!groups.has(query)) groups.set(query, []);
    groups.get(query).push(`${selector}{${decls.join(';')}}`);
  }
  const defaults = {left: '0', top: '0', width: '100%', height: '0'};
  for (const [selector, states] of variants) {
    const entries = [...states];
    if (entries.length === 2 && complementary(entries[0][0], entries[1][0])) {
      const [[, base], [when, other]] = entries;
      emit('', selector, base, defaults);
      emit(when, selector, other, base);
    } else for (const [when, geometry] of entries) emit(when, selector, geometry, defaults);
  }
  const rules = (groups.get('') ?? []).join('') + [...groups].filter(([when]) => when)
    .map(([when, rules]) => `@media ${when}{${rules.join('')}}`).join('');
  const domain = `(${viewport.min}px <= width <= ${viewport.max}px) and (${viewport.height.min}px <= height <= ${viewport.height.max}px)`;
  const color = 'var(--veriss-skeleton-color,#e4e7eb)';
  const paint = parts.size ? `i{position:absolute;left:0;top:0;width:100%;background:${color}}` : `div{background:${color}}`;
  return {status: 'ready', parts: parts.size, css: ':host{all:initial!important;display:block!important;container-type:inline-size!important}' +
    `div{position:relative;overflow:clip}${paint}@media ${domain}{${rules}}`};
}
