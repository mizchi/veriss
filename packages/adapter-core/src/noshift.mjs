// Component-declared noshift: an element of the component marked data-veriss="noshift: name" keeps its box (position
// and size, at every viewport width and height checked) between the component's states. noshift-on: open loading
// limits the comparison to states that differ only in those conditions (prop names, or the list of a .map / v-for /
// {#each}); without it every two states are compared. A state without the element is not compared (a conditional
// element's absence is not a shift). The contract is part of the component's definition: on a child component's tag
// it is E_SCOPE_CONTRACT (that component's own elements are its to declare).
import { parse } from 'parse5';
import { readVerissAttribute } from 'veriss';

const attr = (node, name) => node.attrs?.find(a => a.name === name)?.value;
// The analysis' box paths: the page root is `name`, then the index among element children (head is not a box).
function marked(html, name) {
  const out = new Map();
  const walk = (node, path) => {
    const kids = (node.childNodes ?? []).filter(n => n.tagName && !(node.tagName === 'html' && n.tagName === 'head'));
    kids.forEach((child, i) => {
      const p = `${path}/${i}`, text = attr(child, 'data-veriss');
      const { noshift: key, noshiftOn = [] } = text === undefined ? {} : readVerissAttribute(text).values;
      if (key !== undefined) out.set(key, { path: p, owner: attr(child, 'data-veriss-owner') ?? '', on: noshiftOn, label: `[noshift: ${key}]` });
      walk(child.tagName === 'template' ? child.content : child, p);
    });
  };
  const doc = parse(html), root = doc.childNodes.find(n => n.tagName === 'html');
  if (root) walk(root, name);
  return out;
}
const num = text => { const [n, d = '1'] = String(text ?? '0').split('/'); return Number(n) / Number(d); };
const at = (affine, width, height) => num(affine.coefficient) * width + num(affine.heightCoefficient ?? '0') * height + num(affine.constant);
const same = (a, b) => ['coefficient', 'heightCoefficient', 'constant'].every(k => Math.abs(num(a[k] ?? '0') - num(b[k] ?? '0')) < 1e-9);
const overlap = (a, b) => a && b ? (Math.max(a.min, b.min) < Math.min(a.max, b.max) || (Math.max(a.min, b.min) === Math.min(a.max, b.max) && a.maxInclusive !== false && b.maxInclusive !== false && a.minInclusive !== false && b.minInclusive !== false)) : true;
const mid = (a, b) => (Math.max(a.min, b.min) + Math.min(a.max, b.max)) / 2;
// The rows cover every width checked (no gap where the box is not known).
const covers = (rows, viewport) => {
  if (!viewport) return true;
  const spans = rows.map(r => r.range).sort((a, b) => a.min - b.min);
  let reach = viewport.min;
  for (const s of spans) { if (s.min > reach) return false; reach = Math.max(reach, s.max); }
  return reach >= viewport.max;
};
const conditionName = key => key.replace(/^#\w+\s+/, '');
const differsOnlyIn = (a, b, names) => Object.keys({ ...a, ...b }).every(k => a[k] === b[k] || names.includes(k) || names.includes(conditionName(k)));
const describe = choices => Object.keys(choices).length ? `{${Object.entries(choices).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(', ')}}` : 'the only state';
const sides = { inlineStart: 'left', blockStart: 'top', inlineSize: 'width', blockSize: 'height' };
// Judgments read from colors, names and references, never from the boxes: their Unknown leaves the geometry known.
const notGeometry = /^U_A11Y_(?:CONTRAST|FOCUS_CONTRAST|PLACEHOLDER_CONTRAST|NAME|LABEL|LABEL_FOR|LABEL_IN_NAME|ROLE|ARIA_VALUE|REFERENCE|IMAGE_ALT|INPUT_IMAGE_ALT|SVG_NAME|FRAME_TITLE|VIDEO_CAPTION|TABLE_HEADERS_REF|EMPTY_HEADING)$/;
const geometryUnknown = report => {
  const unknown = (report.diagnostics ?? []).filter(d => d.severity === 'unknown');
  return unknown.length ? unknown.some(d => !notGeometry.test(d.code)) : report.status === 'unknown';
};

/** Findings and Unknowns of the noshift contracts over analysed states ({choices, html, report}). */
// owners: for each choice of a composed child component (ADR 0022), the child instance it belongs to ('Card', 'Card.Tag');
// the top component's own choices are not listed. A contract is its component's promise about its own states (the
// element's data-veriss-owner, none for the top component's): two states are compared only where every other
// component's choices agree, a choice of a child absent from one of them agreeing with any. A merged state stands for
// the choices in alike too: a pair is compared when any of their choices meet the conditions.
export function noShift(results, { wrap, name, viewport, owners = {} }) {
  const ownerOf = k => owners[k] ?? '';
  const pair = (A, B, owner, on) => {
    for (const a of [A.choices, ...(A.alike ?? [])]) for (const b of [B.choices, ...(B.alike ?? [])]) {
      if (on.length && !differsOnlyIn(a, b, on)) continue;
      if (Object.keys({ ...a, ...b }).every(k => ownerOf(k) === owner || a[k] === b[k] || (k in owners && (a[k] === undefined || b[k] === undefined)))) return [a, b];
    }
    return null;
  };
  const findings = [], unknowns = [];
  // The paths are counted in the markup as analysed (r.analyzed: text runs wrapped in spans), as the report's are.
  const states = results.map(r => ({ ...r, marks: marked(r.analyzed ?? wrap(r.html), name) }));
  const keys = new Set(states.flatMap(s => [...s.marks.keys()]));
  for (const key of keys) {
    const holding = states.filter(s => s.marks.has(key));
    let broken = null, unknown = null;
    for (let i = 0; i < holding.length && !broken; i++) for (let j = i + 1; j < holding.length && !broken; j++) {
      const A = holding[i], B = holding[j], on = [...new Set([...A.marks.get(key).on, ...B.marks.get(key).on])];
      const met = pair(A, B, A.marks.get(key).owner, on);
      if (!met) continue;
      const rows = s => (s.report.sizes ?? []).filter(r => r.path === s.marks.get(key).path && r.rect);
      const ra = rows(A), rb = rows(B);
      if (!ra.length || !rb.length || !covers(ra, viewport) || !covers(rb, viewport) || [A, B].some(s => geometryUnknown(s.report))) { unknown ??= { A, B }; continue; }
      for (const x of ra) for (const y of rb) {
        if (broken || !overlap(x.range, y.range) || !overlap(x.heightRange, y.heightRange)) continue;
        const moved = Object.keys(sides).find(k => !same(x.rect[k], y.rect[k]));
        if (!moved) continue;
        const width = mid(x.range, y.range), height = x.heightRange && y.heightRange ? mid(x.heightRange, y.heightRange) : (viewport?.height?.min ?? 0);
        broken = { A, B, met, moved, width, height, a: at(x.rect[moved], width, height), b: at(y.rect[moved], width, height) };
      }
    }
    const label = holding[0].marks.get(key).label;
    if (broken) {
      const r = v => Math.round(v * 100) / 100;
      findings.push({ code: 'E_LAYOUT_NOSHIFT', severity: 'error', box: label, path: broken.A.marks.get(key).path, rule: 'noshift', states: broken.met, html: broken.A.html,
        message: `${label} moves between ${describe(broken.met[0])} and ${describe(broken.met[1])}: at ${r(broken.width)}px wide its ${sides[broken.moved]} is ${r(broken.a)}px, then ${r(broken.b)}px (a layout shift its noshift contract rules out)` });
    } else if (unknown) unknowns.push({ code: 'U_LAYOUT_NOSHIFT', message: `${label}: its box is not known in ${describe(unknown.A.choices)} or ${describe(unknown.B.choices)}, so its noshift contract is not checked` });
  }
  // A contract on another component's tag: the boundary comment carries it.
  const foreign = new Set(results.flatMap(r => [...r.html.matchAll(/<!--isle-boundary:component (\S+) contract=noshift(?: [^>]*?)?-->/g)].map(m => m[1])));
  for (const tag of foreign) findings.push({ code: 'E_SCOPE_CONTRACT', severity: 'error', box: `<${tag}>`, rule: 'component-scope', states: results.map(r => r.choices),
    message: `noshift on <${tag}> declares a contract on another component's element: declare it inside ${tag} (its own states), or wrap <${tag}> in an element of this component and mark that` });
  return { findings, unknowns };
}
