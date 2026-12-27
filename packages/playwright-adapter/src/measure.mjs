// measure: true (#231): the Unknowns that name a box contract they need (diagnostic.needs) are resolved by measuring
// those boxes in the browser, and the page is analysed again with the measured contracts. Only what can be measured
// without laying the page out again is measured: a text element's min- and max-content widths, read with a Range over
// its one text node as the browser laid it out (getBoundingClientRect of the box is the width it was given, not its
// content width). Each contract carries the font it was measured with, so where the font differs (another viewport
// width, another state) the analysis leaves the box Unknown rather than taking the measurement for it.
// A field with flex: 1 is on the screen at another width than its default one, which is its minimum: a copy of it, with
// its computed style, is laid out in an empty page of the same browser instead (copyField).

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
export async function measuring({blank, ...page}, snapshot, options) {
  let opened;
  const inBlank = async (conditions, fn, arg) => (await (opened ??= blank(conditions))).evaluate(fn, arg);
  try { return await measure({...page, inBlank}, snapshot, options); }
  finally { await (await opened?.catch(() => undefined))?.close(); }
}

async function measure({evaluate, capture, analyze, tree, inBlank}, snapshot, options) {
  const first = analyze(snapshot, options);
  const controls = new Set();
  const supplied = [], unresolved = [], tried = new Set(), needed = new Map();
  // The states a user brings about, which the analysis leaves out of the page's style and the browser may be in.
  const states = /:(?:hover|focus|active|target)/i.test(snapshot.css);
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
    const isControl = path => needed.get(path).some(n => n.contract === 'control');
    const measured = await evaluate(measureInPage, {targets: targets.filter(t => t.steps).map(({path, steps}) => ({path, steps, control: isControl(path)})), unbroken: unbrokenWord.source, states});
    conditions = measured.conditions;
    const place = {...conditions, language: measured.language};
    let added = 0;
    const engine = engineOf(conditions.userAgent), isButton = t => t.steps?.at(-1).tag === 'button';
    // What the analysis computes at the measured viewport for the buttons' fonts and the fields' styles.
    const {width, height} = conditions.viewport;
    const asked = targets.some(t => measured.results[t.path]?.width !== undefined || measured.results[t.path]?.copy || (isButton(t) && measured.results[t.path]?.font));
    const there = asked ? analyze(snapshot, {...options, viewport: {min: width, max: width, ...(options.viewport?.height ? {height: {min: height, max: height}} : {})}, reportTextFonts: true, reportControlStyles: true, $textFontsOnly: true}) : {};
    const facts = new Map((there.textFonts ?? []).map(f => [f.path, f])), styles = new Map((there.controlStyles ?? []).map(f => [f.path, f]));
    for (const target of targets) {
      const {path, reason: refused} = target;
      let m = measured.results[path];
      if (m?.font && isButton(target)) { controls.add(path); m = {...m, ...controlFont(m.font, facts.get(path), engine)}; }
      if (m?.width !== undefined || m?.copy) {
        controls.add(path);
        const s = styles.get(path);
        if (m.copy && s?.style && s.width === 'auto') {
          // (The declarations, not their values, drop WebKit's native look: those the CSS makes are made on the copy.)
          const look = [...s.style['author-look'].matchAll(/(?:^| )(?:-webkit-)?((?:border|background)[\w-]*)/g)].map(([, name]) => name);
          try { m = {...await inBlank(place, copyField, {...m.copy, look}), source: 'copy'}; }
          catch (error) { m = {reason: `${m.why}, and it could not be laid out in another context: ${error.message.split('\n')[0]}`}; }
        }
        if (m.reason) {} else if (!s?.style || s.width !== 'auto') m = {reason: s?.style ? `its CSS sets a width (${s.width}) at the measured viewport` : 'the analysis has no one style for it at the measured viewport'};
        else m = {...m, control: {inlineSize: m.width, style: s.style}};
      }
      const reason = refused ?? m?.reason ?? (measured.fontsLoading ? 'the fonts are still loading' : undefined);
      if (reason || !m) { leave(path, reason ?? 'not measured'); continue; }
      const contract = m.control ? {control: m.control} : {minInlineSize: m.min, maxInlineSize: m.max, font: m.font, wrapping: m.wrapping}, [{box, code}] = needed.get(path);
      boxesByPath = {...boxesByPath, [path]: contract};
      supplied.push({path, box, code, ...contract, source: m.source ?? (m.control ? 'box' : 'range')});
      added++;
    }
    if (!added) break;
    try { report = analyze(snapshot, {...options, boxesByPath}); }
    // A contract the caller gave the same box (options.boxes) makes the two ambiguous: the measurement is not used.
    catch (error) { drop(`the analysis rejected the measured contract: ${error.message}`); break; }
  }
  // A control's padding and border are the UA's unless the CSS sets them, and the analysis takes one browser's (the ua
  // option's, else Chromium's). Where the measuring browser's would change the result, the result is not its.
  if (supplied.some(s => controls.has(s.path))) {
    const engine = engineOf(conditions.userAgent), taken = String((typeof options.ua === 'object' ? options.ua?.base : options.ua) ?? 'chromium').split('-')[0];
    const judged = r => JSON.stringify([r.status, r.diagnostics.filter(d => d.severity !== 'warning').map(d => [d.code, d.path, d.message])]);
    if (engine !== taken && (!engine || judged(analyze(snapshot, {...options, boxesByPath, ua: engine})) !== judged(report)))
      drop(`a control's UA padding and border differ between browsers, and the analysis takes ${taken}'s${engine ? `: pass ua: '${engine}'${engine === 'chromium' ? '' : ` (or '${engine}-macos', '${engine}-linux')`} to measure here` : ''}`);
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
  const {targets, unbroken, states} = b ?? a, unbrokenWord = new RegExp(unbroken);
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
  const grows = 'it may grow, or its flex-basis may be the width it has';
  // What a field's computed style does not carry to a copy of it in an empty page: why it is not copied, or undefined.
  const uncopied = (el, cs) => {
    if (el.getRootNode() !== document) return 'it is in a shadow tree';
    if (el.hasAttribute('list')) return 'it has a datalist';
    if (/^(?:date|time|month|week)/.test(el.type)) return `the text of type=${el.type} follows the locale`;
    if (cs.direction !== 'ltr') return `its direction is ${cs.direction}`;
    const families = cs.fontFamily.toLowerCase().split(',').map(f => f.trim().replace(/^(['"])(.*)\1$/, '$2'));
    for (const face of document.fonts) if (families.includes(face.family.toLowerCase().replace(/^(['"])(.*)\1$/, '$2'))) return `its font ${face.family} is the page's own (@font-face)`;
    if (matchMedia('(forced-colors: active)').matches) return 'forced colors are active';
    // (Text autosizing on a touch device changes the size drawn, not the computed one; a device-width page has none.)
    if (navigator.maxTouchPoints > 0 && !document.querySelector('meta[name="viewport" i][content*="device-width" i]')) return 'the page may have its text enlarged for a touch device (no viewport meta with device-width)';
    for (const {selector, part} of parts) {
      if (/placeholder|selection/.test(part) || (/spin-button/.test(part) && el.type !== 'number') || (/search|cancel/.test(part) && el.type !== 'search') || (/slider|range/.test(part) && el.type !== 'range') || /scrollbar|resizer|calendar|datetime|file|color|meter|progress/.test(part)) continue;
      let hit;
      try { hit = el.matches(selector); } catch { hit = true; }
      if (hit) return `the CSS styles its ${part}`;
    }
  };
  // Whether a field's box is at its default width, as far as the layout around it goes: why not, or undefined. (Its own
  // width is the analysis's to tell: the computed width is always px.)
  const placed = (el, cs) => {
    const parent = el.parentElement, ps = getComputedStyle(parent), column = ps.flexDirection.startsWith('column');
    if (ps.writingMode !== 'horizontal-tb') return `its container's writing-mode is ${ps.writingMode}`;
    if (['absolute', 'fixed'].includes(cs.position)) return `it is position: ${cs.position}`;
    if (cs.maxWidth !== 'none') return `its max-width (${cs.maxWidth}) may be the width it has`;
    if (!['auto', '0px'].includes(cs.minWidth)) return `its min-width (${cs.minWidth}) may be the width it has`;
    if (['block', 'flow-root', 'list-item', 'inline-block', 'table-cell'].includes(ps.display)) return;
    const kept = v => /^(?:(?:safe|unsafe) )?(?:start|end|center|flex-start|flex-end|left|right)$/.test(v), self = (own, items) => own === 'auto' ? items : own;
    if (/^(?:inline-)?grid$/.test(ps.display) ? !kept(self(cs.justifySelf, ps.justifyItems)) : /^(?:inline-)?flex$/.test(ps.display) && column && !kept(self(cs.alignSelf, ps.alignItems))) return 'its container may stretch it';
    if (/^(?:inline-)?grid$/.test(ps.display) || (/^(?:inline-)?flex$/.test(ps.display) && column)) return;
    if (!/^(?:inline-)?flex$/.test(ps.display)) return `its container is display: ${ps.display}`;
    if (Number(cs.flexGrow) !== 0 || cs.flexBasis !== 'auto') return grows;
    if (Number(cs.flexShrink) !== 0 && !(el.localName === 'input' && cs.minWidth === 'auto' && ['visible', 'clip'].includes(cs.overflowX))) return 'the row may shrink it (flex: none, or an input without min-width and overflow, is measured)';
  };
  // A declaration the analysis does not hold in the style it compares, and which may change the measured width, under a
  // condition (a media, container or supports rule, a sheet's media): it may not hold at another width, or may hold there
  // only. On the element: what drops WebKit's native look of a control. On an ancestor too: what the text inherits.
  const unheld = [];
  // The rules for a part of a control (::-webkit-inner-spin-button), with the selector of the control.
  const parts = [];
  // The inherited ones that something sets: a font shorthand resets both, which changes nothing for one that nothing sets.
  const sized = new Set(['font-optical-sizing', 'font-language-override'].filter(p => document.querySelector(`[style*="${p}" i]`)));
  const own = /^(?:border-(?:[\w-]+-)?(?:style|radius)|border-image|background-(?!color$|image$))/, inherited = /^font-(?:optical-sizing|language-override)$/;
  const gather = (rules, conditional, outer) => {
    for (const r of rules) {
      // (A supports rule holds at every width or at none.)
      const under = conditional || (r.conditionText !== undefined && !(r instanceof CSSSupportsRule)) || Boolean(r.media?.mediaText);
      // A nested rule's selector with its parent's written in; declarations nested without a selector are the parent's.
      const selector = r.selectorText === undefined ? outer : outer === undefined ? r.selectorText : r.selectorText.includes('&') ? r.selectorText.replaceAll('&', `:is(${outer})`) : `:is(${outer}) :is(${r.selectorText})`;
      if (r.style && selector !== undefined) for (const p of r.style) if ((own.test(p) || inherited.test(p)) && (under || r.style.getPropertyValue(p).includes('var('))) unheld.push({selector, property: p, initial: /^(?:auto|normal|initial)$/.test(r.style.getPropertyValue(p))});
      if (selector?.includes('::-')) for (const one of selector.split(',')) { const part = one.match(/::-[\w-]+/); if (part) parts.push({selector: one.slice(0, part.index).trim().replace(/(^|[\s>+~])$/, '$1*'), part: part[0]}); }
      if (r.style && selector !== undefined) for (const p of r.style) if (inherited.test(p) && !/^(?:auto|normal|initial)$/.test(r.style.getPropertyValue(p))) sized.add(p);
      if (r.styleSheet) { try { gather(r.styleSheet.cssRules, under); } catch {} }
      if (r.cssRules) gather(r.cssRules, under, selector);
    }
  };
  for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets]) { try { gather(sheet.cssRules, Boolean(sheet.media.mediaText)); } catch {} }
  const declared = (el, look) => {
    for (let e = el; e; e = e.parentElement) for (const {selector, property, initial} of unheld) {
      if (initial && inherited.test(property) && !sized.has(property)) continue;
      if (!(inherited.test(property) || (look && e === el))) continue;
      // (One that cannot be matched may match.)
      let hit;
      try { hit = e.matches(selector); } catch { hit = true; }
      if (hit) return `${property} is set under a condition (${selector}), which the analysis does not follow`;
    }
  };
  for (const {path, steps, control} of targets) {
    const fail = reason => { results[path] = {reason}; };
    // The element: the html element's children without the head, then element children.
    let el = [...document.documentElement.children].filter(e => e.localName !== 'head')[steps[0].index];
    for (const s of steps.slice(1)) el = el?.children[s.index];
    if (!el || el.localName !== steps.at(-1).tag) { fail('the element is not in the page any more'); continue; }
    const loose = declared(el, control);
    if (loose) { fail(loose); continue; }
    if (!el.getClientRects().length) { fail('it is not drawn at this viewport (display: none on it or above it)'); continue; }
    if (control) {
      const cs = getComputedStyle(el), warp = distorted(el);
      if (warp) { fail(`${warp} on it or on an ancestor changes the width read from the page`); continue; }
      if (cs.writingMode !== 'horizontal-tb') { fail(`its writing-mode is ${cs.writingMode}`); continue; }
      let moving = false;
      for (let e = el; e; e = e.parentElement) moving ||= e.getAnimations().length > 0;
      if (moving) { fail('an animation or a transition runs on it or on an ancestor'); continue; }
      if (states && document.querySelector(':hover, :focus, :active, :target')) { fail('the page is in a state (hover, focus, active or target) that its CSS styles'); continue; }
      const why = placed(el, cs);
      if (why === grows && el.localName === 'input' && cs.minWidth === 'auto' && ['visible', 'clip'].includes(cs.overflowX)) {
        const not = uncopied(el, cs);
        results[path] = not ? {reason: `${why}, and a copy of it may have another width: ${not}`}
          : {why, copy: {type: el.type, disabled: el.disabled, readOnly: el.readOnly, lang: el.closest('[lang]')?.lang ?? '', style: Object.fromEntries([...cs].map(k => [k, cs.getPropertyValue(k)]))}};
        continue;
      }
      if (why) { fail(`${why}, so its box does not show its default width`); continue; }
      results[path] = {width: el.getBoundingClientRect().width};
      continue;
    }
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
    conditions: {viewport: {width: innerWidth, height: innerHeight}, devicePixelRatio, fonts: document.fonts?.status, userAgent: navigator.userAgent}, language: navigator.language};
}

// Runs in an empty page: the default width of a field with this computed style, or {reason} where the copy does not end
// up with the same style. (Measured in Chromium, Firefox and WebKit against the field itself: the same width.)
function copyField({type, disabled, readOnly, lang, style, look}) {
  document.documentElement.lang = lang;
  document.body.innerHTML = '<div style="display:flex;width:0"><input></div>';
  const el = document.querySelector('input'), cs = getComputedStyle(el);
  Object.assign(el, {type, disabled, readOnly});
  el.style.flex = 'none';
  // Where the box is and how large the layout made it: not the default width's.
  const placement = /^(?:(?:min-|max-)?(?:inline-size|block-size|width|height)|(?:inset|margin|flex|grid|align|justify|transition|animation|scroll|perspective|transform|outline)(?:-.*)?|top|left|right|bottom|order|position|float|display|cursor|opacity|visibility)$/;
  const keys = Object.keys(style).filter(k => !placement.test(k)), other = () => keys.filter(k => cs.getPropertyValue(k) !== style[k]);
  const set = names => { for (const k of names) el.style.setProperty(k, style[k]); };
  // (The colours first: a border's follows the text's.)
  set(other().filter(k => ['color-scheme', 'color', 'font-size'].includes(k)));
  const rest = other(), painted = rest.find(k => /^(?:border|background)/.test(k));
  if (painted && !look.length) return {reason: `its ${painted} is not the browser's default, and the CSS does not say why`};
  set(rest);
  const longhands = name => /^border-(?:.*-)?(?:radius|style|color|image)/.test(name) && !/^border-(?:top|right|bottom|left)/.test(name) ? new RegExp(`^border-.*${name.match(/radius|style|color|image/)[0]}`) : new RegExp(`^${name}(?:-|$)`);
  for (const name of look) set(keys.filter(k => longhands(name).test(k)));
  // (Without its native look a field has another padding of the browser's in WebKit.)
  set(other());
  const left = other();
  if (left.length) return {reason: `a copy of it does not take its ${left[0]} (${style[left[0]]})`};
  return {width: el.getBoundingClientRect().width};
}
