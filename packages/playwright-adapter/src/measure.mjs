// measure: true (#231): the Unknowns that name a box contract they need (diagnostic.needs) are resolved by measuring
// those boxes in the browser, and the page is analysed again with the measured contracts. Only what can be measured
// without laying the page out again is measured: a text element's min- and max-content widths, read with a Range over
// its one text node as the browser laid it out (getBoundingClientRect of the box is the width it was given, not its
// content width). Each contract carries the font it was measured with, so where the font differs (another viewport
// width, another state) the analysis leaves the box Unknown rather than taking the measurement for it.

const rounds = 4;

// The font a browser gives a form control whose CSS leaves it alone, as [family, size in px] (measured:
// evals/results/css-baseline*; WebKit's on macOS, then on Linux).
const controlFonts = {
  chromium: [['arial', 13.3333]],
  firefox: [['-apple-system', 13.3333], ['sans-serif', 13.3333]],
  webkit: [['system-ui', 11], ['-webkit-standard', 16]],
};
const engineOf = userAgent => /\bFirefox\//.test(userAgent) ? 'firefox' : /Chrom(?:e|ium)\//.test(userAgent) ? 'chromium' : /\bAppleWebKit\//.test(userAgent) ? 'webkit' : undefined;

/**
 * A button's measured font, with the values the analysis leaves to the UA at the measured viewport marked as the UA's
 * (font.ua), or {reason}. The browser's computed values do not say who set them, and the analysis takes the page without
 * hover or focus: the values must be the UA's own too, or a state's font would be taken for it.
 */
function controlFont(font, facts, engine) {
  const ua = [...(facts?.family === 'ua-control' ? ['family'] : []), ...(facts?.size === 'ua' ? ['size'] : [])];
  if (!ua.length) return {font};
  const known = (controlFonts[engine] ?? []).filter(([family, size]) => (!ua.includes('family') || family === font.family.toLowerCase()) && (!ua.includes('size') || Math.abs(size - font.size) < 0.01));
  // The size alone does not tell WebKit's platforms apart.
  if (known.length !== 1 && !(engine === 'firefox' && known.length)) return {reason: `its font (${font.family} ${font.size}px) is not known to be this browser's default font of a control: a state (hover, focus) may have set it`};
  return {font: {...font, ua}};
}

/**
 * A word with no break opportunity inside: letters and digits, a mark between them, brackets and quotes around them in
 * the order the browsers keep together. ("(a" with the quote outside breaks in Chromium and WebKit, a!b in Firefox,
 * a)(b in all three; every string of up to four such characters was laid out in Chromium, Firefox and WebKit.)
 */
export const unbrokenWord = /^\(*["']*[A-Za-z0-9&]+(?:[.,:;'][A-Za-z0-9&]+)*["').,:;!]*$/;

/**
 * The measuring analysis. `evaluate(fn, arg)` runs fn in the page (fn receives arg as its last argument); `capture()`
 * takes the snapshot again; `analyze(snapshot, options)` is the report; `tree` is the snapshot's box tree. The
 * measured contracts are given by the boxes' paths, so nothing is added to the tree that a selector could match.
 */
export async function measuring({evaluate, capture, analyze, tree}, snapshot, options) {
  const first = analyze(snapshot, options);
  const buttons = new Set();
  const supplied = [], unresolved = [], tried = new Set(), needed = new Map();
  let report = first, boxesByPath = {...options.boxesByPath}, conditions;
  const leave = (path, reason) => { for (const {box, contract, code} of needed.get(path)) unresolved.push({path, box, contract, code, reason}); };
  const drop = reason => { for (const s of supplied.splice(0)) leave(s.path, reason); report = first; };
  // The text's first letter or line may have another font than the element's, which the measurement would mix in.
  const styled = /:first-(?:letter|line)/i.test(snapshot.css) ? 'the CSS has a ::first-letter or ::first-line rule, whose font would be in the measured width' : undefined;
  for (let round = 0; round < rounds; round++) {
    // One box may be named by several Unknowns (one for each range of widths, or for each contract): measured once.
    const paths = new Set();
    for (const d of report.diagnostics) for (const n of d.needs ?? []) {
      if (tried.has(n.path)) continue;
      paths.add(n.path);
      const list = needed.get(n.path) ?? [];
      if (!list.some(o => o.contract === n.contract)) needed.set(n.path, [...list, {box: n.box, contract: n.contract, code: d.code}]);
    }
    if (!paths.size) break;
    const targets = [...paths].map(path => ({path, ...locate(tree, path, options.name ?? 'Document'), ...(styled ? {reason: styled} : {}), ...(Object.hasOwn(options.boxesByPath ?? {}, path) ? {reason: 'options.boxesByPath gives this box a contract without it'} : {})}));
    for (const t of targets) tried.add(t.path);
    const measured = await evaluate(measureInPage, {targets: targets.filter(t => t.steps).map(({path, steps}) => ({path, steps})), unbroken: unbrokenWord.source});
    conditions = measured.conditions;
    let added = 0;
    const engine = engineOf(conditions.userAgent), isButton = t => t.steps?.at(-1).tag === 'button';
    // What the analysis computes for the buttons' fonts at the measured viewport.
    const {width, height} = conditions.viewport;
    const facts = targets.some(t => isButton(t) && measured.results[t.path]?.font)
      ? new Map((analyze(snapshot, {...options, viewport: {min: width, max: width, ...(options.viewport?.height ? {height: {min: height, max: height}} : {})}, reportTextFonts: true, $textFontsOnly: true}).textFonts ?? []).map(f => [f.path, f])) : undefined;
    for (const target of targets) {
      const {path, reason: refused} = target;
      let m = measured.results[path];
      if (m?.font && isButton(target)) { buttons.add(path); m = {...m, ...controlFont(m.font, facts.get(path), engine)}; }
      const reason = refused ?? m?.reason ?? (measured.fontsLoading ? 'the fonts are still loading' : undefined);
      if (reason || !m) { leave(path, reason ?? 'not measured'); continue; }
      const contract = {minInlineSize: m.min, maxInlineSize: m.max, font: m.font, wrapping: m.wrapping}, [{box, code}] = needed.get(path);
      boxesByPath = {...boxesByPath, [path]: contract};
      supplied.push({path, box, code, ...contract, source: 'range'});
      added++;
    }
    if (!added) break;
    try { report = analyze(snapshot, {...options, boxesByPath}); }
    // A contract the caller gave the same box (options.boxes) makes the two ambiguous: the measurement is not used.
    catch (error) { drop(`the analysis rejected the measured contract: ${error.message}`); break; }
  }
  // A button's padding and border are the UA's unless the CSS sets them, and the analysis takes one browser's (the ua
  // option's, else Chromium's). Where the measuring browser's would change the result, the result is not its.
  if (supplied.some(s => buttons.has(s.path))) {
    const engine = engineOf(conditions.userAgent), taken = String((typeof options.ua === 'object' ? options.ua?.base : options.ua) ?? 'chromium').split('-')[0];
    const judged = r => JSON.stringify([r.status, r.diagnostics.filter(d => d.severity !== 'warning').map(d => [d.code, d.path, d.message])]);
    if (engine !== taken && (!engine || judged(analyze(snapshot, {...options, boxesByPath, ua: engine})) !== judged(report)))
      drop(`a button's UA padding and border differ between browsers, and the analysis takes ${taken}'s${engine ? `: pass ua: '${engine}'${engine === 'chromium' ? '' : ` (or '${engine}-macos', '${engine}-linux')`} to measure here` : ''}`);
  }
  // The page must be the one that was analysed: what a script changed meanwhile (the DOM, a stylesheet, an image's
  // size, something the snapshot reports as a problem) makes the measured values those of another page.
  if (supplied.length) {
    const again = await capture(), facts = ({html, css, problems, images}) => JSON.stringify([html, css, problems, images]);
    if (facts(again) !== facts(snapshot)) drop('the page changed while it was measured');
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
  const {targets, unbroken} = b ?? a, unbrokenWord = new RegExp(unbroken);
  const results = {};
  // What scales or turns the boxes the Range reads, on the element or around it (a translation moves them only).
  const distorted = el => {
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.transform !== 'none' && !/^matrix\(1, 0, 0, 1, /.test(s.transform)) return 'a transform';
      if (!['none', undefined, ''].includes(s.scale) || !['none', undefined, ''].includes(s.rotate) || !['none', undefined, ''].includes(s.offsetPath)) return 'a transform (scale, rotate or offset-path)';
      if (!['1', 'normal', undefined, ''].includes(s.zoom)) return 'zoom';
    }
  };
  const px = v => /^-?\d+(?:\.\d+)?px$/.test(v) ? Number(v.slice(0, -2)) : undefined;
  for (const {path, steps} of targets) {
    const fail = reason => { results[path] = {reason}; };
    // The element: the html element's children without the head, then element children.
    let el = [...document.documentElement.children].filter(e => e.localName !== 'head')[steps[0].index];
    for (const s of steps.slice(1)) el = el?.children[s.index];
    if (!el || el.localName !== steps.at(-1).tag) { fail('the element is not in the page any more'); continue; }
    if (el.childNodes.length !== 1 || el.firstChild.nodeType !== Node.TEXT_NODE) { fail('its content is not one text node'); continue; }
    const cs = getComputedStyle(el), text = el.firstChild.data;
    const warp = distorted(el);
    if (warp) { fail(`${warp} on it or on an ancestor changes the width read from the page`); continue; }
    if (cs.writingMode !== 'horizontal-tb') { fail(`its writing-mode is ${cs.writingMode}`); continue; }
    if (px(cs.textIndent) !== 0) { fail(`its text-indent is ${cs.textIndent}, which is not in the width of its text`); continue; }
    // Break opportunities other than spaces (a hyphen, CJK, a slash, between brackets) and other wrapping rules would
    // make the widest word not the min-content width: such text is left to the static analysis.
    const words = [...text.matchAll(/[^\t\n\f\r ]+/g)];
    if (!words.length || !words.every(w => unbrokenWord.test(w[0]))) { fail('its text may break elsewhere than at a space (only words of ASCII letters and digits with plain punctuation around them are measured)'); continue; }
    if (cs.whiteSpace !== 'normal' || cs.wordBreak !== 'normal' || cs.overflowWrap !== 'normal' || cs.letterSpacing !== 'normal' || !['0px', 'normal'].includes(cs.wordSpacing) || cs.textTransform !== 'none') { fail('its white-space, word-break, overflow-wrap, letter-spacing, word-spacing or text-transform is not the default'); continue; }
    const size = px(cs.fontSize), lineHeight = px(cs.lineHeight), weight = Number(cs.fontWeight);
    // (normal is left out of the contract: the widths do not depend on it.)
    if (lineHeight === undefined && cs.lineHeight !== 'normal') { fail(`its line-height is ${cs.lineHeight}, which the measured contract cannot state`); continue; }
    if (size === undefined || !Number.isFinite(weight) || cs.fontStyle !== 'normal' || cs.fontStretch !== '100%' && cs.fontStretch !== 'normal' || cs.fontVariant !== 'normal') { fail('its font is not one the measured contract can state (px size, numeric weight, normal style, stretch and variant)'); continue; }
    const range = document.createRange(), node = el.firstChild;
    const width = (start, end) => { range.setStart(node, start); range.setEnd(node, end); return range.getBoundingClientRect().width; };
    const start = words[0].index, end = words.at(-1).index + words.at(-1)[0].length;
    range.setStart(node, start); range.setEnd(node, end);
    const lines = [...range.getClientRects()].filter(r => r.width > 0);
    // On more than one line the text was wrapped, and its one-line width is not on the screen.
    if (lines.length !== 1) { fail('its text is laid out on more than one line, so its max-content width is not measured'); continue; }
    const max = lines[0].width, min = Math.max(...words.map(w => width(w.index, w.index + w[0].length)));
    results[path] = {min, max, font: {family: cs.fontFamily.split(',')[0].trim().replace(/^(['"])(.*)\1$/, '$2'), size, ...(lineHeight === undefined ? {} : {lineHeight}), weight, style: 'normal', stack: cs.fontFamily}, wrapping: {whiteSpace: cs.whiteSpace, overflowWrap: cs.overflowWrap}};
  }
  return {results, fontsLoading: document.fonts?.status === 'loading',
    conditions: {viewport: {width: innerWidth, height: innerHeight}, devicePixelRatio, fonts: document.fonts?.status, userAgent: navigator.userAgent}};
}
