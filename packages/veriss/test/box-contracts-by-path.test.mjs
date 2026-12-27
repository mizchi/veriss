// Contracts given by a box's path (boxesByPath), and what they say the widths were measured with (wrapping, font.stack).
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.ts';

const css = extra => `*{box-sizing:border-box;margin:0}.row{display:flex;width:100px}.label{font-family:NoSuchFont, "Arial";font-size:16px;line-height:20px}${extra}`;
const page = '<html lang="en"><body><div class="row"><span class="label">Stroke</span><span class="label">Fill</span></div></body></html>';
const run = (options, extra = '') => analyzeHTML(page, {name: 'P', css: css(extra), viewport: {min: 320, max: 1200}, ...options});
const needs = report => [...new Set(report.diagnostics.flatMap(d => d.needs ?? []).map(n => n.path))];
const font = {family: 'NoSuchFont', size: 16, lineHeight: 20};
// (Each Unknown names the next box whose width is missing.)
const paths = () => { const [first] = needs(run({})), [second] = needs(run({boxesByPath: {[first]: {minInlineSize: 10, maxInlineSize: 10}}})); return [first, second ?? first.replace(/\d+$/, n => Number(n) + 1)]; };

test('a contract by path is that box\'s alone, though its classes are shared', () => {
  const [a, b] = paths();
  const fits = run({boxesByPath: {[a]: {minInlineSize: 45, maxInlineSize: 45, font}, [b]: {minInlineSize: 25, maxInlineSize: 25, font}}});
  assert.equal(fits.status, 'verified', JSON.stringify(fits.diagnostics));
  const over = run({boxesByPath: {[a]: {minInlineSize: 45, maxInlineSize: 45, font}, [b]: {minInlineSize: 65, maxInlineSize: 65, font}}});
  assert.equal(over.status, 'violated');
});

test('a path no box has, and a box with a contract by selector too, are errors', () => {
  const [a] = paths();
  assert.throws(() => run({boxesByPath: {'P/9/9': {minInlineSize: 1}}}), /does not match a box/);
  assert.throws(() => run({boxes: {'.label': {minInlineSize: 1}}, boxesByPath: {[a]: {minInlineSize: 1}}}), /Ambiguous/);
  assert.throws(() => run({boxesByPath: []}), /Invalid box contracts/);
});

test('a container is not a violation by a width its text does not have there', () => {
  const [a, b] = paths(), one = {minInlineSize: 150, maxInlineSize: 150, font, wrapping: {whiteSpace: 'normal', overflowWrap: 'normal'}};
  for (const display of ['flex', 'grid', 'grid;grid-template-columns:auto auto']) for (const [d, code] of [['font-size:8px', 'U_LAYOUT_TEXT_FONT'], ['overflow-wrap:anywhere', 'U_LAYOUT_TEXT_METRICS']]) {
    const at = extra => run({boxesByPath: {[a]: one, [b]: one}}, `.row{display:${display}}${extra}`).diagnostics.map(x => x.code);
    assert.ok(at('').some(c => c.startsWith('E_')), `${display}: ${at('')}`);
    assert.deepEqual([...new Set(at(`.label{${d}}`))], [code], `${display} ${d}`);
  }
});

test('a width measured with other wrapping, or with another font list, is not used', () => {
  const [a, b] = paths(), wrapping = {whiteSpace: 'normal', overflowWrap: 'normal'};
  const status = (extra, more) => { const one = {minInlineSize: 20, maxInlineSize: 20, font, ...more}; return run({boxesByPath: {[a]: one, [b]: one}}, extra).status; };
  assert.equal(status('', {wrapping}), 'verified');
  assert.equal(status('.label{white-space:nowrap}', {wrapping}), 'unknown');
  assert.equal(status('.label{overflow-wrap:anywhere}', {wrapping}), 'unknown');
  const stack = list => ({font: {...font, stack: list}});
  assert.equal(status('', stack("NoSuchFont, 'arial'")), 'verified');
  assert.equal(status('', stack('NoSuchFont, monospace')), 'unknown');
  // A quoted generic name is a family of that name.
  assert.equal(status('.label{font-family:NoSuchFont, monospace}', stack('NoSuchFont, "monospace"')), 'unknown');
  assert.throws(() => status('', {wrapping: {whiteSpace: 1}}), /Invalid/);
});

// #231: a button's width measured in a browser. The analysis holds a control's UA font as a marker (its values are the
// browser's), so the contract says which of its values are the UA's.
const button = (contract, extra = '', more = {}, tag = 'button') => analyzeHTML(`<html lang="en"><body><div class="row"><${tag} class="i">abc</${tag}></div></body></html>`, {name: 'P', css: css(extra), viewport: {min: 320, max: 1200}, boxesByPath: {'P/0/0/0': {minInlineSize: 40, maxInlineSize: 40, ...contract}}, ...more});
const uaFont = {family: 'Arial', size: 13.3333, weight: 400, ua: ['family', 'size']};

test('a width measured in the UA control font holds only where the control keeps that font', () => {
  assert.equal(button({font: uaFont}).status, 'verified', JSON.stringify(button({font: uaFont}).diagnostics));
  for (const d of ['font-size:30px', 'font-size:13.3333px', 'font-family:Arial', 'font:inherit', 'font-weight:700']) for (const css of [`.i{${d}}`, `@media(max-width:600px){.i{${d}}}`])
    assert.equal(button({font: uaFont}, css).status, 'unknown', css);
  // And one measured in the author's font does not hold for the UA's, at the same px values.
  const own = {...uaFont, ua: undefined}; delete own.ua;
  assert.equal(button({font: own}).status, 'unknown');
  assert.equal(button({font: own}, '.i{font-family:Arial;font-size:13.3333px}').status, 'verified');
  assert.equal(button({font: {...own, size: 20, ua: ['family']}}, '.i{font-size:20px}').status, 'verified');
  assert.equal(button({font: {...uaFont, ua: ['size']}}, '.i{font-family:Arial}').status, 'verified');
});

test('the UA size is a control\'s only: a heading\'s follows its parent', () => {
  assert.equal(button({font: {...uaFont, weight: 700, ua: ['size']}}, '.i{font-family:Arial}', {}, 'h2').status, 'unknown');
});

test('a font without a line height gives widths only', () => {
  const wide = {family: 'Arial', size: 16, weight: 400};
  for (const lh of ['normal', '20px', '2']) assert.equal(button({font: wide}, `.i{font-family:Arial;font-size:16px;line-height:${lh}}`).status, 'verified', lh);
  assert.throws(() => button({font: wide, intrinsicBlockSize: 20}), /line ?height/i);
  assert.throws(() => button({font: {...wide, ua: ['weight']}}), /Invalid font/);
});
