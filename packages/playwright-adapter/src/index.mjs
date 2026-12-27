// The Playwright adapter: analyse a page as it stands after its scripts ran. The page's DOM and stylesheets are taken
// out of the browser as one HTML document and one stylesheet, and handed to the same static analysis as analyzeHTML.
// What the snapshot cannot carry over (a stylesheet the page may not read, shadow trees, the top layer, leaving out
// a script that a selector counts) is reported as Unknown, never dropped silently.
import {htmlBoxTree} from 'veriss/html';
import {analyzeInput} from 'veriss/src/analyze.mjs';
import {measuring} from './measure.mjs';

/** The live page as {html, css, sheets, problems}; see index.d.mts. */
export function snapshotPage(page) {
  return page.evaluate(capture);
}

/** analyzeHTML over the live page: options are analyzeHTML's, without css (the page's stylesheets are the css). */
export async function analyzePage(page, options) {
  if (!options || Object.hasOwn(options, 'css')) throw new TypeError('analyzePage reads the css from the page: leave out the css option');
  const snapshot = await snapshotPage(page);
  return options.measure ? measured({evaluate: (fn, arg) => page.evaluate(fn, arg), capture: () => snapshotPage(page), blank: blankPage(page)}, snapshot, options) : analyzeSnapshot(snapshot, options);
}

/**
 * analyzePage over the one element a locator matches, with its ancestors as in the page and the rest of the page left
 * out where it cannot change the width the element gets (see capture). The inline axis only: without the siblings
 * the block positions are not the page's.
 */
export async function analyzeLocator(locator, options) {
  if (!options || Object.hasOwn(options, 'css')) throw new TypeError('analyzeLocator reads the css from the page: leave out the css option');
  if (options.viewport?.height || options.block) throw new TypeError('analyzeLocator checks the inline axis: leave out viewport.height and block (the elements left out would move the block positions)');
  const snapshot = await locator.evaluateAll(capture);
  if (snapshot.count !== undefined) throw new Error(snapshot.shadow ? 'analyzeLocator: the locator matches an element in a shadow tree, which the snapshot does not carry' : `analyzeLocator: the locator matches ${snapshot.count} elements; it must match exactly one`);
  return options.measure ? measured({evaluate: (fn, arg) => locator.evaluateAll(fn, arg), capture: () => locator.evaluateAll(capture), blank: blankPage(locator.page())}, snapshot, options) : analyzeSnapshot(snapshot, options);
}

// An empty page of the same browser, to lay out a copy of a field in (measure.mjs). In a context of its own: the page's
// may not take another page (browser.newPage()), and its scripts, routes and page listeners are the caller's.
const blankPage = page => async ({devicePixelRatio, language, viewport}) => {
  const browser = page.context().browser();
  if (!browser) throw new Error('the page has no browser to open another context in (a persistent context)');
  const context = await browser.newContext({viewport, deviceScaleFactor: devicePixelRatio, ...(language ? {locale: language} : {})});
  try {
    const blank = await context.newPage();
    await blank.setContent('<!doctype html><html><body></body></html>');
    return {evaluate: (fn, arg) => blank.evaluate(fn, arg), close: () => context.close()};
  } catch (error) { await context.close(); throw error; }
};

// measure: true (measure.mjs): the Unknowns that name a contract are measured in the page and analysed again.
function measured(page, snapshot, {measure, ...options}) {
  return measuring({...page, analyze: analyzeSnapshot, tree: htmlBoxTree(snapshot.html).tree}, snapshot, options);
}

function analyzeSnapshot(snapshot, {measure, ...options}) {
  const {tree, diagnostics} = htmlBoxTree(snapshot.html);
  const {images, left} = imagesFor(snapshot, options);
  const problems = [...snapshot.problems, ...left].map(message => ({code: 'U_ADAPTER_PAGE', severity: 'unknown', message}));
  return analyzeInput(tree, {...options, css: snapshot.css, ...(Object.keys(images).length ? {images} : {})}, [...diagnostics, ...problems]);
}

/**
 * The component checkers' check (veriss-adapter-core's analyzeStates) over the live page: the body is the one state,
 * the rest of the document its page. Text is assumed (assumeText) or measured (textMetrics, fonts) there, which
 * analyzePage does not do. Needs veriss-adapter-core.
 */
export async function checkPage(page, options = {}) {
  if (Object.hasOwn(options, 'css')) throw new TypeError('checkPage reads the css from the page: leave out the css option');
  const {analyzeStates} = await import('veriss-adapter-core');
  const snapshot = await snapshotPage(page);
  if (!snapshot.body) throw new TypeError('checkPage needs a page with a body');
  const {tag, start, end} = snapshot.body;
  const head = snapshot.html.slice(0, tag), open = snapshot.html.slice(tag, start), after = snapshot.html.slice(end);
  // Text directly in the body gets its text marker (rootClass) as a class on the body's start tag.
  const wrap = (body, {rootClass} = {}) => head + (rootClass ? withClass(open, rootClass) : open) + body + after;
  const {images, left} = imagesFor(snapshot, options);
  const problems = [...snapshot.problems, ...left];
  // assumeText marks the elements with text by adding classes (__text0, …): a selector on the class attribute, or on
  // a class of that form, could then match otherwise than in the page.
  if (options.assumeText && /\[\s*class\b|\.__(?:text|ph)\d/i.test(snapshot.css)) problems.push('the CSS has a selector on the class attribute (or a __text/__ph class), and assumeText marks text elements with classes, so it could match otherwise than in the page');
  return analyzeStates(
    {states: [{html: snapshot.html.slice(start, end), choices: {}}], css: snapshot.css, unknowns: problems.map(message => ({code: 'U_ADAPTER_PAGE', message}))},
    {...options, page: wrap, ...(Object.keys(images).length ? {images} : {})});
}

// The serializer writes each attribute as name="value" with " escaped (&quot;): read in order from the tag name, the
// attributes are exact (a value holding class= is inside its quotes), and the class is added to the class attribute.
function withClass(open, name) {
  // HTML's white space is ASCII only (\s would also split at U+00A0, which is part of an attribute name).
  const attr = /[ \t\n\f\r]+([^ \t\n\f\r=>]+)(?:="([^"]*)")?/y;
  attr.lastIndex = '<body'.length;
  for (let m; (m = attr.exec(open));) if (m[1] === 'class') return `${open.slice(0, m.index)} class="${m[2] ? `${m[2]} ` : ''}${name}"${open.slice(attr.lastIndex)}`;
  return open.replace(/^<body/, `<body class="${name}"`);
}

// The images option: the caller's sizes first, then the page's up to the option's bound of 1024. An image left out is
// a problem: with its size fixed by the CSS the analysis would not miss its file, and would skip the ratio check.
function imagesFor(snapshot, options) {
  const images = {...options.images};
  let left = 0;
  for (const [src, size] of Object.entries(snapshot.images ?? {})) {
    if (Object.hasOwn(images, src)) continue;
    if (Object.keys(images).length < 1024) images[src] = size; else left++;
  }
  return {images, left: left ? [`${left} image${left > 1 ? 's' : ''} of the page left out of the images option (its bound is 1024 with the caller's)`] : []};
}

// Runs in the page (serialized by page.evaluate): it may use nothing from this module.
async function capture(targets) {
  // From a locator (evaluateAll): the elements it matches, of which there must be one. From page.evaluate: none.
  if (targets && targets.length !== 1) return {count: targets.length};
  const target = targets?.[0];
  if (target && !document.documentElement.contains(target)) return {count: 1, shadow: true};
  const problems = [], sheets = [];
  const rulesText = rules => [...rules].map(r => r.cssText).join('\n');
  const label = e => `${e.localName}${e.id ? `#${e.id}` : ''}${[...e.classList].map(c => `.${c}`).join('')}`;
  // Everything is read in this one task, with no await in between, so the CSS and the HTML are of one moment. Only
  // the source texts of sheets are fetched afterwards, and they are compared with the rules saved here.

  // The rendering mode: the analysis assumes standards mode (as analyzeHTML's checkDoctype). Quirks mode is
  // compatMode BackCompat; limited-quirks mode is the doctypes HTML §13.2.6.2 lists, which compatMode does not tell.
  const doctype = document.doctype;
  const limitedQuirks = doctype && (/^-\/\/W3C\/\/DTD XHTML 1\.0 (?:Frameset|Transitional)\/\//i.test(doctype.publicId)
    || (doctype.systemId && /^-\/\/W3C\/\/DTD HTML 4\.01 (?:Frameset|Transitional)\/\//i.test(doctype.publicId)));
  if (document.compatMode === 'BackCompat' || limitedQuirks)
    problems.push(`the page is rendered in ${limitedQuirks ? 'limited-quirks' : 'quirks'} mode (${doctype ? 'its doctype' : 'no doctype'}), and the analysis assumes standards mode`);

  // Stylesheets, in cascade order (the document's, then the adopted ones), as their rules stand now. An @import
  // target is saved in its place (with its supports, media and layer conditions), so its rules keep their place in
  // the cascade; a sheet with an @import is passed as its rules' text.
  const selectors = new Set();
  function save(sheet, origin) {
    let rules;
    try { rules = [...sheet.cssRules]; } catch { problems.push(`the stylesheet ${sheet.href ?? '(inline)'} cannot be read from the page (another origin without CORS)`); return null; }
    const parts = [];
    for (const rule of rules) {
      if (rule.selectorText) selectors.add(rule.selectorText);
      (function collect(r) { for (const c of r.cssRules ?? []) { if (c.selectorText) selectors.add(c.selectorText); collect(c); } })(rule);
      if (!(rule instanceof CSSImportRule)) { parts.push(rule.cssText); continue; }
      // A target that failed to load has no rules, as in the browser.
      const target = rule.styleSheet && save(rule.styleSheet, 'import');
      if (target) parts.push({target, layer: rule.layerName, media: rule.media.mediaText, supports: rule.supportsText});
    }
    return {origin, href: sheet.href, media: sheet.media.mediaText, rules: rulesText(rules), parts,
      own: !parts.some(p => typeof p !== 'string') && sheet.ownerNode?.localName === 'style' ? sheet.ownerNode.textContent : undefined,
      imports: parts.some(p => typeof p !== 'string')};
  }
  const saved = [];
  for (const [sheet, origin] of [...[...document.styleSheets].map(s => [s, s.href ? 'link' : 'style']), ...document.adoptedStyleSheets.map(s => [s, 'adopted'])]) {
    if (sheet.disabled) continue;
    const entry = save(sheet, origin);
    if (entry) saved.push(entry);
  }

  // The document, with what the live elements hold outside their attributes written back as attributes.
  const out = document.implementation.createHTMLDocument('');
  const root = out.importNode(document.documentElement, true);
  const live = [document.documentElement, ...document.documentElement.querySelectorAll('*')], copy = [root, ...root.querySelectorAll('*')];
  const indexOf = new Map(copy.map((e, i) => [e, i]));
  // A target (analyzeLocator): its ancestors stay, so their styles, inherited values, custom properties and the widths
  // they give it are the page's. The ancestors' other children are left out (each replaced by an empty template, so
  // :nth-child counts what the browser counted) only where they cannot change the inline size the target gets: the
  // ancestor's parent is a horizontal block container laying it out as a block-level box, and the child is not a float
  // (a float narrows a block formatting context beside it). In a flex or grid container, an inline context, a
  // multi-column box or a vertical writing mode they stay.
  const pruned = new Set();
  if (target) {
    const blockLevel = ['block', 'flow-root', 'list-item', 'flex', 'grid', 'table'];
    for (let node = target; node.parentElement && node.parentElement !== document.documentElement; node = node.parentElement) {
      const parent = node.parentElement, ps = getComputedStyle(parent), ns = getComputedStyle(node);
      const drops = ['block', 'flow-root', 'list-item'].includes(ps.display) && blockLevel.includes(ns.display) && ps.columnCount === 'auto' && ps.columnWidth === 'auto'
        && ps.writingMode === 'horizontal-tb' && ns.writingMode === 'horizontal-tb';
      if (!drops) continue;
      for (const sibling of parent.children) if (sibling !== node && getComputedStyle(sibling).float === 'none') pruned.add(copy[live.indexOf(sibling)]);
      for (const text of [...copy[live.indexOf(parent)].childNodes].filter(n => n.nodeType === Node.TEXT_NODE)) text.remove();
    }
  }
  const isPruned = c => [...pruned].some(r => r === c || r.contains(c));
  live.forEach((e, i) => {
    const c = copy[i];
    if (isPruned(c)) return;
    if (e.shadowRoot) problems.push(`${label(e)} has a shadow root: its tree and styles are not in the snapshot`);
    if (e.matches(':modal')) problems.push(`${label(e)} is in the top layer (a modal dialog), which the analysis does not model`);
    if (e.matches(':popover-open')) problems.push(`${label(e)} is an open popover (the top layer), which the analysis does not model`);
    if (e.localName === 'input') {
      if (['checkbox', 'radio'].includes(e.type)) e.checked ? c.setAttribute('checked', '') : c.removeAttribute('checked');
      else if (e.type === 'file') { if (e.files?.length) problems.push(`${label(e)} holds chosen files, which the snapshot does not carry`); }
      else if (e.value !== (e.getAttribute('value') ?? '')) c.setAttribute('value', e.value);
    } else if (e.localName === 'textarea') c.textContent = e.value;
    else if (e.localName === 'select') {
      // The choice the markup alone gives (the first option when none has selected, in a one-line select) needs no
      // attribute; writing one would change :default and [selected]. Only a choice a script or the user changed is
      // written back, on every option of the select.
      const parsed = out.createElement('div');
      parsed.innerHTML = e.outerHTML;
      const defaults = [...parsed.firstElementChild.options].map(o => o.selected);
      if ([...e.options].some((o, k) => o.selected !== defaults[k]))
        [...e.options].forEach((o, k) => { const target = c.querySelectorAll('option')[k]; o.selected ? target.setAttribute('selected', '') : target.removeAttribute('selected'); });
    }
  });
  if (document.fullscreenElement) problems.push(`${label(document.fullscreenElement)} is shown full screen, which the analysis does not model`);

  // Elements with no boxes that the analysis does not take (the stylesheets are passed as css). In the head they are
  // left out; in the body each is replaced by an empty <template>, so :nth-child and the sibling combinators count
  // what the browser counted. One the page's CSS renders (script { display: block }) would lose its box: Unknown.
  // An svg <title> is not one of them: it names its image.
  const removed = new Set([...pruned, ...root.querySelectorAll('script, style, link, noscript, template, meta:not(head > meta), base, title:not(head > title)'), ...(root.querySelector('head')?.children ?? [])].filter(e => e.namespaceURI === 'http://www.w3.org/1999/xhtml' || e.localName !== 'title').filter(e => !(e.parentElement?.localName === 'head' && ['meta', 'title'].includes(e.localName))));
  const kept = copy.map((e, i) => [e, i]).filter(([e]) => ![...removed].some(r => r === e || r.contains(e))).map(([, i]) => i);
  const placeholders = new Set();
  for (const e of removed) {
    if (e.parentElement?.localName === 'head') { e.remove(); continue; }
    if (!pruned.has(e) && isPruned(e)) continue;
    if (pruned.has(e)) { const placeholder = out.createElement('template'); placeholders.add(placeholder); e.replaceWith(placeholder); continue; }
    const display = getComputedStyle(live[indexOf.get(e)]).display;
    if (display !== 'none') problems.push(`${label(e)} renders a box (display: ${display}), which the snapshot replaces by an empty template`);
    const placeholder = out.createElement('template');
    placeholders.add(placeholder);
    e.replaceWith(placeholder);
  }
  out.replaceChild(root, out.documentElement);

  // Every selector is matched in the page and in the snapshot (as its document's root, so :root holds): one whose
  // matches among the kept elements differ (script + .a, input[value=typed] after a written-back value) is Unknown.
  // A pseudo-element counts as its element (:is(*) stands in for it, so a bare ::before stays a selector), and the
  // states a user brings about (hover, focus, target) are left to the analysis, which takes them as states.
  const after = [root, ...root.querySelectorAll('*')].filter(e => !placeholders.has(e));
  for (const selector of selectors) {
    const plain = selector.replace(/::[\w-]+(?:\([^)]*\))?|:(?:before|after|first-line|first-letter)(?![\w-])|:(?:hover|active|focus-visible|focus-within|focus|target-within|target|visited)(?![\w-])/g, ':is(*)');
    let same;
    try { same = kept.every((i, k) => live[i].matches(plain) === after[k].matches(plain)); }
    catch { problems.push(`the selector ${selector} cannot be matched to check that the snapshot matches it as the page does`); continue; }
    if (!same) problems.push(`the selector ${selector} matches other elements in the snapshot than in the page (scripts, styles and links replaced by empty templates, form state written back as attributes)`);
  }
  const html = `<!doctype html>${root.outerHTML}`;
  // Where the body's content is in html, from the DOM: a <body> written in a comment or an attribute is text.
  // Serialization is per node, so the children before the body serialize alone as they do in place.
  let body = null;
  const bodyEl = [...root.children].find(e => e.localName === 'body');
  if (bodyEl) {
    const prefix = root.cloneNode(false);
    for (const n of root.childNodes) { if (n === bodyEl) break; prefix.append(n.cloneNode(true)); }
    const open = (e, inner) => e.outerHTML.length - inner.length - `</${e.localName}>`.length;
    const inner = bodyEl.innerHTML, tag = '<!doctype html>'.length + open(root, root.innerHTML) + prefix.innerHTML.length, start = tag + open(bodyEl, inner);
    body = {tag, start, end: start + inner.length};
  }

  // Loaded images' natural sizes by the src as written (the analysis's images option), at most 1024 (its bound). Only
  // an img with a plain src: through srcset or picture, naturalWidth is divided by the chosen candidate's density, not
  // the file's size. A src read at two sizes, and an image past the bound, is a problem.
  // Every src's sizes are gathered first and the bound applied after, so a conflict is seen past the bound too.
  const sizes = new Map(), conflicting = new Set();
  for (const img of document.images) {
    const src = img.getAttribute('src');
    if (src === null || img.hasAttribute('srcset') || img.parentElement?.localName === 'picture' || !img.complete || !(img.naturalWidth > 0) || !(img.naturalHeight > 0)) continue;
    const size = {width: img.naturalWidth, height: img.naturalHeight}, seen = sizes.get(src);
    if (!seen) sizes.set(src, size);
    else if (seen.width !== size.width || seen.height !== size.height) conflicting.add(src);
  }
  for (const src of conflicting) { sizes.delete(src); problems.push(`the image ${src} is loaded at two natural sizes, so its file is not known`); }
  const images = Object.fromEntries([...sizes].slice(0, 1024)), past = sizes.size - Object.keys(images).length;
  if (past) problems.push(`${past} loaded image${past > 1 ? 's' : ''} past the images option's bound of 1024`);

  // A sheet whose rules equal what its source text parses to is passed as that text: the CSSOM drops the declarations
  // the browser rejects, and the analysis reports those as mistakes. A sheet a script changed (CSS-in-JS inserting
  // rules), with an @import, or whose text cannot be had, is passed as the rules saved above.
  async function text(entry) {
    let source;
    if (!entry.imports) {
      let own = entry.own;
      if (own === undefined && entry.href) try { const response = await fetch(entry.href); if (response.ok) own = await response.text(); } catch {}
      if (own !== undefined) {
        const probe = new CSSStyleSheet();
        try { probe.replaceSync(own); if (rulesText(probe.cssRules) === entry.rules) source = own; } catch {}
      }
    }
    let body = source;
    if (body === undefined) {
      const parts = [];
      for (const part of entry.parts) {
        if (typeof part === 'string') { parts.push(part); continue; }
        let inner = await text(part.target);
        if (part.layer !== null) inner = `@layer${part.layer ? ` ${part.layer}` : ''}{\n${inner}\n}`;
        if (part.media && part.media !== 'all') inner = `@media ${part.media}{\n${inner}\n}`;
        // supportsText is the condition without supports()' parentheses (display: grid): wrapped again.
        if (part.supports) inner = `@supports (${part.supports}){\n${inner}\n}`;
        parts.push(inner);
      }
      body = parts.join('\n');
    }
    sheets.push({origin: entry.origin, ...(entry.href ? {href: entry.href} : {}), ...(entry.media && entry.media !== 'all' ? {media: entry.media} : {}), text: source === undefined ? 'cssom' : 'source'});
    return body;
  }
  const css = [];
  for (const entry of saved) {
    const body = await text(entry);
    css.push(entry.media && entry.media !== 'all' ? `@media ${entry.media}{\n${body}\n}` : body);
  }
  return {html, body, css: css.join('\n'), sheets, images, problems};
}

export {testWidths, witnessWidths} from './widths.mjs';
export {checkContracts, clickable, contains, noHorizontalScroll, noOverlap} from './contracts.mjs';
