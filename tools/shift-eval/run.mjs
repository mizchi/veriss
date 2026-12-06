#!/usr/bin/env node
// Compare veriss's predicted layout shifts with Chromium's Layout Instability measurement, case by case.
//   node tools/shift-eval/run.mjs [--seed N] [--count N] [--first N] [--out rows.jsonl] [--cases cases.jsonl]
// Cases come from cases.mjs (hover cases) or a JSONL file of {html, css, width, height, target}. Each row is printed to
// --out with the prediction, the measurement and the verdict (compare.mjs); the summary counts verdicts. Exits 1 when a
// case is unsound: the analysis claimed something the browser contradicts.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { hoverCase } from './cases.mjs';
import { predictShift } from './predict.mjs';
import { measureShift } from './measure.mjs';
import { compareShift } from './compare.mjs';

export async function evaluate(cases, { page }) {
  const rows = [];
  for (const c of cases) {
    const measurement = await measureShift(page, c);
    let prediction;
    try { prediction = predictShift(c, measurement.targetPath); } catch (error) { prediction = { status: 'unknown', moved: [], scoreBound: null, unknown: [`threw: ${error.message}`.slice(0, 200)] }; }
    rows.push({ case: c, prediction, measurement, ...compareShift(prediction, measurement) });
  }
  return rows;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  const seed = Number(opt('--seed') ?? 1), count = Number(opt('--count') ?? 40), first = Number(opt('--first') ?? 0);
  if (![seed, count, first].every(Number.isSafeInteger) || count < 0 || first < 0) { console.error('--seed, --count and --first take integers'); process.exit(2); }
  const cases = opt('--cases') ? readFileSync(opt('--cases'), 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line))
    : Array.from({ length: count }, (_, i) => hoverCase(seed, first + i));
  const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });
  try {
    const rows = await evaluate(cases, { page: await browser.newPage() });
    if (opt('--out')) writeFileSync(opt('--out'), rows.map(row => JSON.stringify(row)).join('\n') + '\n');
    const tally = rows.reduce((t, row) => ({ ...t, [row.verdict]: (t[row.verdict] ?? 0) + 1 }), {});
    console.log(JSON.stringify(tally));
    for (const row of rows.filter(row => row.verdict !== 'ok')) {
      const { case: c } = row;
      console.log(`${row.verdict.padEnd(9)} seed ${c.seed ?? '-'} #${c.index ?? '-'} ${c.container ?? ''} ${c.effect ?? ''}${c.gated ? ' (gated)' : ''} ${c.width}x${c.height}`
        + (row.unpredicted.length ? ` unpredicted ${row.unpredicted.join(' ')}` : '') + (row.unmeasured.length ? ` unmeasured ${row.unmeasured.join(' ')}` : '')
        + (row.scoreOver !== null ? ` score ${row.measurement.score} > bound ${row.prediction.scoreBound}` : '') + (row.verdict === 'unknown' ? ` ${row.prediction.unknown[0] ?? ''}` : ''));
    }
    process.exitCode = rows.some(row => row.verdict === 'unsound') ? 1 : 0;
  } finally { await browser.close(); }
}
