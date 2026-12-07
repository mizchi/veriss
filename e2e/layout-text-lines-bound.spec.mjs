// lines: N (packages/adapter-core/src/lines-bound.mjs) against Chromium, Firefox and WebKit: where the bound says a
// string of the domain takes more than N lines, the witness string does; where it says every string fits N lines, none
// of many strings of the domain (random characters, and words of random lengths between spaces) takes more. Chromium
// and WebKit are checked against the contract as measured; Firefox against the contract under its ua (contractForEngine:
// proven from Firefox's width bounds, errors Unknown, since a witness at the edge of the errors takes N lines there).
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {linesBoundContract} from '../packages/adapter-core/src/lines-bound.mjs';
import {loadTextMetrics} from '../packages/veriss/src/text-node.mjs';
import {contractForEngine} from '../packages/veriss/src/layout/text-font.mjs';

const fontFile = new URL('../packages/veriss/text-metrics/fixtures/roboto-variable.ttf', import.meta.url);
const fontFace = `@font-face{font-family:Roboto;src:url(data:font/ttf;base64,${readFileSync(fontFile).toString('base64')})}`;
const printable = Array.from({length: 95}, (_, i) => String.fromCharCode(32 + i)).join('');
const cases = [
  {font: {family: 'Roboto', size: 16, lineHeight: 24, weight: 400}, characters: printable, maxLength: 20, lines: 2},
  {font: {family: 'Roboto', size: 14, lineHeight: 20, weight: 400}, characters: printable, maxLength: 40, lines: 3},
  {font: {family: 'Roboto', size: 16, lineHeight: 24, weight: 400}, characters: 'abcdefghijklmnopqrstuvwxyz ', maxLength: 32, lines: 2},
];
// A seeded generator (mulberry32): the same strings every run.
const random = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

for (const c of cases) {
  test(`lines: ${c.lines} over ${c.maxLength} characters at ${c.font.size}px: the errors and the proof agree with the browser`, async ({page, browserName}) => {
    test.setTimeout(120_000);
    const textMetrics = await loadTextMetrics({fonts: {Roboto: {file: fontFile.pathname}}});
    const contract = linesBoundContract(c, textMetrics), measured = browserName === 'firefox' ? contractForEngine(contract, 'firefox') : contract;
    await page.setContent(`<!doctype html><html><head><style>${fontFace}body{margin:0}#t{font-family:Roboto;font-size:${c.font.size}px;line-height:${c.font.lineHeight}px;font-weight:400;overflow-wrap:anywhere;white-space:normal}</style></head><body><div id="t"></div></body></html>`);
    await page.evaluate(() => document.fonts.ready);
    const linesOf = (texts, width) => page.evaluate(([texts, width, lh]) => { const el = document.getElementById('t'); el.style.width = `${width}px`; return texts.map(t => { el.textContent = t; return Math.round(el.getBoundingClientRect().height / lh); }); }, [texts, width, c.font.lineHeight]);
    const profile = contract.intrinsicBlockSize;
    let errors = 0;
    if (measured !== contract) expect(measured.intrinsicBlockSize.some(e => e.exceeds), 'no errors under Firefox').toBe(false);
    else for (const [i, e] of profile.entries()) if (e.exceeds) {
      const end = profile[i + 1]?.atLeastInlineSize ?? e.atLeastInlineSize + 64;
      for (const w of [Math.max(e.atLeastInlineSize, 1), (e.atLeastInlineSize + end) / 2, end - 1 / 64]) {
        const [lines] = await linesOf([e.exceeds.text], w);
        expect(lines, `${JSON.stringify(e.exceeds.text)} at ${w}px`).toBeGreaterThan(c.lines);
        errors++;
      }
    }
    if (measured === contract) expect(errors).toBeGreaterThan(0);
    const from = measured.textMetrics.linesBound.provenFrom, rnd = random(c.maxLength * 7 + c.lines);
    const chars = [...c.characters], letters = chars.filter(ch => ch !== ' '), bounds = contract.textMetrics.bounds;
    const pickFrom = list => list[Math.floor(rnd() * list.length)], word = (n, wide = 0.5) => Array.from({length: n}, () => rnd() < wide ? contract.textMetrics.widest : pickFrom(letters)).join('');
    // Strings for a width: random characters, random words, and the adversarial shape near the c characters that fit
    // there (a short word, then a word of about c that does not fit beside it, alternating).
    const textsFor = w => {
      const fit = Math.max(1, bounds.findLastIndex(b => b <= w)), texts = [];
      for (let n = 0; n < 600; n++) {
        const length = c.maxLength - Math.floor(rnd() * 3);
        let t = '';
        if (n % 3 === 0) while (t.length < length) t += pickFrom(chars);
        else if (n % 3 === 1) while (t.length < length) t += (t ? ' ' : '') + word(Math.max(1, Math.floor(rnd() * c.maxLength)));
        else if (chars.includes(' ')) for (let i = 0; t.length < length; i++) t += (t ? ' ' : '') + word(i % 2 ? Math.max(1, fit - Math.floor(rnd() * 4)) : 1 + Math.floor(rnd() * 3), n % 2 ? 1 : 0.8);
        else t = word(length, 0.8);
        texts.push(t.slice(0, length).trimEnd());
      }
      return texts;
    };
    // The control: strings made the same way do reach more than N lines inside the error widths (0.85 of where they
    // end), so the check below is not vacuous.
    const lastError = profile.filter(e => e.exceeds).at(-1), next = profile[profile.indexOf(lastError) + 1]?.atLeastInlineSize;
    const controlWidth = (next ?? lastError.atLeastInlineSize) * 0.85, controlTexts = textsFor(controlWidth);
    const control = (await linesOf(controlTexts, controlWidth)).filter(lines => lines > c.lines).length;
    expect(control, `some generated strings take more than N lines at ${controlWidth}px, where the error holds`).toBeGreaterThan(0);
    let checked = 0, most = 0;
    for (const w of [from, from + 0.5, from + 7]) {
      const texts = textsFor(w), counts = await linesOf(texts, w);
      counts.forEach((lines, k) => { most = Math.max(most, lines); expect(lines, `${JSON.stringify(texts[k])} at ${w}px`).toBeLessThanOrEqual(c.lines); checked++; });
    }
    test.info().annotations.push({type: 'measured', description: `${errors} witness widths over ${c.lines} lines; control ${control}/600 over at ${controlWidth}px; ${checked} strings at most ${most} lines from ${from}px`});
  });
}
