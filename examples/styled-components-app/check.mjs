// Build the page (production: styled-components inserts its rules through the CSSOM, the <style> text stays empty),
// serve it, open it in Chromium, and analyse it with veriss-playwright once React has rendered.
//   node check.mjs [--snapshot out.json]   (the snapshot is tools/blocker-weights.mjs's input)
import {createServer} from 'node:http';
import {writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {loadTextMetrics} from 'veriss/text/node';
import {checkPage, snapshotPage} from 'veriss-playwright';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.argv.includes('--snapshot') ? process.argv[process.argv.indexOf('--snapshot') + 1] : null;
const bundle = await build({entryPoints: [`${here}src/main.jsx`], bundle: true, write: false, minify: true, format: 'esm', jsx: 'automatic',
  define: {'process.env.NODE_ENV': '"production"'}, logLevel: 'error'});
const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Reading list</title></head><body><div id="root"></div><script type="module" src="/main.js"></script></body></html>';
const server = createServer((request, response) => request.url === '/main.js'
  ? response.writeHead(200, {'content-type': 'text/javascript'}).end(bundle.outputFiles[0].contents)
  : response.writeHead(200, {'content-type': 'text/html'}).end(html));
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForSelector('#root main');
  const snapshot = await snapshotPage(page);
  if (out) writeFileSync(out, JSON.stringify({html: snapshot.html, css: snapshot.css}));
  // system-ui has no file: Roboto stands in to measure the text (as examples/vue-app does).
  const fonts = {'system-ui': {file: fileURLToPath(new URL('../../packages/veriss/text-metrics/fixtures/roboto-variable.ttf', import.meta.url))}};
  const result = await checkPage(page, {name: 'Page', viewport: {min: 320, max: 1280, height: {min: 600, max: 900}},
    accessibility: true, integrity: true, assumeText: true, textMetrics: await loadTextMetrics({fonts}), fonts});
  console.log(`sheets: ${snapshot.sheets.map(s => `${s.origin}/${s.text}`).join(', ')}; css ${snapshot.css.length} B; ${snapshot.problems.length} problems`);
  console.log(`status: ${result.status}`);
  for (const f of result.findings) console.log(`  ${f.severity} ${f.code} ${f.box ?? ''} ${String(f.message).slice(0, 160)}`);
  for (const u of result.unknowns) console.log(`  unknown ${u.code} ${String(u.message).slice(0, 160)}`);
  for (const d of result.states.flatMap(s => s.report?.diagnostics ?? []).filter(d => d.severity === "unknown")) console.log(`  unknown(state) ${d.code} ${d.box ?? ""} ${String(d.message).slice(0, 200)}`);
  process.exitCode = result.status === 'verified' ? 0 : 1;
} finally { await browser.close(); server.close(); }
