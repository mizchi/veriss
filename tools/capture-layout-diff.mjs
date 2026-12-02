// node tools/capture-layout-diff.mjs comparison.json output-directory
import {mkdir, mkdtemp, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {readComparison} from '../packages/veriss/bin/comparison.mjs';

const [file, parent] = process.argv.slice(2);
if (!file || !parent) throw Error('Usage: node tools/capture-layout-diff.mjs comparison.json output-directory');
const {html, before, after, report, candidates} = readComparison(file);
await mkdir(parent, {recursive:true});
const out = await mkdtemp(join(parent,'diff-'));
const browser = await chromium.launch({executablePath:process.env.VERISS_CHROMIUM_PATH});
try {
  const page = await browser.newPage({javaScriptEnabled:false, deviceScaleFactor:1});
  // The manifest describes a closed document. Screenshots use only its inline content and supplied CSS.
  await page.route('**/*', route => route.abort());
  const manifest = [];
  for (const [index, variant] of [{name:'head',css:after,report}, ...candidates].entries()) {
    const pairs = [];
    for (const shot of variant.report.shots) {
      await page.setViewportSize(shot);
      const files = {};
      for (const [side, css] of [['base', before], ['candidate', variant.css]]) {
        await page.setContent(html);
        await page.evaluate(text => {
          const style = document.createElement('style');
          style.textContent = text;
          document.head.append(style);
        }, css);
        const filename = `${index}-${shot.width}x${shot.height}-${side}.png`;
        await page.screenshot({path:join(out,filename)});
        files[side] = filename;
      }
      pairs.push({...shot,...files});
    }
    manifest.push({variant:variant.name, status:variant.report.status, reasons:variant.report.reasons,
      changes:variant.report.changes, pairs});
  }
  await writeFile(join(out,'captures.json'),JSON.stringify(manifest,null,2));
  console.log(join(out,'captures.json'));
} finally {
  await browser.close();
}
