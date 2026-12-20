// The rendered app against INTENT.md, in Chromium: `pnpm build && node visual.mjs [outDir]`.
// Serves dist/, measures each claim at 320, 768 and 1280 px wide (and the states the claims name), checks that the
// class names several components share (.title, .row, .button) get only their own component's declarations, writes
// screenshots to outDir (default shots/) and prints one JSON object of measurements and verdicts. Exit 1 when a claim
// that can be measured does not hold.
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile, mkdir} from 'node:fs/promises';
import {extname, join} from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('./dist/', import.meta.url));
const out = process.argv[2] ?? fileURLToPath(new URL('./screenshots/', import.meta.url));
const shoot = !process.argv.includes('--no-shots');
await mkdir(out, {recursive: true});
const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css'};
const server = createServer(async (req, res) => {
  const path = join(dist, req.url === '/' ? 'index.html' : req.url.split('?')[0]);
  try { res.writeHead(200, {'content-type': types[extname(path)] ?? 'application/octet-stream'}); res.end(await readFile(path)); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
const results = {}, failures = [];
const check = (claim, width, ok, evidence) => {
  (results[claim] ??= []).push({width, ok, ...evidence});
  if (!ok) failures.push(`${claim} @${width}: ${JSON.stringify(evidence)}`);
};

// Everything measured in the page, in CSS px.
const measure = () => {
  const r = el => { const b = el.getBoundingClientRect(); return {x: b.x, y: b.y, w: b.width, h: b.height, right: b.right, bottom: b.bottom}; };
  const q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
  const lum = c => { const [R, G, B] = c.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * R + 0.7152 * G + 0.0722 * B; };
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const title = q('header h1'), badge = q('header .badge');
  const input = q('#add-title'), add = q('form button[type=submit]'), label = q('label[for=add-title]');
  const tabs = qa('[role=group] button');
  const cards = qa('main ul > li > article');
  const lineHeight = el => parseFloat(getComputedStyle(el).lineHeight);
  return {
    scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth,
    header: {title: r(title), badge: r(badge), badgeText: badge.textContent.trim(), badgeScroll: badge.scrollWidth, badgeClient: badge.clientWidth, badgeLines: Math.round((badge.clientHeight - parseFloat(getComputedStyle(badge).paddingTop) - parseFloat(getComputedStyle(badge).paddingBottom)) / lineHeight(badge) * 10) / 10},
    form: {label: label && r(label), labelVisible: !!label && label.offsetWidth > 0, input: r(input), add: r(add)},
    tabs: tabs.map(t => ({...r(t), text: t.textContent.trim(), pressed: t.getAttribute('aria-pressed'), bg: getComputedStyle(t).backgroundColor})),
    controls: r(q('.controls') ?? q('main > div')),
    main: r(q('main')),
    list: q('main ul') ? {tag: q('main ul').tagName, items: qa('main ul > li').length, gap: getComputedStyle(q('main ul')).rowGap, colGap: getComputedStyle(q('main ul')).columnGap, columns: getComputedStyle(q('main ul')).gridTemplateColumns.split(' ').length, box: r(q('main ul'))} : null,
    cards: cards.map(c => {
      const t = c.querySelector('h2'), a = c.querySelector('p'), b = c.querySelector('button');
      const cs = getComputedStyle(c), ts = getComputedStyle(t);
      return {...r(c), read: c.classList.contains('read'), title: t.textContent.trim().slice(0, 30), titleLines: Math.round(t.getBoundingClientRect().height / lineHeight(t) * 10) / 10, titleOverflowHidden: ts.overflow, titleClamp: ts.webkitLineClamp,
        titleScrollW: t.scrollWidth, titleClientW: t.clientWidth,
        author: {h: a.getBoundingClientRect().height, lh: lineHeight(a), ellipsis: getComputedStyle(a).textOverflow, nowrap: getComputedStyle(a).whiteSpace},
        button: {...r(b), text: b.textContent.trim(), tag: b.tagName},
        contrastTitle: contrast(ts.color, cs.backgroundColor), contrastAuthor: contrast(getComputedStyle(a).color, cs.backgroundColor), contrastButton: contrast(getComputedStyle(b).color, getComputedStyle(b).backgroundColor), bg: cs.backgroundColor};
    }),
    empty: q('main section') ? {...r(q('main section')), text: q('main section').textContent.trim().replace(/\s+/g, ' '), textAlign: getComputedStyle(q('main section')).textAlign} : null,
    focus: document.activeElement ? {tag: document.activeElement.tagName, text: document.activeElement.textContent.trim(), outline: getComputedStyle(document.activeElement).outlineStyle + ' ' + getComputedStyle(document.activeElement).outlineWidth, focusVisible: document.activeElement.matches(':focus-visible')} : null,
  };
};

// Scoped styles: the elements of each component that use a shared class name, and the declarations they get.
const collisions = () => {
  const own = el => [...el.attributes].map(a => a.name).filter(n => n.startsWith('data-v-'));
  const pick = (el, props) => Object.fromEntries(props.map(p => [p, getComputedStyle(el)[p]]));
  const at = (sel, props) => { const el = document.querySelector(sel); return el && {scope: own(el), ...pick(el, props)}; };
  return {
    '.title': {AppHeader: at('header .title', ['fontSize', 'lineHeight', 'fontWeight', 'flexGrow', 'textTransform', 'color']), BookCard: at('article:not(.read) .title', ['fontSize', 'lineHeight', 'fontWeight', 'webkitLineClamp', 'textTransform', 'color']), EmptyState: at('section .title', ['fontSize', 'lineHeight', 'fontWeight', 'textTransform', 'color'])},
    '.row': {AppHeader: at('header.row', ['display', 'justifyContent', 'marginTop']), AddForm: at('form .row', ['display', 'gridTemplateColumns', 'marginTop']), BookCard: at('article .row', ['display', 'marginTop', 'paddingTop']), EmptyState: at('section .row', ['display', 'color', 'marginTop'])},
    '.button': {AddForm: at('form .button', ['backgroundColor', 'color', 'width']), BookCard: at('article .button', ['backgroundColor', 'color', 'width']), EmptyState: at('section .button', ['backgroundColor', 'color', 'width', 'marginLeft'])},
    // A parent's scoped rule on the class it writes on a child's tag: BookList's .card styles BookCard's root.
    '.card (BookList on BookCard root)': at('li > article.card', ['minWidth', 'alignSelf']) && {scopes: own(document.querySelector('li > article.card')), ...pick(document.querySelector('li > article.card'), ['minWidth', 'alignSelf'])},
  };
};

for (const width of [320, 768, 1280]) {
  const page = await browser.newPage({viewport: {width, height: 900}});
  await page.goto(url);
  const m = await page.evaluate(measure);
  // 6. no horizontal overflow (and the long URL title does not widen its card)
  check('6 no horizontal overflow', width, m.scrollWidth <= m.clientWidth, {scrollWidth: m.scrollWidth, clientWidth: m.clientWidth});
  const long = m.cards.find(c => c.title.startsWith('https://'));
  const widths = [...new Set(m.cards.map(c => Math.round(c.w)))];
  check('6 long title does not widen its card', width, long && widths.length === 1 && long.titleScrollW <= long.titleClientW, {cardWidths: widths, long: long && {w: long.w, scrollW: long.titleScrollW, clientW: long.titleClientW, lines: long.titleLines}});
  // 1. header on one line, badge not shrunk
  const h = m.header;
  check('1 header one line, badge right, not shrunk', width, Math.abs((h.title.y + h.title.h / 2) - (h.badge.y + h.badge.h / 2)) < 2 && h.badge.x > h.title.x && h.badgeScroll <= h.badgeClient && h.badgeLines <= 1.1 && h.badge.right <= m.main.right + 0.5, {title: h.title, badge: h.badge, badgeLines: h.badgeLines});
  // 2. form layout
  const f = m.form, sameRow = Math.abs(f.input.y - f.add.y) < 1;
  check('2 form: label, input >= 160px, button row from 480 / full width below', width, f.labelVisible && f.input.w >= 160 && (width >= 480 ? sameRow && f.add.x > f.input.right : !sameRow && f.add.y > f.input.bottom && Math.abs(f.add.w - f.input.w) < 1), {input: f.input, add: f.add});
  // 3. tabs: one row, equal widths, active filled
  const t = m.tabs, active = t.filter(x => x.pressed === 'true');
  check('3 tabs one row, equal widths, active filled', width, t.length === 3 && new Set(t.map(x => Math.round(x.y))).size === 1 && Math.max(...t.map(x => x.w)) - Math.min(...t.map(x => x.w)) < 1 && active.length === 1 && active[0].bg !== t.find(x => x.pressed === 'false').bg, {widths: t.map(x => x.w), active: active.map(x => x.text), bgs: t.map(x => x.bg)});
  // 4. list grid, card anatomy, buttons aligned per row
  const cols = width >= 1024 ? 3 : width >= 640 ? 2 : 1;
  check('4 columns, gap 16, max 1080 centred', width, m.list.columns === cols && m.list.gap === '16px' && m.list.colGap === '16px' && m.main.w <= 1080 && Math.abs(m.main.x - (m.clientWidth - m.main.right)) < 1, {columns: m.list.columns, gap: m.list.gap, main: m.main});
  const rows = Object.values(Object.groupBy(m.cards, c => Math.round(c.y)));
  check('4 card buttons line up across a row', width, rows.every(r => new Set(r.map(c => Math.round(c.button.bottom))).size === 1 && r.every(c => Math.abs(c.bottom - c.button.bottom - 17) < 1)), {rows: rows.map(r => r.map(c => ({title: c.title, buttonBottom: c.button.bottom, cardBottom: c.bottom})))});
  check('4 title <= 2 lines with ellipsis, author one line', width, m.cards.every(c => c.titleLines <= 2.05 && c.titleClamp === '2' && c.author.h <= c.author.lh + 0.5 && c.author.ellipsis === 'ellipsis'), {cards: m.cards.map(c => ({title: c.title, lines: c.titleLines, authorH: c.author.h}))});
  const read = m.cards.find(c => c.read), unreadCard = m.cards.find(c => !c.read);
  check('4 read card dimmed and AA', width, read && read.bg !== unreadCard.bg && read.contrastTitle >= 4.5 && read.contrastAuthor >= 4.5 && read.contrastButton >= 4.5, {read: read && {bg: read.bg, title: read.contrastTitle, author: read.contrastAuthor, button: read.contrastButton, text: read.button.text}, unread: {bg: unreadCard.bg, button: unreadCard.button.text}});
  // 7. semantics
  const sem = await page.evaluate(() => ({ul: !!document.querySelector('main ul[role=list] > li > article'), buttons: [...document.querySelectorAll('main [role=group] > *, article .row > *, form .row > *:last-child')].every(e => e.tagName === 'BUTTON')}));
  const badgeName = (await page.locator('header .badge').ariaSnapshot()).trim();
  check('7 ul/li, buttons, badge name', width, sem.ul && sem.buttons && /: 3 unread$/.test(badgeName), {...sem, badge: badgeName});
  if (shoot) await page.screenshot({path: join(out, `${width}.png`), fullPage: true});
  if (width === 1280) results.collisions = await page.evaluate(collisions);

  // 5. empty state: mark the read card unread, then the Read filter; the controls stay where they were.
  const before = m.controls, firstCard = m.cards[0];
  await page.getByRole('button', {name: 'Mark unread'}).click();
  await page.getByRole('button', {name: 'Read', exact: true}).click();
  const e = await page.evaluate(measure);
  check('5 empty state centred where the first card was, no shift above', width, e.empty && !e.list && Math.abs(e.empty.y - firstCard.y) < 1 && e.empty.textAlign === 'center' && ['x', 'y', 'w', 'h'].every(k => Math.abs(e.controls[k] - before[k]) < 0.5), {empty: e.empty, firstCardY: firstCard.y, controlsBefore: before, controlsAfter: e.controls, scrollWidth: e.scrollWidth});
  check('6 no horizontal overflow', width, e.scrollWidth <= e.clientWidth, {state: 'empty', scrollWidth: e.scrollWidth});
  if (width === 1280) {
    results.collisions.EmptyState = await page.evaluate(collisions);
    // Each shared class name gets only its own component's declarations (scoped styles do not collide).
    const c = results.collisions, ce = c.EmptyState;
    const ink = 'rgb(31, 35, 40)';
    check('scoped: .title', width, c['.title'].AppHeader.fontSize === '24px' && c['.title'].BookCard.fontSize === '18px' && c['.title'].BookCard.webkitLineClamp === '2' && ce['.title'].EmptyState.fontSize === '18px' && ce['.title'].EmptyState.lineHeight === '24px'
      && [c['.title'].AppHeader, c['.title'].BookCard, ce['.title'].EmptyState].every(t => t.textTransform === 'none' && t.color === ink), {header: c['.title'].AppHeader, card: c['.title'].BookCard, empty: ce['.title'].EmptyState});
    check('scoped: .row', width, c['.row'].AppHeader.display === 'flex' && c['.row'].AddForm.display === 'grid' && c['.row'].BookCard.display === 'flex' && c['.row'].BookCard.marginTop !== '0px' && ce['.row'].EmptyState.display === 'block' && ce['.row'].EmptyState.marginTop === '0px', {});
    check('scoped: .button', width, c['.button'].AddForm.backgroundColor === 'rgb(31, 111, 235)' && c['.button'].BookCard.backgroundColor === 'rgb(255, 255, 255)' && c['.button'].BookCard.width !== '160px' && ce['.button'].EmptyState.width === '160px' && ce['.button'].EmptyState.color === 'rgb(5, 80, 174)', {});
    check("scoped: a parent's .card styles the child's root (two scope ids)", width, c['.card (BookList on BookCard root)']?.scopes.length === 2 && c['.card (BookList on BookCard root)'].minWidth === '0px'
      // align-self is set by BookList's .card alone (BookCard's .book leaves it auto): it fails if that rule stops reaching the root.
      && c['.card (BookList on BookCard root)'].alignSelf === 'stretch', c['.card (BookList on BookCard root)'] ?? {});
  }
  if (shoot) await page.screenshot({path: join(out, `${width}-empty.png`), fullPage: false});

  // 3. keyboard focus on a tab: Tab from the page start until a filter button has focus.
  await page.goto(url);
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); if (await page.evaluate(() => document.activeElement?.closest('[role=group]') != null)) break; }
  const k = await page.evaluate(measure);
  check('3 keyboard focus visible on a tab', width, k.focus?.focusVisible && /^solid [2-9]/.test(k.focus.outline), k.focus);
  if (shoot) await page.locator('main').screenshot({path: join(out, `${width}-focus.png`)});
  // The next tab (not filled): the same ring on white.
  await page.keyboard.press('Tab');
  const k2 = await page.evaluate(measure);
  check('3 keyboard focus visible on a tab', width, k2.focus?.focusVisible && k2.focus.text === 'Unread' && /^solid [2-9]/.test(k2.focus.outline), k2.focus);
  if (shoot && width === 320) await page.locator('[role=group]').screenshot({path: join(out, `${width}-focus-unread.png`)});
  await page.close();
}
// The breakpoints themselves: the form row from 480px, two columns from 640px, three from 1024px.
for (const width of [479, 480, 639, 640, 1023, 1024]) {
  const page = await browser.newPage({viewport: {width, height: 900}});
  await page.goto(url);
  const m = await page.evaluate(measure), f = m.form, row = Math.abs(f.input.y - f.add.y) < 1;
  check('breakpoints: form row from 480, columns 1/2/3 at 640/1024', width, row === (width >= 480) && f.input.w >= 160 && m.list.columns === (width >= 1024 ? 3 : width >= 640 ? 2 : 1) && m.scrollWidth <= m.clientWidth, {row, input: f.input.w, columns: m.list.columns});
  await page.close();
}
await browser.close();
server.close();
console.log(JSON.stringify({failures, results}, null, 1));
process.exit(failures.length ? 1 : 0);
