// Which Unknown reasons block how much of real pages. The engine stops a layout at its first Unknown and reports no
// sizes, so counting decided boxes directly is not possible. Instead, per page: remove the box of the first Unknown
// (with its subtree) from the HTML and analyse again, until the page is decided or the Unknown cannot be located.
// Each removed subtree's element count is charged to that Unknown's reason; a page-level Unknown (or one whose box
// cannot be removed) is charged the rest of the page. Removing a box changes its parent's layout, so the weights are an
// estimate of what each reason holds back, not a proof.
//
// A U_LAYOUT_LIMIT carries where the analysis's work went (diagnostic.work, #56): summed over every limit hit, it is
// printed after the weights (by kind, and the boxes whose style matching cost the most).
//
// Input: snapshot files, each JSON {html, css} (the page's HTML with <body>, and its CSS as one string).
// Usage: node tools/blocker-weights.mjs [--font <family>=<file>]... [--strip-attrs a,b,c] [--steps N] [--jobs N] [--split] [--out result.json] <snapshot.json>...
//   --font         measure the text in that family with the font file (wrapping text, break-all, …)
//   --strip-attrs  drop these attributes from non-form elements first (props a component library leaks to the DOM)
//   --jobs         pages analysed at once, each in a worker thread (default: one per CPU; 1 runs them in this thread).
//                  Pages are independent, and their results are added up in the order of the files, so the output is the same
//   --split        analyse each page in parts, one per child of its first element with several children (partsOf): each
//                  part's chain is shorter and its passes smaller, and the parts run in parallel. A part is laid out without
//                  its siblings, so the weights are an estimate of another kind (the parts' elements add up to the page's)
//                  A page whose part stops at an element the parts share is analysed whole instead
import {readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {availableParallelism} from 'node:os';
// parse5 is a dependency of packages/veriss (not of the root).
const {parse, serialize} = createRequire(new URL('../packages/veriss/package.json', import.meta.url))('parse5');
import {analyzeStates} from '../packages/adapter-core/src/index.mjs';
import {loadTextMetrics} from '../packages/veriss/src/text-node.mjs';

// (A worker reads the same arguments from its parent.)
const args = isMainThread ? process.argv.slice(2) : workerData.args, files = [], fonts = {};
let strip = [], steps = 80, out = null, jobs = availableParallelism(), split = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--font') { const [family, file] = args[++i].split('='); fonts[family] = {file}; }
  else if (args[i] === '--strip-attrs') strip = args[++i].split(',').filter(Boolean);
  else if (args[i] === '--steps') steps = Number(args[++i]);
  else if (args[i] === '--jobs') jobs = Math.max(1, Number(args[++i]) || 1);
  else if (args[i] === '--split') split = true;
  else if (args[i] === '--out') out = args[++i];
  else files.push(args[i]);
}
if (!files.length) { console.error('usage: node tools/blocker-weights.mjs [--font family=file] [--strip-attrs a,b] [--steps N] [--jobs N] [--split] [--out file] <snapshot.json>...'); process.exit(2); }
const textMetrics = Object.keys(fonts).length ? await loadTextMetrics({fonts}) : undefined;

// The engine's box paths (P/0/3/…) index element children, with html as P and head left out.
const elementsOf = node => (node.childNodes ?? []).filter(n => n.tagName && n.tagName !== 'head');
const count = node => 1 + elementsOf(node).reduce((a, n) => a + count(n), 0);
// A reason without its box names and numbers, so the same reason on different boxes adds up.
const reasonOf = d => `${d.code} ${String(d.message).replace(/-?\d+(\.\d+)?px/g, 'Npx').replace(/(?:[.#][\w-]+)+|[a-z]+@P[\d/]+/g, '.x').slice(0, 140)}`;
const formTags = new Set(['input', 'select', 'textarea', 'img', 'video', 'canvas', 'iframe', 'table', 'td', 'th', 'col', 'colgroup', 'embed', 'object', 'hr', 'font']);

// A page as the parts it is analysed in: the whole page, or with --split one part per child of the first element that
// has several (body, or the element its single-child wrappers lead to), each with the elements above it, and one part of
// the elements above with none of those children. The elements of the parts add up to the page's.
function partsOf(file) {
  const snapshot = JSON.parse(readFileSync(file, 'utf8'));
  let html = snapshot.html;
  if (strip.length) {
    const pattern = new RegExp(`\\s(?:${strip.map(a => a.replace(/[^\w-]/g, '')).join('|')})="[^"]*"`, 'gi');
    html = html.replace(/<([a-z][\w-]*)([^>]*)>/g, (m, tag, attrs) => formTags.has(tag) ? m : `<${tag}${attrs.replace(pattern, '')}>`);
  }
  const bodyOpen = /<body([^>]*)>/.exec(html);
  if (!bodyOpen) return {file, skip: `${file}: no <body>`};
  const page = {file, css: snapshot.css, lang: /<html[^>]*\blang="([^"]+)"/.exec(html)?.[1] ?? 'en', bodyAttributes: bodyOpen[1]};
  const body = html.slice(bodyOpen.index + bodyOpen[0].length, html.lastIndexOf('</body>'));
  const tree = parse(wrapOf(page)(body)), root = elementsOf(tree).find(n => n.tagName === 'html');
  const total = count(root), whole = {...page, total, parts: [{...page, body, total, above: 0}]};
  if (!split) return whole;
  // above: how many elements deep the shared ones go below html (body is 1); in a part they are P/0, P/0/0, …
  const bodyOf = r => elementsOf(r).find(n => n.tagName === 'body');
  let at = bodyOf(root), above = 1;
  while (elementsOf(at).length === 1) { at = elementsOf(at)[0]; above++; }
  const children = elementsOf(at);
  if (children.length < 2) return whole;
  const part = keep => {
    const r = elementsOf(parse(wrapOf(page)(body))).find(n => n.tagName === 'html');
    let node = bodyOf(r);
    for (let i = 1; i < above; i++) node = elementsOf(node)[0];
    const kept = keep < 0 ? null : elementsOf(node)[keep];
    node.childNodes = node.childNodes.filter(n => !n.tagName || n === kept);
    return {...page, body: serialize(bodyOf(r)), total: kept ? count(kept) : total - children.reduce((a, c) => a + count(c), 0), above};
  };
  return {...page, total, parts: [part(-1), ...children.map((_, i) => part(i))], whole: whole.parts[0]};
}
const wrapOf = ({lang, bodyAttributes}) => h => `<html lang="${lang}"><body${bodyAttributes}>${h}</body></html>`;

// One part: its chain of removed Unknown boxes and the limits hit on the way. An Unknown on an element above the part
// (one every part shares) cannot be removed: the rest of the part is charged to it, and the part says so (shared).
function chainOf({file, css, body, total, above, ...page}) {
  const wrap = wrapOf(page), limits = [];
  const chain = []; let status = 'unknown', note = '';
  const charged = () => chain.reduce((a, c) => a + c.boxes, 0);
  for (let step = 0; step < steps; step++) {
    const result = analyzeStates({states: [{html: body}], css}, {name: 'P', page: wrap, viewport: {min: 320, max: 1440, height: {min: 600, max: 900}}, defaultFontSize: 16, defaultColors: true, scrollIntent: 'css', accessibility: true, integrity: true, selectors: true, assumeText: true, ...(textMetrics ? {textMetrics, fonts} : {}), scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]});
    const unknown = (result.states[0].report.diagnostics ?? []).filter(d => d.severity === 'unknown');
    if (!unknown.length) { status = result.status; break; }
    // Several boxes can report the same exhausted budget in one pass. Keep its latest cumulative breakdown.
    let limitWork;
    for (const d of unknown) if (d.code === 'U_LAYOUT_LIMIT' && d.work && d.work.total >= (limitWork?.total ?? 0)) limitWork = d.work;
    if (limitWork) limits.push({file, step, work: limitWork});
    const d = unknown.find(d => /^P(?:\/\d+)+$/.test(String(d.path ?? '')));
    if (!d) { note = 'page-level Unknown'; chain.push({reason: reasonOf(unknown[0]), boxes: total - charged(), rest: true}); break; }
    const tree = parse(wrap(body));
    let node = elementsOf(tree).find(n => n.tagName === 'html');
    for (const i of d.path.split('/').slice(1).map(Number)) node = node && elementsOf(node)[i];
    // The located element must be the reported box (its tag, or every class of its label). The adapter marks text
    // leaves and placeholders with classes of its own (__text0, __ph0), which the snapshot's element does not have.
    const label = String(d.box ?? ''), classes = new Set((node?.attrs?.find(a => a.name === 'class')?.value ?? '').split(/\s+/).filter(Boolean));
    const same = node && (label.includes('@') ? node.tagName === label.split('@')[0] : label.split(/[.#]/).filter(c => c && !/^__(?:text|ph)\d+$/.test(c)).every(c => classes.has(c) || node.attrs?.some(a => a.name === 'id' && a.value === c)));
    const shared = /^P(?:\/0)+$/.test(d.path) && d.path.split('/').length - 1 <= above;
    if (!same || ['html', 'body'].includes(node.tagName) || shared) { note = `cannot remove ${label} (${d.path})`; chain.push({reason: reasonOf(d), boxes: total - charged(), rest: true}); return {chain, status, note, limits, ...(shared ? {shared: true} : {})}; }
    chain.push({reason: reasonOf(d), boxes: count(node)});
    node.parentNode.childNodes.splice(node.parentNode.childNodes.indexOf(node), 1);
    body = serialize(elementsOf(elementsOf(tree).find(n => n.tagName === 'html')).find(n => n.tagName === 'body'));
  }
  return {chain, status, note, limits};
}

// A page from its parts' chains, in the order of the parts: unknown where any part is, else violated where any is.
function pageOf({file, total, parts}, done) {
  const chain = done.flatMap(p => p.chain), statuses = done.map(p => p.status), notes = done.map(p => p.note).filter(Boolean);
  const status = statuses.includes('unknown') ? 'unknown' : statuses.includes('violated') ? 'violated' : statuses[0];
  const note = notes.join('; ');
  return {page: {file, elements: total, status, removed: chain.reduce((a, c) => a + c.boxes, 0), chain, ...(note ? {note} : {}), ...(parts.length > 1 ? {parts: parts.length} : {})},
    limits: done.flatMap(p => p.limits),
    log: `${file}: ${total} elements, ${chain.length} Unknown removed, ${status}${note ? ` (${note})` : ''}${parts.length > 1 ? `, in ${parts.length} parts` : ''}`};
}

if (!isMainThread) {
  parentPort.on('message', part => parentPort.postMessage(chainOf(part)));
} else {
// The parts of every page go to the workers. A page one of whose parts stopped at a shared element (an Unknown that a
// part laid out without its siblings can make: a grid whose areas name them) is then analysed whole, as without
// --split. The pages' results come out in the order of the files, however the workers finish.
const pool = async tasks => {
  const chains = new Array(tasks.length), workers = Math.min(jobs, tasks.length);
  if (workers <= 1) { tasks.forEach((task, i) => { chains[i] = chainOf(task); }); return chains; }
  let next = 0;
  await Promise.all(Array.from({length: workers}, () => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), {workerData: {args}});
    let at = -1;
    const give = () => { if (next >= tasks.length) { worker.terminate().then(resolve, reject); return; } at = next++; worker.postMessage(tasks[at]); };
    worker.on('message', chain => { chains[at] = chain; give(); });
    worker.on('error', reject);
    give();
  })));
  return chains;
};
const pagesIn = files.map(partsOf);
const tasks = pagesIn.flatMap((p, page) => (p.parts ?? []).map((part, i) => ({page, i, part})));
const chains = await pool(tasks.map(t => t.part));
const done = pagesIn.map(p => []);
tasks.forEach((t, k) => { done[t.page][t.i] = chains[k]; });
const again = pagesIn.map((p, k) => k).filter(k => pagesIn[k].whole && done[k].some(c => c.shared));
const wholes = await pool(again.map(k => pagesIn[k].whole));
again.forEach((k, i) => { pagesIn[k] = {...pagesIn[k], parts: [pagesIn[k].whole]}; done[k] = [wholes[i]]; });
const results = pagesIn.map((p, k) => p.skip ? {page: null, limits: [], log: p.skip} : pageOf(p, done[k]));
for (const result of results) console.error(result.log);
const weights = new Map(), pages = [], limits = [];
for (const {page, limits: hit} of results) {
  limits.push(...hit);
  if (!page) continue;
  pages.push(page);
  for (const c of page.chain) { const w = weights.get(c.reason) ?? {boxes: 0, pages: new Set()}; w.boxes += c.boxes; w.pages.add(page.file); weights.set(c.reason, w); }
}
const all = pages.reduce((a, p) => a + p.elements, 0);
const ranked = [...weights].sort((a, b) => b[1].boxes - a[1].boxes).map(([reason, w]) => ({reason, boxes: w.boxes, share: w.boxes / all, pages: w.pages.size}));
if (out) writeFileSync(out, JSON.stringify({pages, weights: ranked, limits}, null, 1));
console.log(`${pages.length} pages, ${all} elements; decided once their Unknown boxes are removed: ${pages.filter(p => p.status !== 'unknown').length}`);
for (const w of ranked.slice(0, 40)) console.log(`${String(w.boxes).padStart(6)} boxes ${(100 * w.share).toFixed(1).padStart(5)}%  ${String(w.pages).padStart(3)} pages  ${w.reason}`);
if (limits.length) {
  const add = (map, key, n) => map.set(key, (map.get(key) ?? 0) + n);
  const kinds = new Map(), boxes = new Map();
  for (const {work} of limits) {
    for (const [kind, n] of Object.entries(work.byKind)) add(kinds, kind, n);
    for (const {box, units} of work.styleMatchingByBox) add(boxes, box, units);
  }
  const spent = [...kinds.values()].reduce((a, n) => a + n, 0);
  console.log(`\nU_LAYOUT_LIMIT: ${limits.length} hits on ${new Set(limits.map(l => l.file)).size} pages; the work they spent, by kind:`);
  for (const [kind, n] of [...kinds].sort((a, b) => b[1] - a[1])) console.log(`${String(n).padStart(10)} ${(100 * n / spent).toFixed(1).padStart(5)}%  ${kind}`);
  console.log('style matching, by box (the five costliest of each hit):');
  for (const [box, n] of [...boxes].sort((a, b) => b[1] - a[1]).slice(0, 10)) console.log(`${String(n).padStart(10)}  ${box}`);
}
}
