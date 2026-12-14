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
  const label = e => `${e.localName}${e.id ? `#${e.id}` : ''}${[...e.classList].map(c => `.${c}`).join('')}`;
  // Everything is read in this one task, with no await in between, so the CSS and the HTML are of one moment. Only
  // the source texts of linked sheets are fetched afterwards, and they are compared with the rules saved here.

  // The rendering mode: the analysis assumes standards mode (as analyzeHTML's checkDoctype). Quirks mode is
  // compatMode BackCompat; limited-quirks mode is the doctypes HTML §13.2.6.2 lists, which compatMode does not tell.
  const doctype = document.doctype;
  const limitedQuirks = doctype && (/^-\/\/W3C\/\/DTD XHTML 1\.0 (?:Frameset|Transitional)\/\//i.test(doctype.publicId)
    || (doctype.systemId && /^-\/\/W3C\/\/DTD HTML 4\.01 (?:Frameset|Transitional)\/\//i.test(doctype.publicId)));
  if (document.compatMode === 'BackCompat' || limitedQuirks)
    problems.push(`the page is rendered in ${limitedQuirks ? 'limited-quirks' : 'quirks'} mode (${doctype ? 'its doctype' : 'no doctype'}), and the analysis assumes standards mode`);

  // Stylesheets, in cascade order (the document's, then the adopted ones), as their rules stand now.
  const saved = [], selectors = new Set();
  const collect = rules => { for (const r of rules) { if (r.selectorText) selectors.add(r.selectorText); if (r.cssRules) collect(r.cssRules); } };
  for (const [sheet, origin] of [...[...document.styleSheets].map(s => [s, s.href ? 'link' : 'style']), ...document.adoptedStyleSheets.map(s => [s, 'adopted'])]) {
    if (sheet.disabled) continue;
    let rules;
    try { rules = [...sheet.cssRules]; } catch { problems.push(`the stylesheet ${sheet.href ?? '(inline)'} cannot be read from the page (another origin without CORS)`); continue; }
    collect(rules);
    saved.push({origin, href: sheet.href, media: sheet.media.mediaText, rules: rulesText(rules), own: sheet.ownerNode?.localName === 'style' ? sheet.ownerNode.textContent : undefined});
  }

  // The document, with what the live elements hold outside their attributes written back as attributes.
  const out = document.implementation.createHTMLDocument('');
  const root = out.importNode(document.documentElement, true);
  const live = [document.documentElement, ...document.documentElement.querySelectorAll('*')], copy = [root, ...root.querySelectorAll('*')];
  const indexOf = new Map(copy.map((e, i) => [e, i]));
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
  // what the browser counted. One the page's CSS renders (script { display: block }) would lose its box: Unknown.
  const removed = new Set([...root.querySelectorAll('script, style, link, noscript, template, meta:not(head > meta), base, title:not(head > title)'), ...(root.querySelector('head')?.children ?? [])].filter(e => !(e.parentElement?.localName === 'head' && ['meta', 'title'].includes(e.localName))));
  const kept = copy.map((e, i) => [e, i]).filter(([e]) => ![...removed].some(r => r === e || r.contains(e))).map(([, i]) => i);
  const placeholders = new Set();
  for (const e of removed) {
    if (e.parentElement?.localName === 'head') { e.remove(); continue; }
    const display = getComputedStyle(live[indexOf.get(e)]).display;
    if (display !== 'none') problems.push(`${label(e)} renders a box (display: ${display}), which the snapshot replaces by an empty template`);
    const placeholder = out.createElement('template');
    placeholders.add(placeholder);
    e.replaceWith(placeholder);
  }
  out.replaceChild(root, out.documentElement);

  // Every selector is matched in the page and in the snapshot (as its document's root, so :root holds): one whose
  // matches among the kept elements differ (script + .a, input[value=typed] after a written-back value) is Unknown.
  // A pseudo-element counts as its element, and the states a user brings about (hover, focus, target) are left to the
  // analysis, which takes them as states: each becomes :is(*) on both sides.
  const after = [root, ...root.querySelectorAll('*')].filter(e => !placeholders.has(e));
  for (const selector of selectors) {
    const plain = selector.replace(/::[\w-]+(?:\([^)]*\))?|:(?:before|after|first-line|first-letter)(?![\w-])|:(?:hover|active|focus-visible|focus-within|focus|target-within|target|visited)(?![\w-])/g, ':is(*)');
    let same;
    try { same = kept.every((i, k) => live[i].matches(plain) === after[k].matches(plain)); }
    catch { problems.push(`the selector ${selector} cannot be matched to check that the snapshot matches it as the page does`); continue; }
    if (!same) problems.push(`the selector ${selector} matches other elements in the snapshot than in the page (scripts, styles and links replaced by empty templates, form state written back as attributes)`);
  }
  const html = `<!doctype html>${root.outerHTML}`;

  // A sheet whose rules equal what its source text parses to is passed as that text: the CSSOM drops the declarations
  // the browser rejects, and the analysis reports those as mistakes. A sheet a script changed (CSS-in-JS inserting
  // rules), or whose text cannot be had, is passed as the rules saved above.
  for (const entry of saved) {
    let text = entry.own;
    if (text === undefined && entry.href) try { const response = await fetch(entry.href); if (response.ok) text = await response.text(); } catch {}
    let source;
    if (text !== undefined) {
      const probe = new CSSStyleSheet();
      // replaceSync leaves out @import, so a sheet with one is compared unequal and passed as its rules' text.
      try { probe.replaceSync(text); if (rulesText(probe.cssRules) === entry.rules) source = text; } catch {}
    }
    const body = source ?? entry.rules, media = entry.media && entry.media !== 'all' ? entry.media : undefined;
    css.push(media ? `@media ${media}{\n${body}\n}` : body);
    sheets.push({origin: entry.origin, ...(entry.href ? {href: entry.href} : {}), ...(media ? {media} : {}), text: source === undefined ? 'cssom' : 'source'});
  }
  return {html, css: css.join('\n'), sheets, problems};
}
