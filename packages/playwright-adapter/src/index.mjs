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
  return analyzeInput(tree, {...options, css: snapshot.css}, [...diagnostics, ...problems]);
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
  for (const [sheet, origin] of [...[...document.styleSheets].map(s => [s, s.href ? 'link' : 'style']), ...document.adoptedStyleSheets.map(s => [s, 'adopted'])]) {
    if (sheet.disabled) continue;
    try { void sheet.cssRules; } catch { problems.push(`the stylesheet ${sheet.href ?? '(inline)'} cannot be read from the page (another origin without CORS)`); continue; }
    readable.push(sheet);
    const source = await sourceText(sheet);
    const text = source ?? rulesText(sheet.cssRules), media = sheet.media.mediaText;
    css.push(media && media !== 'all' ? `@media ${media}{\n${text}\n}` : text);
    sheets.push({origin, ...(sheet.href ? {href: sheet.href} : {}), ...(media && media !== 'all' ? {media} : {}), text: source === undefined ? 'cssom' : 'source'});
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
    else if (e.localName === 'option') e.selected ? c.setAttribute('selected', '') : c.removeAttribute('selected');
  });
  if (document.fullscreenElement) problems.push(`${label(document.fullscreenElement)} is shown full screen, which the analysis does not model`);

  // Elements with no boxes that the analysis does not take (the stylesheets are passed as css). In the head they are
  // left out; in the body each is replaced by an empty <template>, so :nth-child and the sibling combinators count
  // what the browser counted. A type or attribute selector can still match differently (script + .a), so every
  // selector is matched before and after, and a selector whose matches among the kept elements differ is Unknown.
  const before = root.cloneNode(true), beforeAll = [before, ...before.querySelectorAll('*')];
  const removed = new Set([...root.querySelectorAll('script, style, link, noscript, template, meta:not(head > meta), base, title:not(head > title)'), ...(root.querySelector('head')?.children ?? [])].filter(e => !(e.parentElement?.localName === 'head' && ['meta', 'title'].includes(e.localName))));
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
    (function collect(rules) { for (const r of rules) { if (r.selectorText) selectors.add(r.selectorText); if (r.cssRules) collect(r.cssRules); } })(readable.flatMap(s => [...s.cssRules]));
    for (const selector of selectors) {
      // Pseudo-elements are boxes of their element: the element's match is what counts.
      const plain = selector.replace(/::[\w-]+(?:\([^)]*\))?|:(?:before|after|first-line|first-letter)\b/g, '');
      let same;
      try {
        const test = e => e.matches(plain.trim() ? plain : '*');
        same = kept.every((i, k) => test(beforeAll[i]) === test(after[k]));
      } catch { problems.push(`the selector ${selector} cannot be matched to check what leaving out the page's scripts and styles changes`); continue; }
      if (!same) problems.push(`the selector ${selector} matches other elements once the page's scripts, styles and links are replaced by empty templates`);
    }
  }
  return {html: `<!doctype html>${root.outerHTML}`, css: css.join('\n'), sheets, problems};
}
