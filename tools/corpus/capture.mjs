// Build the safe-subset coverage corpus: each page rendered in Chromium, saved as the {html, css} snapshot veriss reads.
//
// The snapshot is veriss-playwright's snapshotPage (packages/playwright-adapter): the DOM after the page's scripts ran,
// with the head cut to its meta and title and every <style>/<link>/<script>/<noscript>/<template> in the body replaced
// by an empty <template> (so :nth-child counts what the browser counted); every readable stylesheet in cascade order,
// CSSOM-inserted rules, @import targets and adopted sheets included; and the loaded images' natural sizes. What it cannot
// carry over is listed in the manifest's `problems` (the analysis reports each as Unknown).
//
// Usage:
//   node tools/corpus/capture.mjs [--only id,id] [--set local|public|all] [--vlmkit <checkout> | VLMKIT_DIR=<checkout>]
//          [--delay ms] [--out evals/corpus]
// Sources are listed in tools/corpus/sources.mjs. Public pages: robots.txt is read first (the `*` group, longest match
// wins) and a disallowed page is skipped; one request per page (plus its subresources), one page at a time.
import {mkdirSync, writeFileSync, readFileSync, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve, join} from 'node:path';
import {createServer} from 'node:http';
import {extname} from 'node:path';
import {chromium} from 'playwright';
import {localSources, publicSources} from './sources.mjs';
import {snapshotPage} from '../../packages/playwright-adapter/src/index.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const set = opt('--set', 'all'), only = opt('--only', '')?.split(',').filter(Boolean) ?? [];
// The vlmkit checkout the local pages come from: --vlmkit, else VLMKIT_DIR, else the ghq path.
const vlmkit = resolve(opt('--vlmkit', process.env.VLMKIT_DIR ?? `${process.env.HOME}/ghq/github.com/mizchi/vlmkit`));
// Milliseconds between two public pages (one page at a time, never in parallel).
const delay = Number(opt('--delay', '3000'));
const outDir = resolve(opt('--out', 'evals/corpus'));
// A current desktop Chrome's user agent, without anything that identifies the person running the capture.
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const VIEWPORT = {width: 1280, height: 900};

// robots.txt, the `*` group only: the longest matching Allow/Disallow prefix wins (RFC 9309), `*` and `$` honoured.
const robotsCache = new Map();
async function allowedByRobots(url) {
  const u = new URL(url);
  if (!robotsCache.has(u.origin)) {
    let text = '';
    try { const r = await fetch(`${u.origin}/robots.txt`, {headers: {'user-agent': USER_AGENT}, signal: AbortSignal.timeout(15000)}); if (r.ok) text = await r.text(); } catch {}
    const rules = []; let inStar = false, sawRule = false;
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.replace(/#.*/, '').trim(); if (!line) continue;
      const [k, ...rest] = line.split(':'); const key = k.trim().toLowerCase(), value = rest.join(':').trim();
      if (key === 'user-agent') { if (sawRule) { inStar = false; sawRule = false; } if (value === '*') inStar = true; }
      else if (key === 'allow' || key === 'disallow') { sawRule = true; if (inStar && value) rules.push({allow: key === 'allow', value}); }
    }
    robotsCache.set(u.origin, rules);
  }
  const path = u.pathname + u.search; let best = null;
  for (const r of robotsCache.get(u.origin)) {
    const re = new RegExp('^' + r.value.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
    if (re.test(path) && (!best || r.value.length > best.value.length || (r.value.length === best.value.length && r.allow))) best = r;
  }
  return !best || best.allow;
}

async function capture(browser, source) {
  const context = await browser.newContext({viewport: VIEWPORT, userAgent: USER_AGENT, locale: 'en-US', colorScheme: 'light', reducedMotion: 'reduce'});
  const page = await context.newPage();
  const response = await page.goto(source.url, {waitUntil: 'load', timeout: 60000});
  await page.waitForLoadState('networkidle', {timeout: 10000}).catch(() => {});
  await page.waitForTimeout(source.public ? 2000 : 300);
  const {html, css, images, sheets, problems} = await snapshotPage(page);
  const elements = await page.evaluate('document.body ? document.body.querySelectorAll("*").length + 1 : 0');
  await context.close();
  return {
    // problems go into the snapshot too: tools/subset-coverage.mjs analyses a page with any as Unknown.
    snapshot: {html, css, images, ...(problems.length ? {problems} : {})},
    meta: {status: response?.status() ?? null, finalUrl: page.url(), sheets, problems,
      htmlBytes: html.length, cssBytes: css.length, elements, images: Object.keys(images).length},
  };
}

const sources = [...(set === 'public' ? [] : localSources(vlmkit)), ...(set === 'local' ? [] : publicSources)]
  .filter(s => !only.length || only.includes(s.id));
mkdirSync(join(outDir, 'snapshots'), {recursive: true});
const manifestFile = join(outDir, 'manifest.json');
const manifest = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, 'utf8')) : {pages: []};
if (sources.some(s => !s.public) && !existsSync(join(vlmkit, 'examples/sites'))) console.error(`warning: no vlmkit checkout at ${vlmkit} (give --vlmkit or VLMKIT_DIR): its pages are skipped`);
// The vlmkit pages are served over http from the checkout, not opened as file: URLs: a file: page is an opaque origin,
// and its own stylesheets' rules cannot be read from the page (snapshotPage would report them as Unknown).
const types = {'.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.woff2': 'font/woff2', '.json': 'application/json'};
const server = createServer((request, response) => {
  let file;
  try { file = resolve(vlmkit, '.' + decodeURIComponent(new URL(request.url, 'http://x').pathname)); } catch { response.writeHead(400).end(); return; }
  if (!file.startsWith(vlmkit + '/') || !existsSync(file)) { response.writeHead(404).end(); return; }
  try { response.writeHead(200, {'content-type': types[extname(file).toLowerCase()] ?? 'application/octet-stream'}).end(readFileSync(file)); }
  catch { response.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const served = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({headless: true});
let lastPublic = 0;
for (const source of sources) {
  if (!source.public && !existsSync(source.path ? join(vlmkit, source.path) : '')) { console.error(`${source.id}: skipped (not in the vlmkit checkout)`); continue; }
  if (source.public) { const wait = lastPublic + delay - Date.now(); if (wait > 0) await new Promise(r => setTimeout(r, wait)); lastPublic = Date.now(); }
  const entry = {id: source.id, kind: source.kind, system: source.system, source: source.public ? source.url : source.path, public: !!source.public,
    terms: source.terms, date: new Date().toISOString().slice(0, 10), viewport: VIEWPORT, browser: `chromium ${browser.version()}`};
  try {
    if (source.public && !(await allowedByRobots(source.url))) { entry.skipped = 'robots.txt disallows'; console.error(`${source.id}: skipped (robots.txt)`); }
    else {
      const {snapshot, meta} = await capture(browser, source.public ? source : {...source, url: served + source.path});
      // An error page or a bot check is not the page: skipped, never measured as if it were.
      if (meta.status >= 400 || /<title>\s*(?:Just a moment|Attention Required|Access denied)/i.test(snapshot.html)) throw new Error(`HTTP ${meta.status} or a bot check instead of the page`);
      const body = JSON.stringify(snapshot);
      writeFileSync(join(outDir, 'snapshots', `${source.id}.json`), body);
      // A local page's URLs are paths on the machine that captured it: kept relative to the vlmkit checkout.
      if (!source.public) { const base = served; meta.finalUrl = meta.finalUrl.replace(base, 'vlmkit:'); for (const s of meta.sheets) if (s.href) s.href = s.href.replace(base, 'vlmkit:'); }
      Object.assign(entry, meta, {sha256: createHash('sha256').update(body).digest('hex')});
      console.error(`${source.id}: ${meta.elements} elements, ${meta.sheets.length} sheets, css ${meta.cssBytes} B, html ${meta.htmlBytes} B${meta.problems.length ? `, ${meta.problems.length} problems` : ''}`);
    }
  } catch (error) { entry.skipped = `capture failed: ${String(error.message ?? error).split('\n')[0]}`; console.error(`${source.id}: ${entry.skipped}`); }
  manifest.pages = [...manifest.pages.filter(p => p.id !== source.id), entry];
}
await browser.close();
server.close();
manifest.pages.sort((a, b) => a.id.localeCompare(b.id));
manifest.note = 'Snapshots of public pages are third-party content and are not committed (evals/corpus/.gitignore); rebuild them with tools/corpus/capture.mjs. Pages change: the sha256 is of the snapshot measured.';
writeFileSync(manifestFile, JSON.stringify(manifest, null, 1) + '\n');
