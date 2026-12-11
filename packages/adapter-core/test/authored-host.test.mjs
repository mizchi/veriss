import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeStates} from '../src/index.mjs';
import {loadTextMetrics} from '../../veriss/src/text-node.mjs';

// host: how the page places the component's root. A component is checked in a block body by default (it fills the
// viewport's width); host: fit puts it in a flex row (content-sized, as a button or a tag is placed), and
// host: fill <min> <max> gives it an allocated width of that range instead of the viewport's.
const file = fileURLToPath(new URL('../../veriss/text-metrics/fixtures/roboto-variable.ttf', import.meta.url));
const fonts = {Roboto: {file}};
const pageCSS = '*{box-sizing:border-box;margin:0}';
const viewport = {min: 320, max: 800, height: {min: 600, max: 900}};
const run = (textMetrics, html, css, states) => analyzeStates({states: states ?? [{html, choices: {}}], css}, {pageCSS, viewport, assumeText: true, textMetrics, fonts});
const codes = r => [...new Set([...r.findings.map(f => f.code), ...r.unknowns.map(u => u.code), ...r.states.flatMap(s => s.report.diagnostics.map(d => d.code))])];

const buttonCSS = '.btn{display:inline-flex;align-items:center;gap:8px;height:44px;padding:0 16px;border:0;background:#1d4ed8;color:#fff;font-family:Roboto;font-size:16px;line-height:24px;font-weight:400}.icon{flex:none;width:16px;height:16px}.label{white-space:nowrap}';
const button = attrs => `<button class="btn" type="button" ${attrs}><svg class="icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"></svg><span class="label">Save changes</span></button>`;

test('host: fit places an inline-level component as a flex item; without it, alone in a block body, it is Unknown', async () => {
  const textMetrics = await loadTextMetrics({fonts});
  const plain = run(textMetrics, button(''), buttonCSS);
  assert.equal(plain.status, 'unknown');
  assert.ok(codes(plain).includes('U_LAYOUT_INLINE'), codes(plain).join());
  for (const [html, css] of [[button('data-veriss="host: fit"'), buttonCSS], [button(''), buttonCSS + '@veriss .btn { host: fit }']]) {
    const r = run(textMetrics, html, css);
    assert.equal(r.status, 'verified', JSON.stringify([...r.unknowns, ...r.findings].map(f => f.message)));
  }
});

const cardCSS = '.card{display:grid;grid-template-columns:minmax(0,1fr);padding:0}.media{width:360px;height:40px}';
const card = host => `<div class="card"${host ? ` data-veriss="host: ${host}"` : ''}><div class="media"></div></div>`;

test('host: fill <min> <max> checks the allocated widths of that range instead of the viewport', async () => {
  const textMetrics = await loadTextMetrics({fonts});
  // A 360px box overflows at 320px wide (the viewport's minimum), and fits a slot of 360px to 400px.
  assert.equal(run(textMetrics, card(''), cardCSS).status, 'violated');
  assert.equal(run(textMetrics, card('fill 280px 400px'), cardCSS).status, 'violated');
  assert.equal(run(textMetrics, card('fill 360px 400px'), cardCSS).status, 'verified');
  // host: fill alone is the default placement: the viewport's width.
  assert.equal(run(textMetrics, card('fill'), cardCSS).status, 'violated');
});

test('host: fill with a range is Unknown where the CSS depends on the viewport (the slot is not the viewport)', async () => {
  const textMetrics = await loadTextMetrics({fonts});
  for (const extra of ['@media (min-width: 600px){.card{padding:8px}}', '.card{max-width:90vw}', '.card{position:fixed;top:0;left:0}']) {
    const r = run(textMetrics, card('fill 360px 400px'), cardCSS + extra);
    assert.equal(r.status, 'unknown', extra);
    assert.ok(codes(r).includes('U_LAYOUT_HOST'), `${extra}: ${codes(r)}`);
  }
});

test('host is for the component root, written the same in every state; a bad value is a syntax error', async () => {
  const textMetrics = await loadTextMetrics({fonts});
  const inner = run(textMetrics, '<div class="card"><div class="media" data-veriss="host: fit"></div></div>', cardCSS);
  assert.ok(codes(inner).includes('E_CONTRACT_SYNTAX'), codes(inner).join());
  const split = run(textMetrics, null, cardCSS, [{html: card('fit'), choices: {open: true}}, {html: card(''), choices: {open: false}}]);
  assert.ok(codes(split).includes('E_CONTRACT_CONFLICT'), codes(split).join());
  for (const bad of ['stretch', 'fill 400px 360px', 'fill 50%', 'fit 300px']) {
    const r = run(textMetrics, card(bad), cardCSS);
    assert.ok(codes(r).includes('E_CONTRACT_SYNTAX'), `${bad}: ${codes(r)}`);
  }
});

test('a state that renders no root ({#if open} closed) is not a root without a host: no conflict', async () => {
  const textMetrics = await loadTextMetrics({fonts});
  const css = '.panel{display:block;padding:16px;background:#fff;color:#000;font-family:Roboto;font-size:16px;line-height:24px}';
  const r = run(textMetrics, null, css, [{html: '<div class="panel" data-veriss="host: fill"></div>', choices: {open: true}}, {html: '', choices: {open: false}}]);
  assert.ok(!codes(r).includes('E_CONTRACT_CONFLICT'), codes(r).join());
  assert.notEqual(r.status, 'violated', JSON.stringify(r.findings.map(f => f.message)));
  // A root rendered without a host in another state still conflicts.
  const other = run(textMetrics, null, css, [{html: '<div class="panel" data-veriss="host: fill"></div>', choices: {open: true}}, {html: '<div class="panel"></div>', choices: {open: false}}]);
  assert.ok(codes(other).includes('E_CONTRACT_CONFLICT'), codes(other).join());
});
