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
  const root = {display: display.size === 1 ? [...display][0] : display.size ? [...display].sort().join(' | ') : 'none', fills: fills && display.size <= 1};
  const body = {host, root, slots: [], assumptions, dependencies: [...dependencies]};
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
    html: `<div class="${cls}"${Number.isInteger(line) ? ` data-veriss-src-line="${line}"` : ''}>${String(name).replace(/[^\w.$-]/g, '')}</div>`,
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

/**
 * The parent's report with its children checked against their summaries. children: [{name, summary, path, line?}],
 * path the placeholder's (childPlaceholder(...).find(report)). Findings inside a placeholder are dropped (the child's
 * own analysis has them); an Unknown the placeholder causes is U_LAYOUT_CHILD_SIZE.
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
    const s = c.summary, at = Number.isInteger(c.line) ? {line: c.line} : {};
    const analyzed = range(s.host.analyzed);
    const pieces = [
      ...s.host.violated.map(r => ({code: 'E_LAYOUT_CHILD_HOST', set: range(r), reason: r.reason, host: r})),
      ...s.host.unknown.map(r => ({code: 'U_LAYOUT_CHILD_HOST', set: range(r), reason: r.reason, host: r})),
      {code: 'U_LAYOUT_CHILD_HOST', set: {...unbounded, max: analyzed.min, maxInclusive: !analyzed.minInclusive}, reason: null},
      {code: 'U_LAYOUT_CHILD_HOST', set: {...unbounded, min: analyzed.max, minInclusive: !analyzed.maxInclusive}, reason: null},
    ];
    const found = new Map(), add_ = (key, row, r, a) => { if (!found.has(key)) found.set(key, {...row, ranges: [], parts: []}); found.get(key).ranges.push(r); found.get(key).parts.push({r, a}); };
    for (const row of (report.sizes ?? []).filter(x => x.path === c.path)) {
      const v = range(row.range), a = affine(row.allocatedInlineSize);
      if (!s.root.fills || !same(a, affine(row.inlineSize))) { add_('size', {code: 'U_LAYOUT_CHILD_SIZE', why: s.root.fills ? 'the parent sizes the child\'s tag itself (a width, a margin)' : `its root does not fill the width it is given (display: ${s.root.display})`}, v); continue; }
      if (cmp(a.h, zero) !== 0) { add_('height', {code: 'U_LAYOUT_CHILD_HOST', why: 'the width the parent gives depends on the viewport height'}, v); continue; }
      for (const piece of pieces) {
        const hit = preimage(a, piece.set, v);
        if (hit) add_(JSON.stringify([piece.code, piece.reason, piece.host?.minExact ?? null]), {...piece, allocated: true}, hit, a);
      }
    }
    for (const f of found.values()) for (const r of merged(f.ranges)) {
      const w = witnessOf(r), base = {severity: f.code.startsWith('E_') ? 'error' : 'unknown', box: `<${c.name}>`, path: c.path, child: c.name, ...at, range: serializeRange(r)};
      if (!f.allocated) { diagnostics.push({code: f.code, ...base, message: `<${c.name}>: ${f.why}, so its summary is not checked here`}); continue; }
      const a = f.parts.find(part => contains(part.r, w)).a, given = add(mul(a.a, w), a.b);
      const via = [{component: s.component, file: s.file, fingerprint: s.fingerprint, ...(f.reason ?? {code: 'U_SUMMARY_ANALYZED', box: 'host'}), host: f.host ? {min: f.host.min, max: f.host.max, minInclusive: f.host.minInclusive, maxInclusive: f.host.maxInclusive, minExact: f.host.minExact, maxExact: f.host.maxExact} : serializeRange(f.set.min === null ? {...f.set, min: given} : {...f.set, max: given})}];
      const what = f.code === 'E_LAYOUT_CHILD_HOST' ? `overflows at that width (${f.reason.code} on ${f.reason.box}${s.file ? ` in ${s.file}${f.reason.line ? `:${f.reason.line}` : ''}` : ''})` : f.reason ? `is Unknown at that width (${f.reason.code})` : `was not analysed at that width (its summary covers ${s.host.analyzed.minExact}px to ${s.host.analyzed.maxExact}px)`;
      diagnostics.push({code: f.code, ...base, witness: {viewport: Number(decimalText(w)), viewportExact: exact(w), allocated: Number(decimalText(given)), allocatedExact: exact(given)}, via,
        message: `<${c.name}> is given ${decimalText(given)}px at viewport ${decimalText(w)}px, and it ${what}`});
    }
  }
  const dependencies = [...new Map(placed.map(c => [c.summary.fingerprint, {component: c.summary.component, file: c.summary.file, fingerprint: c.summary.fingerprint}])).values()];
  const keep = row => !within(row.path);
  const out = {...report, diagnostics, status: reportStatus(diagnostics), dependencies};
  out.ok = out.status === 'verified';
  if (report.layoutWarnings) out.layoutWarnings = report.layoutWarnings.filter(keep);
  if (report.accessibility) out.accessibility = {...report.accessibility, warnings: report.accessibility.warnings.filter(keep), exempted: report.accessibility.exempted.filter(keep)};
  if (report.integrity) out.integrity = {...report.integrity, warnings: report.integrity.warnings.filter(keep), exempted: report.integrity.exempted.filter(keep)};
  return out;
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
