// Deliberately broken copies of the app (never shipped): for each one, what veriss-svelte reports statically and what
// the browser (Chromium) shows. Each mutant is one text edit in one file of a copy under visual/.mutants/<id>/.
//   node visual/mutants.mjs [id…]   → visual/out/mutants.json, and a screenshot per mutant in visual/out/mutant-<id>.png
import {chromium} from 'playwright';
import {build} from 'vite';
import {svelte} from '@sveltejs/vite-plugin-svelte';
import {spawnSync} from 'node:child_process';
import {cpSync, rmSync, readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('..', import.meta.url)), out = join(here, 'visual/out'), work = join(here, 'visual/.mutants');
const check = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8')).scripts.check;

// Computed styles of the elements the claims and the scope checks read, keyed by a stable name.
const probe = () => {
  const props = ['fontSize', 'color', 'backgroundColor', 'display', 'overflowX', 'overflowWrap', 'letterSpacing', 'webkitLineClamp'];
  const pick = el => el ? Object.fromEntries(props.map(k => [k, getComputedStyle(el)[k]])) : null;
  const box = el => { if (!el) return null; const b = el.getBoundingClientRect(); return {x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height)}; };
  const firstCard = document.querySelector('article'), badge = document.querySelector('header [role=status]');
  return {
    styles: {
      'AppHeader .title': pick(document.querySelector('header .title')),
      'BookCard .title': pick(document.querySelector('article .title')),
      'EmptyState .title': pick(document.querySelector('.empty .title')),
      'AddForm .button': pick(document.querySelector('form .button')),
      'BookCard .button': pick(document.querySelector('article .button')),
    },
    scrollWidth: document.documentElement.scrollWidth, viewport: innerWidth,
    badge: badge ? {box: box(badge), scrollWidth: badge.scrollWidth, clientWidth: badge.clientWidth} : null,
    input: box(document.querySelector('form input')), add: box(document.querySelector('form .button')),
    cards: [...document.querySelectorAll('article')].map(c => ({box: box(c), button: box(c.querySelector('.button')), opacity: getComputedStyle(c).opacity})),
    firstCard: box(firstCard),
  };
};

// id → the edit, the claim it breaks, and the page state and width it is looked at in.
const mutants = [
  {id: 'card-min-width', claim: '6 (a long unbroken title does not push the card wider)', file: 'src/lib/BookList.svelte',
    edits: [['grid-template-columns: repeat(2, minmax(0, 1fr));', 'grid-template-columns: repeat(2, 1fr);'], ['.item { display: grid; min-width: 0; }', '.item { display: grid; }']],
    also: {file: 'src/lib/BookCard.svelte', edits: [['.card { display: flex; flex-direction: column; gap: 8px; min-width: 0;', '.card { display: flex; flex-direction: column; gap: 8px;'], [' overflow-wrap: anywhere; }', ' }']]}, query: '?state=long', width: 768},
  // The same, and the title no longer clamped (display: block, no overflow: hidden): its min-content is the URL.
  {id: 'card-min-width-unclamped', claim: '6 (a long unbroken title does not push the card wider)', file: 'src/lib/BookList.svelte',
    edits: [['grid-template-columns: repeat(2, minmax(0, 1fr));', 'grid-template-columns: repeat(2, 1fr);'], ['.item { display: grid; min-width: 0; }', '.item { display: grid; }']],
    also: {file: 'src/lib/BookCard.svelte', edits: [['.card { display: flex; flex-direction: column; gap: 8px; min-width: 0;', '.card { display: flex; flex-direction: column; gap: 8px;'], ['.title { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;', '.title {'], [' overflow-wrap: anywhere; }', ' }']]}, query: '?state=long', width: 768},
  // A card that needs 300px: it fits every viewport from 320px, but not the 288px cell App and BookList give it at 320px.
  {id: 'card-min-300', claim: '6 (nothing overflows at 320px)', file: 'src/lib/BookCard.svelte',
    edits: [['gap: 8px; min-width: 0;', 'gap: 8px; min-width: 300px;']], width: 320},
  {id: 'badge-shrinks', claim: '1 (the badge never shrinks below its text)', file: 'src/lib/AppHeader.svelte',
    edits: [['.badge { flex: none;', '.badge { flex: 0 1 0%; overflow: hidden;']], width: 320},
  {id: 'form-no-wrap', claim: '2 (below 480px the button goes under the input)', file: 'src/lib/AddForm.svelte',
    edits: [['.form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }', '.form { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px; }']], width: 320},
  {id: 'button-not-pinned', claim: '4 (the toggle is pinned to the card bottom, lined up across a row)', file: 'src/lib/BookCard.svelte',
    edits: [['align-self: flex-start; margin-top: auto;', 'align-self: flex-start;']], width: 768},
  {id: 'read-opacity', claim: '4 (a read card is dimmed but still passes AA)', file: 'src/lib/BookCard.svelte',
    edits: [['.card.read { border-color: #e0e0e0; background: #f4f4f4; }', '.card.read { opacity: 0.45; }']], width: 768},
  {id: 'global-title', claim: 'scope (a) one rule made :global leaks into other components', file: 'src/lib/BookCard.svelte',
    edits: [['  .title { display: -webkit-box;', '  :global(.title) { display: -webkit-box;']], width: 1280, scope: true},
  {id: 'parent-deep', claim: 'scope (b) a parent styles a child\'s internals through :global', file: 'src/App.svelte',
    edits: [['</style>', '  .app :global(.card .title) { color: #b00020; }\n</style>']], width: 1280, scope: true},
  {id: 'unmatched', claim: 'scope (c) a selector that matches nothing in its component', file: 'src/lib/EmptyState.svelte',
    edits: [['</style>', '  .card .title { color: #b00020; }\n</style>']], width: 1280, query: '?state=empty', scope: true},
  {id: 'scoped-into-child', claim: 'scope (e) a parent\'s scoped selector aimed at a child component\'s element', file: 'src/lib/BookList.svelte',
    edits: [['</style>', '  .item .title { color: #b00020; }\n</style>']], width: 1280, scope: true},
  {id: 'page-css-title', claim: 'scope (d) a page-CSS rule for .title (global by design)', file: 'src/page.css',
    edits: [['button, input', '.title { letter-spacing: 2px; }\nbutton, input']], width: 1280, scope: true},
];

const edit = (dir, file, edits) => {
  const path = join(dir, file);
  let text = readFileSync(path, 'utf8');
  for (const [from, to] of edits) { if (!text.includes(from)) throw new Error(`${file}: "${from}" not found`); text = text.replace(from, to); }
  writeFileSync(path, text);
};
const copy = dir => { rmSync(dir, {recursive: true, force: true}); mkdirSync(dir, {recursive: true}); for (const f of ['index.html', 'src', 'context']) cpSync(join(here, f), join(dir, f), {recursive: true}); };
const bundle = async dir => { await build({root: dir, logLevel: 'silent', plugins: [svelte()], base: './', build: {outDir: join(dir, 'dist'), emptyOutDir: true}}); return `${dir.slice(work.length + 1)}/dist/`; };
const lint = dir => {
  // The check script is one veriss-svelte run per place (the root, the children in App's main, the card in a list
  // cell): each runs here with --format json, from the copy (five levels below the repository root).
  return check.split(' && ').flatMap(command => {
    const r = spawnSync('sh', ['-c', `${command.replaceAll('../../packages', '../../../../../packages')} --format json`], {cwd: dir, encoding: 'utf8', env: {...process.env, PATH: `${join(here, 'node_modules/.bin')}:${process.env.PATH}`}});
    return JSON.parse(r.stdout);
  }).map(f => `${f.file}:${f.line} ${f.severity} ${f.code} ${f.message.slice(0, 160)}${f.states && f.states !== 'every state' ? ` [${f.states}]` : ''}`);
};

const only = process.argv.slice(2);
// The builds are served over http (a module script does not run from file:).
const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css'};
const server = createServer(async (req, res) => {
  let file = new URL(req.url, 'http://x').pathname; if (file.endsWith('/')) file += 'index.html';
  try { const body = await readFile(join(work, file)); res.writeHead(200, {'content-type': types[extname(file)] ?? 'application/octet-stream'}); res.end(body); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();
const look = async (html, {query = '', width}, shot) => {
  const page = await browser.newPage({viewport: {width, height: 900}});
  await page.goto(origin + html + query);
  await page.waitForSelector('main');
  const facts = await page.evaluate(probe);
  if (shot) await page.screenshot({path: shot, fullPage: true});
  await page.close();
  return facts;
};

mkdirSync(out, {recursive: true});
const baseDir = join(work, 'baseline'); copy(baseDir);
const baseHtml = await bundle(baseDir);
// A mutant's findings are the lines the unmutated app does not get (info included: an Unknown is an answer too).
const baseFindings = new Set(lint(baseDir));
const results = [];
for (const m of mutants.filter(m => !only.length || only.includes(m.id))) {
  const dir = join(work, m.id); copy(dir);
  edit(dir, m.file, m.edits);
  if (m.also) edit(dir, m.also.file, m.also.edits);
  const findings = lint(dir).filter(f => !baseFindings.has(f));
  const html = await bundle(dir);
  const before = await look(baseHtml, m), after = await look(html, m, join(out, `mutant-${m.id}.png`));
  // What the browser shows changed, relative to the unmutated build at the same width and state.
  const changed = Object.keys(after.styles).filter(k => JSON.stringify(after.styles[k]) !== JSON.stringify(before.styles[k])).map(k => `${k}: ${JSON.stringify(before.styles[k])} → ${JSON.stringify(after.styles[k])}`);
  results.push({id: m.id, claim: m.claim, file: m.file, width: m.width, query: m.query ?? '', veriss: findings, styleChanges: changed, before, after});
  console.log(`${m.id}: ${findings.length} finding(s); ${changed.length} style change(s)`);
}
await browser.close();
server.close();
writeFileSync(join(out, 'mutants.json'), JSON.stringify(results, null, 1));
rmSync(work, {recursive: true, force: true});
