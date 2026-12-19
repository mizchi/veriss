// measure: true (#231): the Unknowns that name a box contract they need (diagnostic.needs) are resolved by measuring
// those boxes in the browser, and the page is analysed again with the measured contracts. Only what can be measured
// without laying the page out again is measured: a text element's min- and max-content widths, read with a Range over
// its one text node as the browser laid it out (getBoundingClientRect of the box is the width it was given, not its
// content width). Each contract carries the font it was measured with, so where the font differs (another viewport
// width, another state) the analysis leaves the box Unknown rather than taking the measurement for it.

const rounds = 4;

/**
 * The measuring analysis. `evaluate(fn, arg)` runs fn in the page (fn receives arg as its last argument); `capture()`
 * takes the snapshot again; `analyze(snapshot, options, marks)` is the report, with each mark's class ({path, name}) added to
 * that box of the analysed tree (the page is not changed); `tree` is the snapshot's box tree.
 */
export async function measuring({evaluate, capture, analyze, tree}, snapshot, options) {
  const first = analyze(snapshot, options);
  const supplied = [], unresolved = [], tried = new Set();
  let report = first, boxes = {...options.boxes}, conditions;
  const marks = [];
  // A box contract is keyed by a simple selector: each measured box gets a class of its own in the analysed tree. A
  // selector on the class attribute, or on a class of that form, could then match otherwise than in the page.
  const marking = /\[\s*class\b|__veriss-measured/i.test(snapshot.css) ? 'the CSS has a selector on the class attribute (or a __veriss-measured class), which the class that keys a measured contract could change' : undefined;
  for (let round = 0; round < rounds; round++) {
    const needs = report.diagnostics.flatMap(d => (d.needs ?? []).map(n => ({...n, code: d.code}))).filter(n => !tried.has(n.path));
    if (!needs.length) break;
    const targets = needs.map(n => ({...n, ...locate(tree, n.path, options.name ?? 'Document'), ...(marking ? {reason: marking} : {})}));
    for (const t of targets) tried.add(t.path);
    const measured = await evaluate(measureInPage, {targets: targets.filter(t => t.steps).map(({path, steps}) => ({path, steps}))});
    conditions = measured.conditions;
    let added = 0;
    for (const t of targets) {
      const m = measured.results[t.path];
      const reason = t.reason ?? m?.reason ?? (measured.fontsLoading ? 'the fonts are still loading' : undefined);
      if (reason || !m) { unresolved.push({path: t.path, box: t.box, contract: t.contract, code: t.code, reason: reason ?? 'not measured'}); continue; }
      const contract = {minInlineSize: m.min, maxInlineSize: m.max, font: m.font};
      const name = `__veriss-measured-${marks.length}`;
      marks.push({path: t.path, name});
      boxes[`.${name}`] = contract;
      supplied.push({path: t.path, box: t.box, code: t.code, ...contract, source: 'range'});
      added++;
    }
    if (!added) break;
    try { report = analyze(snapshot, {...options, boxes}, marks); }
    catch (error) {
      // A contract the caller gave the same box (options.boxes) makes the two ambiguous: the measurement is not used.
      for (const s of supplied.splice(0)) unresolved.push({path: s.path, box: s.box, contract: 'minInlineSize', code: s.code, reason: `the analysis rejected the measured contract: ${error.message}`});
      report = first;
      break;
    }
  }
  // The page must be the one that was analysed: a DOM or a stylesheet a script changed meanwhile makes the measured
  // values those of another page.
  if (supplied.length) {
    const again = await capture();
    if (again.html !== snapshot.html || again.css !== snapshot.css) {
      for (const s of supplied.splice(0)) unresolved.push({path: s.path, box: s.box, contract: 'minInlineSize', code: s.code, reason: 'the page changed while it was measured'});
      report = first;
    }
  }
  const errors = [...first.diagnostics, ...report.diagnostics].filter(d => d.severity === 'error');
  const violations = [...new Map(errors.map(d => [`${d.code}|${d.path}|${d.message}`, d])).values()];
  const outcome = violations.length ? 'violated'
    : report.status !== 'verified' || unresolved.length ? 'unknown'
    : supplied.length ? 'observed-pass' : 'verified';
  return {...report, measurement: {outcome, first, supplied, unresolved, violations, ...(conditions ? {conditions} : {})}};
}

// The box at a diagnostic's path in the analysed tree, by its tag at each step (the tree's children are the element's
// children in the snapshot, the head left out at the root), for finding its element in the page.
function locate(tree, path, name) {
  if (!path.startsWith(`${name}/`)) return {reason: `the path ${path} is not in the page`};
  const segments = path.slice(name.length + 1).split('/');
  if (!segments.every(s => /^\d+$/.test(s))) return {reason: `${path} is not an element of the page (an anonymous or inline-level box)`};
  let box = tree;
  const steps = [];
  for (const s of segments) {
    box = box.children?.[Number(s)];
    if (!box || box.anonymous || !box.tag) return {reason: `${path} is not an element of the page`};
    steps.push({index: Number(s), tag: box.tag});
  }
  if (steps[0].tag !== 'body') return {reason: `${path} is outside the body`};
  return {steps};
}

// Runs in the page (page.evaluate passes arg first, locator.evaluateAll the elements first): nothing from this module.
function measureInPage(a, b) {
  const {targets} = b ?? a;
  const results = {};
  const px = v => /^-?\d+(?:\.\d+)?px$/.test(v) ? Number(v.slice(0, -2)) : undefined;
  for (const {path, steps} of targets) {
    const fail = reason => { results[path] = {reason}; };
    // The element: the html element's children without the head, then element children.
    let el = [...document.documentElement.children].filter(e => e.localName !== 'head')[steps[0].index];
    for (const s of steps.slice(1)) el = el?.children[s.index];
    if (!el || el.localName !== steps.at(-1).tag) { fail('the element is not in the page any more'); continue; }
    if (el.childNodes.length !== 1 || el.firstChild.nodeType !== Node.TEXT_NODE) { fail('its content is not one text node'); continue; }
    const cs = getComputedStyle(el), text = el.firstChild.data;
    // Break opportunities other than spaces (a hyphen, CJK, a slash) and other wrapping rules would make the widest
    // word not the min-content width: such text is left to the static analysis.
    if (!/^[\t\n\f\r ]*[A-Za-z0-9.,:;!'"()&]+(?:[\t\n\f\r ]+[A-Za-z0-9.,:;!'"()&]+)*[\t\n\f\r ]*$/.test(text)) { fail('its text has characters other than ASCII letters, digits and plain punctuation between spaces'); continue; }
    if (cs.whiteSpace !== 'normal' || cs.wordBreak !== 'normal' || cs.overflowWrap !== 'normal' || cs.letterSpacing !== 'normal' || !['0px', 'normal'].includes(cs.wordSpacing) || cs.textTransform !== 'none') { fail('its white-space, word-break, overflow-wrap, letter-spacing, word-spacing or text-transform is not the default'); continue; }
    const size = px(cs.fontSize), lineHeight = px(cs.lineHeight), weight = Number(cs.fontWeight);
    if (lineHeight === undefined) { fail(`its line-height is ${cs.lineHeight}, which the measured contract cannot state`); continue; }
    if (size === undefined || !Number.isFinite(weight) || cs.fontStyle !== 'normal' || cs.fontStretch !== '100%' && cs.fontStretch !== 'normal' || cs.fontVariant !== 'normal') { fail('its font is not one the measured contract can state (px size, numeric weight, normal style, stretch and variant)'); continue; }
    const range = document.createRange(), node = el.firstChild;
    const width = (start, end) => { range.setStart(node, start); range.setEnd(node, end); return range.getBoundingClientRect().width; };
    const words = [...text.matchAll(/[^\t\n\f\r ]+/g)];
    const start = words[0].index, end = words.at(-1).index + words.at(-1)[0].length;
    range.setStart(node, start); range.setEnd(node, end);
    const lines = [...range.getClientRects()].filter(r => r.width > 0);
    // On more than one line the text was wrapped, and its one-line width is not on the screen.
    if (lines.length !== 1) { fail('its text is laid out on more than one line, so its max-content width is not measured'); continue; }
    const max = lines[0].width, min = Math.max(...words.map(w => width(w.index, w.index + w[0].length)));
    results[path] = {min, max, font: {family: cs.fontFamily.split(',')[0].trim().replace(/^(['"])(.*)\1$/, '$2'), size, lineHeight, weight, style: 'normal'}};
  }
  return {results, fontsLoading: document.fonts?.status === 'loading',
    conditions: {viewport: {width: innerWidth, height: innerHeight}, devicePixelRatio, fonts: document.fonts?.status, userAgent: navigator.userAgent}};
}
