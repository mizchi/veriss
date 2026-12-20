// Screenshots and measurements of the built app (Chromium only), for checking INTENT.md claim by claim.
//   pnpm run build && node visual/shoot.mjs [--app dist] [--out visual/out]
// Serves the built files itself (no dev server), writes one PNG per width and state, and prints a JSON of the
// measurements each claim is judged on (visual/out/measure.json). The claims are judged in REPORT.md, not here:
// this script measures, a person (or agent) reads the screenshots.
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {join, extname, resolve} from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const here = fileURLToPath(new URL('..', import.meta.url));
const app = resolve(here, arg('--app', 'dist')), out = resolve(here, arg('--out', 'visual/out'));
await mkdir(out, {recursive: true});

const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css'};
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname, file = path === '/' ? '/index.html' : path;
  try { const body = await readFile(join(app, file)); res.writeHead(200, {'content-type': types[extname(file)] ?? 'application/octet-stream'}); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

// Everything a claim is judged on, read from the rendered page.
const measure = () => {
  const r = el => { if (!el) return null; const b = el.getBoundingClientRect(); return {x: +b.x.toFixed(2), y: +b.y.toFixed(2), w: +b.width.toFixed(2), h: +b.height.toFixed(2)}; };
  const q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
  const cs = (el, ...props) => el ? Object.fromEntries(props.map(p => [p, getComputedStyle(el)[p]])) : null;
  const header = q('header'), h1 = q('header h1'), badge = q('header [role=status]');
  const label = q('form label'), input = q('form input'), add = q('form button');
  const tabs = qa('[role=group] button');
  const cards = qa('ul[role=list] > li > article');
  const empty = q('.empty');
  return {
    viewport: innerWidth, scrollWidth: document.documentElement.scrollWidth,
    header: {box: r(header), title: r(h1), badge: r(badge), badgeScrollWidth: badge?.scrollWidth, badgeClientWidth: badge?.clientWidth, badgeName: badge?.getAttribute('aria-label'), badgeText: badge?.textContent},
    form: {label: r(label), labelText: label?.textContent, input: r(input), add: r(add), form: r(q('form'))},
    tabs: tabs.map(t => ({text: t.textContent, box: r(t), pressed: t.getAttribute('aria-pressed'), bg: getComputedStyle(t).backgroundColor, focused: t === document.activeElement, outline: cs(t, 'outlineStyle', 'outlineWidth', 'outlineColor')})),
    main: r(q('main')),
    list: {tag: q('ul[role=list]')?.tagName, columns: q('ul[role=list]') ? getComputedStyle(q('ul[role=list]')).gridTemplateColumns : null, gap: q('ul[role=list]') ? getComputedStyle(q('ul[role=list]')).gap : null, box: r(q('ul[role=list]'))},
    cards: cards.map(c => {
      const t = c.querySelector('h2'), a = c.querySelector('p'), b = c.querySelector('button');
      return {box: r(c), read: c.classList.contains('read'), title: {box: r(t), text: t.textContent, lines: Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight)), clipped: t.scrollHeight > t.clientHeight + 1, color: getComputedStyle(t).color},
        author: {box: r(a), clipped: a.scrollWidth > a.clientWidth, textOverflow: getComputedStyle(a).textOverflow, color: getComputedStyle(a).color},
        bg: getComputedStyle(c).backgroundColor, tags: [...c.querySelectorAll('li')].map(r), button: {box: r(b), text: b.textContent, tag: b.tagName}};
    }),
    empty: empty ? {box: r(empty), text: empty.textContent.trim()} : null,
  };
};

// Scoped CSS: the same class name in different components gets only its own component's declarations.
const scoped = () => {
  const pick = (el, ...props) => el ? {class: el.className, ...Object.fromEntries(props.map(p => [p, getComputedStyle(el)[p]]))} : null;
  return {
    title: {AppHeader: pick(document.querySelector('header .title'), 'fontSize', 'color', 'lineHeight'), BookCard: pick(document.querySelector('article .title'), 'fontSize', 'color', 'lineHeight'), EmptyState: pick(document.querySelector('.empty .title'), 'fontSize', 'color', 'lineHeight')},
    button: {AddForm: pick(document.querySelector('form .button'), 'backgroundColor', 'color', 'paddingLeft'), BookCard: pick(document.querySelector('article .button'), 'backgroundColor', 'color', 'paddingLeft')},
  };
};

// The author rules Chromium matched to each element that shares a class name with another component's element: every
// one must carry that element's own Svelte hash (.svelte-xxxx), or come from the page CSS (no hash, no shared class).
const matchedRules = async page => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const {root} = await cdp.send('DOM.getDocument', {depth: -1});
  const out = {};
  for (const [name, selector] of Object.entries({'AppHeader .title': 'header .title', 'BookCard .title': 'article .title', 'EmptyState .title': '.empty .title', 'AddForm .button': 'form .button', 'BookCard .button': 'article .button'})) {
    const {nodeId} = await cdp.send('DOM.querySelector', {nodeId: root.nodeId, selector});
    if (!nodeId) continue;
    const {attributes} = await cdp.send('DOM.getAttributes', {nodeId});
    const own = attributes[attributes.indexOf('class') + 1].match(/svelte-[a-z0-9]+/)?.[0];
    const {matchedCSSRules} = await cdp.send('CSS.getMatchedStylesForNode', {nodeId});
    const rules = matchedCSSRules.filter(m => m.rule.origin === 'regular').map(m => m.rule.selectorList.selectors[m.matchingSelectors[0]].text);
    out[name] = {own, rules, foreign: rules.filter(r => /\.(title|button)\b/.test(r) && !r.includes(own))};
  }
  await cdp.detach();
  return out;
};

const browser = await chromium.launch();
const results = {};
const shoot = async (name, width, {query = '', act} = {}) => {
  const page = await browser.newPage({viewport: {width, height: 900}});
  await page.goto(base + query);
  await page.waitForSelector('main');
  if (act) await act(page);
  await page.screenshot({path: join(out, `${name}-${width}.png`), fullPage: true});
  results[`${name}-${width}`] = await page.evaluate(measure);
  if (name === 'default' || name === 'empty') { results[`${name}-${width}`].scoped = await page.evaluate(scoped); results[`${name}-${width}`].matchedRules = await matchedRules(page); }
  await page.close();
};
for (const width of [320, 479, 480, 639, 640, 768, 1023, 1024, 1280]) await shoot('default', width);
for (const width of [320, 768, 1280]) {
  await shoot('empty', width, {query: '?state=empty'});
  await shoot('long', width, {query: '?state=long'});
  // The filter with no items: no book is read, then the Read tab.
  await shoot('read-empty', width, {query: '?state=unread-only', act: page => page.getByRole('button', {name: 'Read', exact: true}).click()});
  await shoot('focus', width, {act: async page => { for (let i = 0; i < 4; i++) await page.keyboard.press('Tab'); }});
}
// Claim 7 by the accessibility tree: the badge's name, the list and its items, the buttons.
{
  const page = await browser.newPage({viewport: {width: 768, height: 900}});
  await page.goto(base); await page.waitForSelector('main');
  results.semantics = {
    badge: await page.getByRole('status', {name: '3 unread'}).count(),
    lists: await page.getByRole('list').count(), items: await page.getByRole('listitem').count(),
    toggles: await page.getByRole('button', {name: /^Mark (un)?read$/}).count(), tabs: await page.getByRole('button', {pressed: true}).count(),
    input: await page.getByLabel('Title').count(),
    aria: await page.locator('main').ariaSnapshot(),
  };
  await page.close();
}
await writeFile(join(out, 'measure.json'), JSON.stringify(results, null, 1));
await browser.close();
server.close();
console.log(`${Object.keys(results).length} shots in ${out}`);
