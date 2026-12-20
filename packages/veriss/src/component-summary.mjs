// ADR-0031 stage 1: a component's summary, inferred from its analysis on its own. host is judged over the inline width a
// parent allocates to the root (h); the analysis is over the viewport's width (v), and h = v + c where the width the root
// is placed in is v + c in every state. Ends are exact rationals, as the analysis gives them.
import {q, add, sub, mul, div, cmp, exact, contains, cells, midpoint, serializeRange, intersect, integerIn} from './layout/linear.mjs';
import {reportStatus} from './layout/engine.mjs';

/** Whether CSS reads the viewport (@media, viewport units, position: fixed): then a host's width is not the viewport's. */
export const viewportDependent = css => /@media\b|(?:^|[^\w-])\d*\.?\d+[sld]?v(?:w|h|i|b|min|max)\b|position\s*:\s*fixed/i.test(css);

// The analysis writes a rational as n or n/d (minExact, coefficient); a decimal (a host inset) is read by q().
const rational = text => { const [n, d] = String(text).split('/'); return d === undefined ? q(n) : div(q(n), q(d)); };
const zero = {n: 0n, d: 1n}, one = {n: 1n, d: 1n};
const range = r => ({min: rational(r.minExact), max: rational(r.maxExact), minInclusive: r.minInclusive, maxInclusive: r.maxInclusive});
const shift = (r, c) => ({...r, min: add(r.min, c), max: add(r.max, c)});
const affine = x => ({a: rational(x.coefficient), b: rational(x.constant), h: rational(x.heightCoefficient ?? '0')});
const same = (x, y) => cmp(x.a, y.a) === 0 && cmp(x.b, y.b) === 0 && cmp(x.h, y.h) === 0;
const pageBox = label => /^(?:html|body)(?:@|$)/.test(String(label));

function normalize(analysis) {
  if (Array.isArray(analysis)) return {states: analysis.map(report => ({report})), unknowns: [], assumptions: [], host: null};
  return {states: analysis.states ?? [], unknowns: analysis.unknowns ?? [], assumptions: analysis.coverage?.assumptions ?? [], host: analysis.host ?? null};
}

// The component root: the box the page places (an authored host's, or the one box at the top below html and body).
function rootOf(report) {
  if (report.hosts?.length === 1) return report.hosts[0].path;
  const rows = (report.sizes ?? []).filter(s => !pageBox(s.box));
  if (!rows.length) return null;
  const depth = p => p.split('/').length, least = Math.min(...rows.map(s => depth(s.path)));
  const paths = [...new Set(rows.filter(s => depth(s.path) === least).map(s => s.path))];
  return paths.length === 1 ? paths[0] : undefined;
}

// A check's slack (available - required) at host width h: < 0 fails. Where it depends on the viewport's height, it is
// decided only when it has the same sign at every vertex of its region (the region is convex and the slack linear).
function judgeCheck(check, h, c) {
  const slack = (() => { const x = affine(check.available), y = affine(check.required); return {a: sub(x.a, y.a), b: sub(x.b, y.b), h: sub(x.h, y.h)}; })();
  const v = sub(h, c);
  if (cmp(slack.h, zero) === 0) return cmp(add(mul(slack.a, v), slack.b), zero) < 0 ? 'fail' : 'hold';
  const vertices = check.region?.vertices;
  if (!vertices?.length) return 'unknown';
  const values = vertices.map(p => cmp(add(add(mul(slack.a, rational(p.width)), slack.b), mul(slack.h, rational(p.height))), zero));
  return values.every(s => s >= 0) ? 'hold' : values.every(s => s < 0) ? 'fail' : 'unknown';
}
function slackRoot(check) {
  const x = affine(check.available), y = affine(check.required), a = sub(x.a, y.a);
  return cmp(sub(x.h, y.h), zero) === 0 && cmp(a, zero) !== 0 ? div(sub(zero, sub(x.b, y.b)), a) : null;
}

const reasonOf = (row, choices) => ({code: row.code, box: row.box ?? row.path ?? 'component', ...(row.path ? {path: row.path} : {}), ...(Number.isInteger(row.line) ? {line: row.line} : {}), ...(choices && Object.keys(choices).length ? {choices} : {})});
const reasonKey = r => JSON.stringify([r.code, r.box, r.path ?? null, r.choices ?? null]);

// The inherited values of one context, recorded in every report (inheritedContext); null where any is missing, varied
// across the viewport's widths, or differs from the others.
const agreed = contexts => {
  if (!contexts.length || contexts.some(x => !x?.values)) return null;
  const first = JSON.stringify(canonicalValues(contexts[0].values));
  return contexts.every(x => JSON.stringify(canonicalValues(x.values)) === first) ? canonicalValues(contexts[0].values) : null;
};
const canonicalValues = values => Object.fromEntries(Object.keys(values).sort().map(k => [k, values[k]]));
// The inherited values that differ between what a summary assumed and what a place gives ([] where they agree).
const inheritedDifferences = (assumed, given) => {
  if (!assumed) return ['the summary does not know the inherited values it was made under'];
  if (!given?.values) return [given?.varied ? 'the inherited values here differ across the viewport\'s widths' : 'the inherited values here are not known'];
  return [...new Set([...Object.keys(assumed), ...Object.keys(given.values)])].sort().filter(k => assumed[k] !== given.values[k])
    .map(k => `${k}: ${given.values[k] ?? '(not set)'} here, ${assumed[k] ?? '(not set)'} in the summary`);
};

export function inferSummary(analysis, {component = 'Component', file = '', source, options, css, dependencies = []} = {}) {
  const input = normalize(analysis);
  const reports = input.states.map(s => s.report).filter(Boolean);
  const assumptions = [...new Set([...input.assumptions, ...reports.flatMap(r => r.assumptions ?? [])])];
  const viewport = reports[0]?.scope?.viewport ?? {minExact: String(input.host?.min ?? 0), maxExact: String(input.host?.max ?? 0), minInclusive: true, maxInclusive: true};
  // Whole-component Unknowns. broken: the viewport's widths do not map to host widths, so nothing found over them holds
  // for a host (every width Unknown, violations too); whole: an Unknown with no range (a violation still holds there).
  const broken = [], whole = [];
  // The host's width h is the width the root is placed in: its parent's content box (body), or the viewport less the
  // host inset where the root is the analysed tree's own. It must be v + c, the same c in every row of every state.
  let c = null;
  const display = new Set(), roots = new Map();
  const hostOf = (report, root) => {
    const parent = root.split('/').slice(0, -1).join('/'), rows = (report.sizes ?? []).filter(s => s.path === parent);
    return rows.length ? rows.map(s => affine(s.contentInlineSize)) : [{a: one, b: sub(zero, rational(String(report.scope?.hostInset ?? 0))), h: zero}];
  };
  for (const [i, {report}] of input.states.entries()) {
    if (!report) continue;
    const root = rootOf(report);
    if (root === undefined) { broken.push({code: 'U_SUMMARY_ROOT', box: 'component'}); continue; }
    if (root === null) continue; // a state that renders no element: nothing to place
    roots.set(i, root);
    for (const x of hostOf(report, root)) {
      if (cmp(x.a, one) !== 0 || cmp(x.h, zero) !== 0 || (c && cmp(c, x.b) !== 0)) { broken.push({code: 'U_SUMMARY_HOST', box: 'component'}); break; }
      c = x.b;
    }
    for (const row of report.sizes.filter(s => s.path === root)) if (row.display) display.add(row.display);
  }
  // No root in any state: an analysis that stopped before sizing it says why; otherwise nothing was placed.
  if (!roots.size && !broken.length) broken.push(input.states.flatMap(st => st.report?.diagnostics ?? []).find(d => d.severity === 'unknown') ?? {code: 'U_SUMMARY_ROOT', box: 'component'});
  c ??= zero;
  if (!(input.host && input.host.min !== undefined)) {
    // Without a host range the analysis is over the viewport: the viewport stands for the host only if the CSS ignores it.
    if (typeof css !== 'string' || viewportDependent(css)) broken.push({code: 'U_SUMMARY_VIEWPORT', box: 'component'});
    else assumptions.push('the host width stands for the viewport width: the CSS reads no viewport (no @media, viewport units or position: fixed)');
  }
  for (const u of input.unknowns) whole.push({code: u.code ?? 'U_ADAPTER', box: u.box ?? 'component'});
  if (cmp(c, zero) !== 0) assumptions.push(`the root is allocated the viewport width ${cmp(c, zero) < 0 ? '-' : '+'} ${exact(cmp(c, zero) < 0 ? sub(zero, c) : c)}px in the analysis`);

  // analyzed: the analysed viewport moved to host widths (a negative width is not one).
  let analyzed = shift(range(viewport), c);
  if (cmp(analyzed.min, zero) < 0) analyzed = {...analyzed, min: zero, minInclusive: true};
  if (cmp(analyzed.min, analyzed.max) > 0) analyzed = {...analyzed, max: analyzed.min};

  // Per state: the enforced checks of the root's subtree and the error and Unknown diagnostics, in host widths.
  const judged = input.states.map((state, i) => {
    const report = state.report, root = roots.get(i), choices = state.choices;
    if (!report) return {choices, checks: [], errors: [], unknowns: [{row: {code: 'U_SUMMARY_STATE', box: 'component'}}], status: 'unknown'};
    const suppressed = new Set((report.suppressed ?? []).map(d => `${d.code}\u0000${d.path ?? d.box}`));
    const inRoot = path => root && (path === root || String(path).startsWith(`${root}/`));
    const checks = (report.checks ?? []).filter(k => k.enforced && inRoot(k.path) && !suppressed.has(`${k.code}\u0000${k.path}`))
      .map(k => ({row: k, range: shift(range(k.range), c)}));
    const diagnostics = (report.diagnostics ?? []).map(d => ({row: d, range: d.range ? shift(range(d.range), c) : null}));
    return {choices, checks, errors: diagnostics.filter(d => d.row.severity === 'error'), unknowns: diagnostics.filter(d => d.row.severity === 'unknown'), status: report.status};
  });

  const bounds = [];
  for (const s of judged) {
    for (const k of s.checks) { bounds.push(k.range.min, k.range.max); const r = slackRoot(k.row); if (r) bounds.push(add(r, c)); }
    for (const d of [...s.errors, ...s.unknowns]) if (d.range) bounds.push(d.range.min, d.range.max);
  }
  // A verdict per cell between the ends: violated in some state, else Unknown in some state, else verified.
  const verdictAt = h => {
    if (broken.length) return {status: 'unknown', reason: reasonOf(broken[0])};
    let unknown = null;
    for (const s of judged) {
      let failed = null, unsure = null;
      for (const k of s.checks) {
        if (!contains(k.range, h)) continue;
        const v = judgeCheck(k.row, h, c);
        if (v === 'fail') { failed = k.row; break; }
        if (v === 'unknown') unsure ??= k.row;
      }
      failed ??= s.errors.find(d => d.range ? contains(d.range, h) : /^E_LAYOUT_/.test(d.row.code))?.row;
      if (failed) return {status: 'violated', reason: reasonOf(failed, s.choices)};
      unsure ??= s.unknowns.find(d => !d.range || contains(d.range, h))?.row;
      // A state the analysis calls violated or Unknown that no row above explains: Unknown, never verified.
      if (!unsure && s.status && s.status !== 'verified' && !s.errors.length && !s.unknowns.length) unsure = {code: 'U_SUMMARY_STATE', box: 'component'};
      if (unsure) unknown ??= reasonOf(unsure, s.choices);
    }
    if (whole.length) return {status: 'unknown', reason: unknown ?? reasonOf(whole[0])};
    return unknown ? {status: 'unknown', reason: unknown} : {status: 'verified'};
  };
  const pieces = [];
  for (const cell of cells(analyzed, bounds)) {
    const at = cmp(cell.min, cell.max) === 0 ? cell.min : midpoint(cell), verdict = verdictAt(at), last = pieces.at(-1);
    if (last && last.status === verdict.status && (verdict.status === 'verified' || reasonKey(last.reason) === reasonKey(verdict.reason))) Object.assign(last.range, {max: cell.max, maxInclusive: cell.maxInclusive});
    else pieces.push({...verdict, range: {...cell}});
  }
  const host = {analyzed: serializeRange(analyzed), verified: [], violated: [], unknown: []};
  for (const p of pieces) host[p.status].push(p.status === 'verified' ? serializeRange(p.range) : {...serializeRange(p.range), reason: p.reason});

  // fills: the root's border box is the host's width wherever it is not violated.
  const outside = r => pieces.every(p => p.status === 'violated' || !overlaps(p.range, r)), hostWidth = {a: one, b: c, h: zero};
  const fills = roots.size > 0 && !broken.length && [...roots].every(([i, root]) => input.states[i].report.sizes.filter(s => s.path === root)
    .every(s => same(affine(s.inlineSize), hostWidth) || outside(shift(range(s.range), c))));
  // inherits: the inherited values the root takes from where it was analysed (the body), in every state; null where
  // they are not known or differ (then no parent's values are taken to match).
  const root = {display: display.size === 1 ? [...display][0] : display.size ? [...display].sort().join(' | ') : 'none', fills: fills && display.size <= 1,
    inherits: agreed(input.states.map(st => (st.report?.inheritedContext ?? []).find(x => x.tag === 'body')))};
  // slots: where the component renders its children (slotPlaceholder), its width as a function of the host's width on
  // each range, from every state. sizedByContent where the children's own size changes it (U_LAYOUT_SLOT_SIZE).
  const slots = new Map();
  for (const {report} of input.states) {
    if (!report) continue;
    for (const e of (report.elements ?? []).filter(e => e.classes?.some(cl => /^__slot\d+$/.test(cl)) && !e.variant)) {
      if (!slots.has(e.path)) slots.set(e.path, {name: 'children', path: e.path, inline: new Map(), sizedByContent: false, contexts: []});
      const slot = slots.get(e.path);
      slot.contexts.push((report.inheritedContext ?? []).find(x => x.path === e.path));
      // (No width of the host is read where the analysis stopped short of the sizes: the slot's width is not known.)
      if (broken.length) { slot.sizedByContent = true; continue; }
      if ((report.diagnostics ?? []).some(d => d.code === 'U_LAYOUT_SLOT_SIZE' && d.path === e.path || d.code === 'U_LAYOUT_SLOT_SIZE' && d.needs?.some(n => n.path === e.path))) slot.sizedByContent = true;
      for (const row of (report.sizes ?? []).filter(row => row.path === e.path)) {
        const x = affine(row.allocatedInlineSize);
        if (cmp(x.h, zero) !== 0) { slot.sizedByContent = true; continue; }
        const piece = {...serializeRange(shift(range(row.range), c)), size: {coefficient: exact(x.a), constant: exact(sub(x.b, mul(x.a, c)))}};
        slot.inline.set(JSON.stringify(piece), piece);
      }
    }
  }
  const body = {host, root, slots: [...slots.values()].map(({contexts, ...slot}) => ({...slot, inline: [...slot.inline.values()], inherits: agreed(contexts)})), assumptions, dependencies: [...dependencies]};
  const fingerprint = sha256(canonical({version: 1, component, file, source: source ?? null, options: options ?? null, css: css ?? null, ...body}));
  return {version: 1, kind: 'summary', component, file, fingerprint, ...body};
}

const overlaps = (x, y) => {
  const lo = cmp(x.min, y.min) > 0 || (cmp(x.min, y.min) === 0 && !y.minInclusive) ? x : y;
  const hi = cmp(x.max, y.max) < 0 || (cmp(x.max, y.max) === 0 && !y.maxInclusive) ? x : y;
  const order = cmp(lo.min, hi.max);
  return order < 0 || (order === 0 && lo.minInclusive && hi.maxInclusive && contains(x, lo.min) && contains(y, lo.min));
};

// ADR-0031 stage 2: a parent checked against a child's summary.
//
// The child's tag is put in the parent's markup as a placeholder: a block box with text that has no size contract and
// an overflow: visible policy. Where the parent's layout asks for its content's size (an auto track, a flex item sized
// by its content, shrink-to-fit) or its height, the analysis is Unknown, as for any text with no size; where the parent
// gives it a width, nothing inside it is checked (the summary is). (Not an empty box: an empty box has a content size
// of 0, and the parent would be checked as if the child were that small.)
const childClass = index => `__child${index}`;
/** The markup and box contract that stand for a child with a summary at its tag in the parent. */
export function childPlaceholder(name, index, line) {
  const cls = childClass(index);
  return {
    html: `<veriss-child class="${cls}"${Number.isInteger(line) ? ` data-veriss-src-line="${line}"` : ''}>${String(name).replace(/[^\w.$-]/g, '')}</veriss-child>`,
    boxes: {[`.${cls}`]: {overflow: 'visible'}},
    find: report => ({path: (report.elements ?? []).find(e => e.classes?.includes(cls) && !e.variant)?.path ?? null, ...(Number.isInteger(line) ? {line} : {})}),
  };
}

const unbounded = {min: null, max: null, minInclusive: false, maxInclusive: false};
// {v in within : a(v) in set}: an interval, as a(v) is affine; set may be unbounded on a side (min or max null).
function preimage(a, set, within) {
  if (cmp(a.a, zero) === 0) {
    const v = a.b, inside = (set.min === null || cmp(v, set.min) > 0 || (cmp(v, set.min) === 0 && set.minInclusive)) && (set.max === null || cmp(v, set.max) < 0 || (cmp(v, set.max) === 0 && set.maxInclusive));
    return inside ? within : null;
  }
  const at = x => x === null ? null : div(sub(x, a.b), a.a), up = cmp(a.a, zero) > 0;
  const lo = up ? {x: at(set.min), inclusive: set.minInclusive} : {x: at(set.max), inclusive: set.maxInclusive};
  const hi = up ? {x: at(set.max), inclusive: set.maxInclusive} : {x: at(set.min), inclusive: set.minInclusive};
  return intersect(within, {min: lo.x ?? within.min, minInclusive: lo.x === null ? within.minInclusive : lo.inclusive, max: hi.x ?? within.max, maxInclusive: hi.x === null ? within.maxInclusive : hi.inclusive});
}
// Adjacent or overlapping intervals of one finding as one.
function merged(list) {
  const out = [];
  for (const r of [...list].sort((x, y) => cmp(x.min, y.min) || (y.minInclusive - x.minInclusive))) {
    const last = out.at(-1);
    const meets = last && (cmp(r.min, last.max) < 0 || (cmp(r.min, last.max) === 0 && (r.minInclusive || last.maxInclusive)));
    if (!meets) { out.push({...r}); continue; }
    const order = cmp(r.max, last.max);
    if (order > 0 || (order === 0 && r.maxInclusive)) Object.assign(last, {max: r.max, maxInclusive: r.maxInclusive});
  }
  return out;
}
const witnessOf = r => integerIn(r) ?? (cmp(r.min, r.max) === 0 ? r.min : midpoint(r));
const decimalText = x => String(Number(x.n) / Number(x.d));

// Where a width w(v) (affine on each row's viewport range) lands in a summary's host ranges: the violated and Unknown
// ranges, and the widths outside what the summary analysed. Returns, per range of the summary, the viewport ranges
// that reach it and the width on each.
function judge(rows, summary) {
  const analyzed = range(summary.host.analyzed);
  const pieces = [
    ...summary.host.violated.map(r => ({severity: 'error', set: range(r), reason: r.reason, host: r})),
    ...summary.host.unknown.map(r => ({severity: 'unknown', set: range(r), reason: r.reason, host: r})),
    {severity: 'unknown', set: {...unbounded, max: analyzed.min, maxInclusive: !analyzed.minInclusive}, reason: null},
    {severity: 'unknown', set: {...unbounded, min: analyzed.max, minInclusive: !analyzed.maxInclusive}, reason: null},
  ];
  const found = new Map();
  for (const {r, a} of rows) for (const piece of pieces) {
    const hit = preimage(a, piece.set, r);
    if (!hit) continue;
    const key = JSON.stringify([piece.severity, piece.reason, piece.host?.minExact ?? null]);
    if (!found.has(key)) found.set(key, {...piece, parts: []});
    found.get(key).parts.push({r: hit, a});
  }
  return [...found.values()].flatMap(f => merged(f.parts.map(part => part.r)).map(r => {
    const w = witnessOf(r), a = f.parts.find(part => contains(part.r, w)).a, given = add(mul(a.a, w), a.b);
    const host = f.host ? {min: f.host.min, max: f.host.max, minInclusive: f.host.minInclusive, maxInclusive: f.host.maxInclusive, minExact: f.host.minExact, maxExact: f.host.maxExact}
      : serializeRange(f.set.min === null ? {...f.set, min: given} : {...f.set, max: given});
    return {severity: f.severity, reason: f.reason, host, range: serializeRange(r), witness: {viewport: Number(decimalText(w)), viewportExact: exact(w), allocated: Number(decimalText(given)), allocatedExact: exact(given)}, given};
  }));
}
const identity = s => ({component: s.component, file: s.file, fingerprint: s.fingerprint});
const where = (s, reason) => `${reason.code} on ${reason.box}${s.file ? ` in ${s.file}${reason.line ? `:${reason.line}` : ''}` : ''}`;
// The viewport ranges and allocations a(v) of a placed box, or the reason none can be read on a row.
const allocations = (report, path) => (report.sizes ?? []).filter(x => x.path === path).map(row => ({r: range(row.range), a: affine(row.allocatedInlineSize), fills: same(affine(row.allocatedInlineSize), affine(row.inlineSize))}));
const compose = (outer, inner) => ({a: mul(outer.a, inner.a), b: add(mul(outer.a, inner.b), outer.b), h: zero});

/**
 * The parent's report with each placed child checked against its summary: the width the parent gives the child's tag,
 * a(v), over every viewport range, in the child's host ranges. Findings inside a placeholder are dropped; an Unknown it
 * causes (the parent asks for its own size or its height) is U_LAYOUT_CHILD_SIZE. A child given children (content: the
 * summary of the markup the parent passes) has them checked at the width of its slot, slot(a(v)), in the parent.
 */
export function checkChildren(report, children) {
  const placed = children.filter(c => c.path);
  const within = path => placed.find(c => path && (path === c.path || String(path).startsWith(`${c.path}/`)));
  const childOf = d => within(d.path) ?? placed.find(c => d.needs?.some(n => n.path === c.path));
  const diagnostics = [];
  for (const d of report.diagnostics ?? []) {
    const c = childOf(d);
    if (!c) { diagnostics.push(d); continue; }
    if (d.severity !== 'unknown') continue;
    const height = /height/i.test(d.message);
    diagnostics.push({...d, code: 'U_LAYOUT_CHILD_SIZE', child: c.name, ...(height ? {axis: 'block'} : {}), ...(Number.isInteger(c.line) ? {line: c.line} : {}),
      message: `<${c.name}>: the parent's layout here depends on the child's ${height ? 'height' : 'own width (min- or max-content)'}, which its summary does not give (${d.message})`});
  }
  for (const c of placed) {
    const s = c.summary, base = {box: `<${c.name}>`, path: c.path, child: c.name, ...(Number.isInteger(c.line) ? {line: c.line} : {})};
    const rows = allocations(report, c.path), usable = [];
    // (A summary Unknown at every width it analysed is Unknown at whatever width the child gets: its own reason is the
    // one to report, even where its root's size or inherited values were never read.)
    const unknownEverywhere = !s.host.verified.length && !s.host.violated.length && s.host.unknown.length > 0;
    const inheritedHere = (report.inheritedContext ?? []).find(x => x.path === c.path), differs = unknownEverywhere ? [] : inheritedDifferences(s.root.inherits, inheritedHere);
    if (differs.length) { diagnostics.push({code: 'U_LAYOUT_CHILD_SIZE', severity: 'unknown', ...base, inherited: differs, message: `<${c.name}>: its root inherits other values here than its summary was made under (${differs.join('; ')}), so its summary does not hold here`}); continue; }
    const styled = movingRules(report, c.path);
    if (styled.length) { diagnostics.push({code: 'U_LAYOUT_CHILD_SIZE', severity: 'unknown', ...base, message: `<${c.name}>: a rule styles the box that stands for the child, which is not in the DOM (${styled.map(ruleText).join('; ')}): the child's root may not be styled so, and the width it gets is not known`}); continue; }
    const unusable = (code, why) => r => diagnostics.push({code, severity: 'unknown', ...base, range: serializeRange(r), message: `<${c.name}>: ${why}, so its summary is not checked here`});
    for (const row of rows) {
      if (unknownEverywhere) usable.push(row);
      else if (!s.root.fills || !row.fills) unusable('U_LAYOUT_CHILD_SIZE', s.root.fills ? 'the parent sizes the child\'s tag itself (a width, a margin)' : `its root does not fill the width it is given (display: ${s.root.display})`)(row.r);
      else if (cmp(row.a.h, zero) !== 0) unusable('U_LAYOUT_CHILD_HOST', 'the width the parent gives depends on the viewport height')(row.r);
      else usable.push(row);
    }
    for (const f of judge(usable, s)) {
      const what = f.severity === 'error' ? `overflows at that width (${where(s, f.reason)})` : f.reason ? `is Unknown at that width (${f.reason.code})` : `was not analysed at that width (its summary covers ${s.host.analyzed.minExact}px to ${s.host.analyzed.maxExact}px)`;
      diagnostics.push({code: f.severity === 'error' ? 'E_LAYOUT_CHILD_HOST' : 'U_LAYOUT_CHILD_HOST', severity: f.severity, ...base, range: f.range, witness: f.witness,
        via: [{...identity(s), ...(f.reason ?? {code: 'U_SUMMARY_ANALYZED', box: 'host'}), host: f.host}],
        message: `<${c.name}> is given ${f.witness.allocated}px at viewport ${f.witness.viewport}px, and it ${what}`});
    }
    if (!c.content) continue;
    // (A summary with no slot was made without the children rendered: where they go is not known.)
    if (!s.slots?.length) { for (const row of usable) unusable('U_LAYOUT_SLOT_SIZE', 'its summary has no slot for the children passed (it was made without them)')(row.r); continue; }
    // The children the parent passes, in each slot of the child: at slot(a(v)) wide.
    for (const slot of s.slots ?? []) {
      const passedUnder = inheritedDifferences(c.content.root?.inherits, slot.inherits ? {values: slot.inherits} : null);
      if (passedUnder.length) { for (const row of usable) unusable('U_LAYOUT_SLOT_SIZE', `the children passed were analysed under other inherited values than its ${slot.name} gives (${passedUnder.join('; ')})`)(row.r); continue; }
      if (slot.sizedByContent) { for (const row of usable) unusable('U_LAYOUT_SLOT_SIZE', `the width of its ${slot.name} depends on what is passed`)(row.r); continue; }
      const widths = usable.flatMap(row => slot.inline.flatMap(piece => {
        const hit = preimage(row.a, range(piece), row.r);
        return hit ? [{r: hit, a: compose(affine(piece.size), row.a)}] : [];
      }));
      const slotAt = {...identity(s), name: slot.name, path: slot.path};
      for (const f of judge(widths, c.content)) {
        const reason = f.reason ?? {code: 'U_LAYOUT_CHILD_HOST', box: `<${c.name}> ${slot.name}`};
        diagnostics.push({code: reason.code, severity: f.severity, box: reason.box, child: c.name, ...(Number.isInteger(reason.line) ? {line: reason.line} : Number.isInteger(c.line) ? {line: c.line} : {}),
          range: f.range, witness: f.witness, via: [{...reason, host: f.host, slot: slotAt}],
          message: `the ${slot.name} passed to <${c.name}> get ${f.witness.allocated}px at viewport ${f.witness.viewport}px, and ${f.severity === 'error' ? `overflow there (${where(c.content, reason)})` : f.reason ? `are Unknown there (${reason.code})` : 'were not analysed at that width'}`});
      }
    }
  }
  const dependencies = [...new Map(placed.map(c => [c.summary.fingerprint, identity(c.summary)])).values()];
  return withDiagnostics(report, diagnostics, row => !within(row.path), {dependencies});
}
/**
 * The reading of a state without block sizing (its inline axis), joined with the block-axis Unknowns (axis: 'block')
 * where the reading with heights stopped on a child's or the children's height: the widths are judged, the block axis
 * is not.
 */
export function withBlockAxisUnknown(inline, stopped) {
  return withDiagnostics(inline, [...inline.diagnostics, ...stopped], () => true, {blockAxis: {status: 'unknown', diagnostics: stopped.length}});
}
function withDiagnostics(report, diagnostics, keep, extra = {}) {
  const out = {...report, diagnostics, status: reportStatus(diagnostics), ...extra};
  out.ok = out.status === 'verified';
  if (report.layoutWarnings) out.layoutWarnings = report.layoutWarnings.filter(keep);
  if (report.accessibility) out.accessibility = {...report.accessibility, warnings: report.accessibility.warnings.filter(keep), exempted: report.accessibility.exempted.filter(keep)};
  if (report.integrity) out.integrity = {...report.integrity, warnings: report.integrity.warnings.filter(keep), exempted: report.integrity.exempted.filter(keep)};
  return out;
}

// ADR-0031 stage 3: where a component renders its children. The slot is a box like a child's placeholder (text with no
// size): a layout that sizes it by its content is Unknown (U_LAYOUT_SLOT_SIZE); one that gives it a width says what
// the children must fit (OBLIGATION). The children are laid out as the block's content, so a slot in a flex or grid
// container (where each child would be an item of its own) or one that does not fill its block is U_LAYOUT_SLOT_SIZE.
// An author rule that reaches a placeholder box (veriss-child, veriss-slot: not in the DOM) styles what the analysis put
// in, not the child's root or the children. A declaration is taken to leave the box where it is only when it paints
// (colours, backgrounds, shadows, decorations, the cursor, custom properties) or sets a margin, padding or border width
// to 0 or a border style to none, which the box has before any rule, or box-sizing, which changes nothing on a box with
// no width, padding or border. Any other (a display, a size, a non-zero margin, a font, a direction, content on a
// pseudo-element) may change the box: the box is Unknown.
const paints = /^(?:color|background(?:-(?:color|image|position(?:-[xy])?|size|repeat|attachment|origin|clip))?|box-shadow|text-shadow|text-decoration(?:-[a-z]+)*|outline-(?:color|style)|border-(?:top|right|bottom|left|block-start|block-end|inline-start|inline-end)-color|cursor|caret-color|accent-color|pointer-events|user-select|opacity|--.*)$/;
const zeroable = /^(?:margin|padding)(?:-(?:top|right|bottom|left|block-start|block-end|inline-start|inline-end))?$|^border-(?:top|right|bottom|left|block-start|block-end|inline-start|inline-end)-width$/;
export function movesPlaceholder({property, value}) {
  const v = String(value ?? '').trim().toLowerCase();
  if (paints.test(property) || property === 'box-sizing') return false;
  if (zeroable.test(property) && /^0(?:\.0+)?(?:px|em|rem|%)?$/.test(v)) return false;
  if (/^border-(?:top|right|bottom|left|block-start|block-end|inline-start|inline-end)-style$/.test(property) && v === 'none') return false;
  return true;
}
// The rules of a report that reach the placeholder at path with a declaration that may move it.
const movingRules = (report, path) => (report.placeholderRules ?? []).filter(r => r.path === path && r.declarations.some(movesPlaceholder));
const ruleText = r => `${r.selector}${r.file ? ` (${r.file}${r.line ? `:${r.line}` : ''})` : ''} sets ${r.declarations.filter(movesPlaceholder).map(d => `${d.property}: ${d.value}`).join(', ')}`;

const slotClass = index => `__slot${index}`;
/** The markup and box contract that stand for the children a component renders ({children}). */
export function slotPlaceholder(index, line) {
  const cls = slotClass(index);
  return {
    html: `<veriss-slot class="${cls}"${Number.isInteger(line) ? ` data-veriss-src-line="${line}"` : ''}>children</veriss-slot>`,
    boxes: {[`.${cls}`]: {overflow: 'visible'}},
    find: report => ({path: (report.elements ?? []).find(e => e.classes?.includes(cls) && !e.variant)?.path ?? null, ...(Number.isInteger(line) ? {line} : {})}),
  };
}
const blockContainers = new Set(['block', 'flow-root', 'list-item']);
/** The component's report with its slots read: U_LAYOUT_SLOT_SIZE where the children's width depends on them, else an OBLIGATION. */
export function checkSlots(report, slots) {
  const placed = slots.filter(x => x.path);
  const within = path => placed.find(x => path && (path === x.path || String(path).startsWith(`${x.path}/`)));
  const diagnostics = [], obligations = [];
  for (const d of report.diagnostics ?? []) {
    const x = within(d.path) ?? placed.find(y => d.needs?.some(n => n.path === y.path));
    if (!x) { diagnostics.push(d); continue; }
    if (d.severity !== 'unknown') continue;
    diagnostics.push({...d, code: 'U_LAYOUT_SLOT_SIZE', slot: 'children', ...(/height/i.test(d.message) ? {axis: 'block'} : {}), ...(Number.isInteger(x.line) ? {line: x.line} : {}), message: `{children}: the layout here depends on the size of the children passed (${d.message})`});
  }
  for (const x of placed) {
    const parent = x.path.split('/').slice(0, -1).join('/'), at = {box: '{children}', path: x.path, slot: 'children', ...(Number.isInteger(x.line) ? {line: x.line} : {})};
    const styled = movingRules(report, x.path);
    if (styled.length) { diagnostics.push({code: 'U_LAYOUT_SLOT_SIZE', severity: 'unknown', ...at, message: `{children}: a rule styles the box that stands for the children, which is not in the DOM (${styled.map(ruleText).join('; ')}), so where the children go is not known`}); continue; }
    const containers = (report.sizes ?? []).filter(row => row.path === parent);
    for (const row of (report.sizes ?? []).filter(row => row.path === x.path)) {
      const container = containers.find(c => overlaps(range(c.range), range(row.range)));
      const why = container && !blockContainers.has(container.display) ? `the children are laid out in a ${container.display} container, each as an item of its own`
        : !same(affine(row.allocatedInlineSize), affine(row.inlineSize)) ? 'the children\'s block does not fill the width it is given' : null;
      if (why) { diagnostics.push({code: 'U_LAYOUT_SLOT_SIZE', severity: 'unknown', ...at, range: row.range, message: `{children}: ${why}`}); continue; }
      const size = row.allocatedInlineSize;
      obligations.push({code: 'OBLIGATION', severity: 'info', ...at, range: row.range, size,
        message: `{children}: the children passed must fit ${size.coefficient === '0' ? `${size.constant}px` : `${size.coefficient === '1' ? '' : `${size.coefficient} × `}the viewport${size.constant === '0' ? '' : size.constant.startsWith('-') ? ` - ${size.constant.slice(1)}px` : ` + ${size.constant}px`}`} at viewport ${row.range.minExact}px to ${row.range.maxExact}px; they are checked where they are passed`});
    }
  }
  return withDiagnostics(report, diagnostics, row => !within(row.path), {obligations: [...(report.obligations ?? []), ...obligations]});
}

/**
 * A summary that is Unknown at every host width, for a component that could not be summarized: its module did not
 * compile, it is part of a cycle (U_SUMMARY_CYCLE), it was not found. A parent that places it is U_LAYOUT_CHILD_HOST with
 * this reason.
 */
export function unknownSummary({component = 'Component', file = '', reason, max = 0, options, dependencies = []} = {}) {
  const analyzed = {min: 0, max, minInclusive: true, maxInclusive: true, minExact: '0', maxExact: String(max)};
  const why = {code: reason?.code ?? 'U_SUMMARY_STATE', box: reason?.box ?? 'component', ...(reason?.message ? {message: reason.message} : {}), ...(Number.isInteger(reason?.line) ? {line: reason.line} : {})};
  const body = {host: {analyzed, verified: [], violated: [], unknown: [{...analyzed, reason: why}]}, root: {display: 'none', fills: false, inherits: null}, slots: [], assumptions: [], dependencies: [...dependencies]};
  const fingerprint = sha256(canonical({version: 1, component, file, options: options ?? null, ...body}));
  return {version: 1, kind: 'summary', component, file, fingerprint, ...body};
}

// JSON with sorted keys, so equal inputs hash equally whatever order their keys were written in.
const canonical = value => Array.isArray(value) ? `[${value.map(canonical).join(',')}]`
  : value && typeof value === 'object' ? `{${Object.keys(value).sort().filter(k => value[k] !== undefined).map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`
  : JSON.stringify(value) ?? 'null';

// SHA-256 (FIPS 180-4) over the UTF-8 bytes; the core runs in browsers too, so it does not import node:crypto.
function sha256(text) {
  const bytes = new TextEncoder().encode(text), length = bytes.length, words = new Uint32Array(((length + 9 + 63) >> 6) << 4);
  for (let i = 0; i < length; i++) words[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
  words[length >> 2] |= 0x80 << (24 - (length % 4) * 8);
  words[words.length - 1] = length * 8; words[words.length - 2] = Math.floor(length / 0x20000000);
  const k = [], h = [];
  const frac = x => ((x - Math.floor(x)) * 0x100000000) >>> 0;
  for (let n = 2, found = 0; found < 64; n++) if (![...Array(n).keys()].slice(2).some(d => n % d === 0)) { if (found < 8) h.push(frac(Math.sqrt(n))); k.push(frac(Math.cbrt(n))); found++; }
  const w = new Uint32Array(64), rotr = (x, r) => (x >>> r) | (x << (32 - r));
  for (let block = 0; block < words.length; block += 16) {
    for (let t = 0; t < 64; t++) w[t] = t < 16 ? words[block + t] : (rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10)) + w[t - 7] + (rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3)) + w[t - 16];
    let [a, b, cc, d, e, f, g, hh] = h;
    for (let t = 0; t < 64; t++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + k[t] + w[t]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & cc) ^ (b & cc))) >>> 0;
      [hh, g, f, e, d, cc, b, a] = [g, f, e, (d + t1) >>> 0, cc, b, a, (t1 + t2) >>> 0];
    }
    h.splice(0, 8, ...[a, b, cc, d, e, f, g, hh].map((x, i) => (x + h[i]) >>> 0));
  }
  return h.map(x => x.toString(16).padStart(8, '0')).join('');
}
