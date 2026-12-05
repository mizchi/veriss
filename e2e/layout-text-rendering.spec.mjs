// text-rendering: optimizeLegibility and geometricPrecision lay text out as auto does: kerning and ligatures, which the
// text metrics' shaping applies, are already on under auto (packages/veriss/test/text-rendering.test.mjs). Measured on
// blocks of text in Roboto, Noto Sans JP, Arabic and Hebrew at whole and fractional sizes, with normal and explicit
// line-height: the same width and height (to 1e-4px) in Chromium, Firefox and WebKit. optimizeSpeed is not (it turns
// kerning and ligatures off in Chromium and WebKit) and stays Unknown. WebKit also applies a font's Apple Advanced
// Typography tables (morx, kerx, trak) under optimizeLegibility, in every script (measured with macOS fonts: PingFang,
// Hoefler Text, Apple Chancery, Skia were wider or narrower; the fixture fonts here have none): the engine decides
// optimizeLegibility only with a font known to carry none.
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';

const fixtures = new URL('../packages/veriss/text-metrics/fixtures/', import.meta.url);
const fonts = {Roboto: 'roboto-variable.ttf', JP: 'japanese-variable.ttf', AR: 'arabic-variable.ttf', HE: 'hebrew-variable.ttf'};
const face = Object.entries(fonts).map(([name, file]) => `@font-face{font-family:"${name}";src:url(data:font/ttf;base64,${readFileSync(new URL(file, fixtures)).toString('base64')})}`).join('');
const texts = {Roboto: ['AVATAR Wave To Yo', 'office affluent fifty flow', 'LT AV Tj fj ffl', 'Save changes'], JP: ['日本語です。', 'カーニングのテスト'], AR: ['مرحبا بالعالم'], HE: ['שלום עולם']};
const sizes = [9, 12, 13.33, 14, 15.5, 16, 21.7, 32];
const modes = ['auto', 'optimizelegibility', 'geometricprecision'];

test('optimizeLegibility and geometricPrecision give text the widths and heights of auto', async ({page}) => {
  let html = '';
  for (const [font, list] of Object.entries(texts)) for (const text of list) for (const size of sizes) for (const lh of ['normal', '1.5']) for (const mode of modes)
    html += `<div data-k="${font}|${size}|${lh}|${text}" data-m="${mode}" style="display:flow-root;width:max-content;font-family:${font};font-size:${size}px;line-height:${lh};text-rendering:${mode};white-space:pre">${text}</div>`;
  await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${face}</style></head><body>${html}</body></html>`);
  // Every face loaded before measuring (document.fonts.ready alone can settle before a data: face is in use).
  await page.evaluate(async () => { await Promise.all([...document.fonts].map(face => face.load())); await document.fonts.ready; });
  const rows = await page.evaluate(() => [...document.querySelectorAll('div[data-k]')].map(d => { const r = d.getBoundingClientRect(); return [d.dataset.k, d.dataset.m, r.width, r.height]; }));
  const auto = new Map(rows.filter(r => r[1] === 'auto').map(r => [r[0], r]));
  let compared = 0;
  for (const [key, mode, width, height] of rows.filter(r => r[1] !== 'auto')) {
    const [, , w, h] = auto.get(key);
    expect(Math.abs(width - w), `${key} ${mode} width`).toBeLessThanOrEqual(1e-4);
    expect(Math.abs(height - h), `${key} ${mode} height`).toBeLessThanOrEqual(1e-4);
    compared++;
  }
  expect(compared).toBe(Object.values(texts).flat().length * sizes.length * 2 * 2);
});
