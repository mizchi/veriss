// Layout values to elements (models/style/render.ts). The tree `render` builds is the HTML e2e/layout-lean-nest.spec.mjs
// checks against the Lean oracle (nestedHTML with the same classes and content), through a string factory and through
// React's createElement and Vue's h, whose SSR output is compared.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { cell, flex, fr, grid, item, slot } from '../models/style/layout.ts';
import { compile, render } from '../models/style/render.ts';
import { nestedCSS, nestedHTML, leaves } from '../models/layout/nest.mjs';

const card = grid({ columns: [96, fr(1)], rows: [24, 72], columnGap: 12 }, [
  cell({ column: [1, 2], row: [1, 3] }, slot('avatar')),
  cell({ column: [2, 3], row: [1, 2] }, slot('title')),
  cell({ column: [2, 3], row: [2, 3] }, flex({ gap: 8 }, [item({ basis: 0, grow: 1 }, slot('body')), item({ basis: 80 }, slot('action'))])),
]);
const slots = { avatar: '<img alt="">', title: 'A title', body: 'Some text', action: 'Open' };

// A string factory: the same markup nestedHTML writes.
const h = (type, props, ...children) => `<${type} class="${props.class}">${children.join('')}</${type}>`;

test('compile gives the CSS of the configuration, with the sheet\'s classes', () => {
  const sheet = compile(card, 'card');
  assert.equal(sheet.css, nestedCSS(sheet.config, { root: 'card', box: 'card-' }));
  assert.match(sheet.css, /^\.card\{display:grid;grid-template-columns:96px minmax\(0,1fr\)/);
});

test('render builds the HTML the e2e checks, with the content in the slots', () => {
  const sheet = compile(card, 'card');
  // Document order: avatar 0, title 1, the flex cell 2, body 3, action 4.
  const content = ['<img alt="">', 'A title', '', 'Some text', 'Open'];
  assert.deepEqual(leaves(sheet.config).map(l => l.index), [0, 1, 3, 4]);
  assert.equal(render(sheet, h, slots), nestedHTML(sheet.config, { root: 'card', box: 'card-', content: k => content[k] }));
});

test('render leaves a slot without content empty, and throws on a name no slot has', () => {
  const sheet = compile(card, 'card');
  assert.match(render(sheet, h, { title: 'Only' }), /<div class="card-0"><\/div><div class="card-1">Only<\/div>/);
  assert.throws(() => render(sheet, h, { titel: 'x' }), /no slot named "titel" \(slots: avatar, title, body, action\)/);
  assert.throws(() => compile(card, '1card'), /not a CSS class name/);
  assert.throws(() => compile(flex({}, [item({ basis: 1 })]), 'row'), /needs a height/);
});

const requireFrom = pkg => createRequire(new URL(`../packages/${pkg}/package.json`, import.meta.url));

test('React: createElement with className renders the same markup', () => {
  const require = requireFrom('react-adapter');
  const React = require('react'), { renderToStaticMarkup } = require('react-dom/server');
  const sheet = compile(card, 'card');
  const el = render(sheet, React.createElement, { ...slots, avatar: React.createElement('img', { alt: '' }) }, { classProp: 'className' });
  assert.equal(renderToStaticMarkup(el), render(sheet, h, { ...slots, avatar: '<img alt=""/>' }));
});

test('Vue: h renders the same markup through the server renderer', async () => {
  const require = requireFrom('vue-adapter');
  const { createSSRApp, h: vh } = require('vue'), { renderToString } = require('vue/server-renderer');
  const sheet = compile(card, 'card');
  const html = await renderToString(createSSRApp({ render: () => render(sheet, vh, { ...slots, avatar: vh('img', { alt: 'x' }) }) }));
  assert.equal(html, render(sheet, h, { ...slots, avatar: '<img alt="x">' }));
});
