// The Playwright adapter: analyse a page as it stands after its scripts ran. The page's DOM and stylesheets are taken
// out of the browser as one HTML document and one stylesheet, and handed to the same static analysis as analyzeHTML.
// What the snapshot cannot carry over (a stylesheet the page may not read, shadow trees, the top layer, leaving out
// a script that a selector counts) is reported as Unknown, never dropped silently.
import {htmlBoxTree} from 'veriss/html';
import {analyzeInput} from 'veriss/src/analyze.mjs';

/** The live page as {html, css, sheets, problems}; see index.d.mts. */
export function snapshotPage(page) {
  return page.evaluate(capture);
}

/** analyzeHTML over the live page: options are analyzeHTML's, without css (the page's stylesheets are the css). */
export async function analyzePage(page, options) {
  if (!options || Object.hasOwn(options, 'css')) throw new TypeError('analyzePage reads the css from the page: leave out the css option');
  const snapshot = await snapshotPage(page);
  const {tree, diagnostics} = htmlBoxTree(snapshot.html);
  const problems = snapshot.problems.map(message => ({code: 'U_ADAPTER_PAGE', severity: 'unknown', message}));
  const images = {...snapshot.images, ...options.images};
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
  const open = /<body\b[^>]*>/.exec(snapshot.html), close = snapshot.html.lastIndexOf('</body>');
  const before = snapshot.html.slice(0, open.index + open[0].length), after = snapshot.html.slice(close);
  const images = {...snapshot.images, ...options.images};
  return analyzeStates(
    {states: [{html: snapshot.html.slice(before.length, close), choices: {}}], css: snapshot.css, unknowns: snapshot.problems.map(message => ({code: 'U_ADAPTER_PAGE', message}))},
    {...options, page: body => before + body + after, ...(Object.keys(images).length ? {images} : {})});
}

// Runs in the page (serialized by page.evaluate): it may use nothing from this module.
async function capture() {
  const problems = [], sheets = [], css = [];
  const rulesText = rules => [...rules].map(r => r.cssText).join('\n');

  // Stylesheets, in cascade order (the document's, then the adopted ones). A sheet whose rules equal what its source
  // text parses to is passed as that text: the CSSOM drops the declarations the browser rejects, and the analysis
  // reports those as mistakes. A sheet a script changed (CSS-in-JS inserting rules) is passed as its rules' text.
  async function sourceText(sheet) {
    let text;
    if (sheet.ownerNode?.localName === 'style') text = sheet.ownerNode.textContent;
    else if (sheet.href) try { const response = await fetch(sheet.href); if (response.ok) text = await response.text(); } catch {}
    if (text === undefined) return undefined;
    const probe = new CSSStyleSheet();
    // replaceSync leaves out @import, so a sheet with one is compared unequal and passed as its rules' text.
    try { probe.replaceSync(text); } catch { return undefined; }
    return rulesText(probe.cssRules) === rulesText(sheet.cssRules) ? text : undefined;
  }
  const readable = [];
  const unreadable = sheet => problems.push(`the stylesheet ${sheet.href ?? '(inline)'} cannot be read from the page (another origin without CORS)`);
  // A sheet's text with its @import targets inlined where they stand (each inside its supports, media and layer
  // conditions), so their rules keep their place in the cascade. A sheet with an @import is passed as its rules' text.
  async function sheetText(sheet, origin) {
    try { void sheet.cssRules; } catch { unreadable(sheet); return null; }
    readable.push(sheet);
    const imports = [...sheet.cssRules].some(r => r instanceof CSSImportRule);
    const source = imports ? undefined : await sourceText(sheet);
    let text = source;
    if (text === undefined) {
      const parts = [];
      for (const rule of sheet.cssRules) {
        if (!(rule instanceof CSSImportRule)) { parts.push(rule.cssText); continue; }
        // A target that failed to load has no rules, as in the browser.
        if (!rule.styleSheet) continue;
        let inner = await sheetText(rule.styleSheet, 'import');
        if (inner === null) continue;
        if (rule.layerName !== null) inner = `@layer${rule.layerName ? ` ${rule.layerName}` : ''}{\n${inner}\n}`;
        if (rule.media.mediaText && rule.media.mediaText !== 'all') inner = `@media ${rule.media.mediaText}{\n${inner}\n}`;
        if (rule.supportsText) inner = `@supports ${rule.supportsText}{\n${inner}\n}`;
        parts.push(inner);
      }
      text = parts.join('\n');
    }
    sheets.push({origin, ...(sheet.href ? {href: sheet.href} : {}), ...(sheet.media.mediaText && sheet.media.mediaText !== 'all' ? {media: sheet.media.mediaText} : {}), text: source === undefined ? 'cssom' : 'source'});
    return text;
  }
  for (const [sheet, origin] of [...[...document.styleSheets].map(s => [s, s.href ? 'link' : 'style']), ...document.adoptedStyleSheets.map(s => [s, 'adopted'])]) {
    if (sheet.disabled) continue;
    const text = await sheetText(sheet, origin), media = sheet.media.mediaText;
    if (text !== null) css.push(media && media !== 'all' ? `@media ${media}{\n${text}\n}` : text);
  }

  // The document, with what the live elements hold outside their attributes written back as attributes.
  const out = document.implementation.createHTMLDocument('');
  const root = out.importNode(document.documentElement, true);
  const live = [document.documentElement, ...document.documentElement.querySelectorAll('*')], copy = [root, ...root.querySelectorAll('*')];
  const label = e => `${e.localName}${e.id ? `#${e.id}` : ''}${[...e.classList].map(c => `.${c}`).join('')}`;
  live.forEach((e, i) => {
    const c = copy[i];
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
  // what the browser counted. A type or attribute selector can still match differently (script + .a), so every
  // selector is matched before and after, and a selector whose matches among the kept elements differ is Unknown.
  const before = root.cloneNode(true), beforeAll = [before, ...before.querySelectorAll('*')];
  const removed = new Set([...root.querySelectorAll('script, style, link, noscript, template, meta:not(head > meta), base, title:not(head > title)'), ...(root.querySelector('head')?.children ?? [])].filter(e => e.namespaceURI === 'http://www.w3.org/1999/xhtml' || e.localName !== 'title').filter(e => !(e.parentElement?.localName === 'head' && ['meta', 'title'].includes(e.localName))));
  const kept = copy.map((e, i) => [e, i]).filter(([e]) => ![...removed].some(r => r === e || r.contains(e))).map(([, i]) => i);
  const placeholders = new Set();
  for (const e of removed) {
    if (e.parentElement?.localName === 'head') { e.remove(); continue; }
    const placeholder = out.createElement('template');
    placeholders.add(placeholder);
    e.replaceWith(placeholder);
  }
  if (removed.size) {
    const after = [root, ...root.querySelectorAll('*')].filter(e => !placeholders.has(e));
    const selectors = new Set();
    (function collect(rules) { for (const r of rules) { if (r.selectorText) selectors.add(r.selectorText); if (r.cssRules) collect(r.cssRules); if (r.styleSheet) try { collect(r.styleSheet.cssRules); } catch {} } })(readable.flatMap(s => [...s.cssRules]));
    for (const selector of selectors) {
      // Pseudo-elements are boxes of their element: the element's match is what counts. :is(*) stands in for one, so a
      // bare ::before (in *, ::before, ::after) stays a selector.
      const plain = selector.replace(/::[\w-]+(?:\([^)]*\))?|:(?:before|after|first-line|first-letter)\b/g, ':is(*)');
      let same;
      try {
        const test = e => e.matches(plain);
        same = kept.every((i, k) => test(beforeAll[i]) === test(after[k]));
      } catch { problems.push(`the selector ${selector} cannot be matched to check what leaving out the page's scripts and styles changes`); continue; }
      if (!same) problems.push(`the selector ${selector} matches other elements once the page's scripts, styles and links are replaced by empty templates`);
    }
  }
  // Loaded images' natural sizes by the src as written (the analysis's images option): an img with a srcset, or in a
  // picture, by the candidate the browser chose. At most 1024 (the option's bound).
  const images = {};
  const resolved = url => { try { return new URL(url, document.baseURI).href; } catch { return null; } };
  const put = (key, img) => { if (key && !Object.hasOwn(images, key) && Object.keys(images).length < 1024) images[key] = {width: img.naturalWidth, height: img.naturalHeight}; };
  for (const img of document.images) {
    if (!img.complete || !(img.naturalWidth > 0) || !(img.naturalHeight > 0)) continue;
    const src = img.getAttribute('src'), picture = img.parentElement?.localName === 'picture';
    if (src !== null && !img.getAttribute('srcset') && !picture) { put(src, img); continue; }
    const lists = [img.getAttribute('srcset'), ...(picture ? [...img.parentElement.querySelectorAll('source')].map(s => s.getAttribute('srcset')) : [])];
    for (const list of lists) for (const candidate of String(list ?? '').split(',')) { const url = candidate.trim().split(/\s+/)[0]; if (url && resolved(url) === img.currentSrc) put(url, img); }
    if (src !== null && resolved(src) === img.currentSrc) put(src, img);
  }
  return {html: `<!doctype html>${root.outerHTML}`, css: css.join('\n'), sheets, images, problems};
}
