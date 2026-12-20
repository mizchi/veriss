// veriss over a compiled layout (models/style/check.ts): a slot's text contract becomes veriss's `boxes` entry and the
// item's font, and veriss decides over the viewport range whether the text fits. The range it reports is checked against
// Chromium in e2e/layout-style-text.spec.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { cell, flex, fr, grid, item, slot } from '../models/style/layout.ts';
import { compile } from '../models/style/render.ts';
import { check } from '../models/style/check.ts';

const font = { family: 'Roboto', size: 16, lineHeight: 24 };
const fonts = { Roboto: { file: fileURLToPath(new URL('../packages/veriss/text-metrics/fixtures/roboto-variable.ttf', import.meta.url)) } };
export const card = title => grid({ columns: [96, fr(1)], rows: [24, 72], columnGap: 12 }, [
  cell({ column: [1, 2], row: [1, 3] }, slot('avatar')),
  cell({ column: [2, 3], row: [1, 2] }, slot('title', { font, wrap: 'one-line', content: title })),
  cell({ column: [2, 3], row: [2, 3] }, flex({ gap: 8 }, [item({ basis: 0, grow: 1 }, slot('body')), item({ basis: 80 }, slot('action', { font, wrap: 'nowrap', characters: 'OpenSave', maxLength: 6 }))])),
]);
const viewport = { min: 320, max: 1280 };

test('a text contract becomes veriss\'s boxes entry and the item\'s font', () => {
  const sheet = compile(card('Title'), 'card');
  assert.deepEqual(sheet.boxes, {
    '.card-1': { text: { font: { weight: 400, ...font }, content: 'Title' }, wrap: 'one-line' },
    '.card-4': { text: { font: { weight: 400, ...font }, characters: 'OpenSave', maxLength: 6 }, wrap: 'nowrap' },
  });
  assert.ok(sheet.css.endsWith('.card-1{font:400 16px/24px "Roboto"}.card-4{font:400 16px/24px "Roboto";white-space:nowrap}'), sheet.css);
});

test('a title that fits one line at every width is verified', async () => {
  const r = await check(compile(card('Title'), 'card'), { viewport, fonts });
  assert.equal(r.status, 'verified', JSON.stringify(r.diagnostics.filter(d => d.severity !== 'info')));
});

test('a title too long for one line is reported over the widths where it wraps', async () => {
  const r = await check(compile(card('A title that is far too long for one line on a phone'), 'card'), { viewport, fonts });
  assert.equal(r.status, 'violated');
  const found = r.diagnostics.filter(d => d.severity === 'error');
  assert.deepEqual(found.map(d => [d.code, d.box, d.range.min]), [['E_LAYOUT_CONTENT', '.card-1', 320]]);
  assert.ok(found[0].range.max > 440 && found[0].range.max < 460, String(found[0].range.max));
});

test('a slot with a fixed string takes no other text', async () => {
  await assert.rejects(check(compile(card('Title'), 'card'), { viewport, fonts, slots: { title: 'Other' } }), /fixes its text to "Title"/);
});
