import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.ts';

// A repeat(auto-fill | auto-fit, …) grid inside a bare fr column: its min-content width is one track (measured in
// Chromium, Firefox and WebKit). A min(L, 100%) track is cyclic there, so it is as wide as its items need.
const run = (tracks, {items = '<div class="c"></div>'.repeat(3), css = '', outer = 'grid-template-columns:1fr', min = 320} = {}) => analyzeHTML(`<html lang="en"><body><div class="o"><div class="g">${items}</div></div></body></html>`,
  {name: 'P', css: `body{margin:0}.o{display:grid;${outer}}.g{display:grid;grid-template-columns:${tracks}}${css}`, viewport: {min, max: 1280}});
const overflowsBelow = report => Math.max(0, ...report.diagnostics.filter(d => d.code.startsWith('E_LAYOUT')).map(d => d.range.max));

test('a px track: the parent column is at least one track and the padding', () => {
  for (const tracks of ['repeat(auto-fill,400px)', 'repeat(auto-fill,minmax(400px,1fr))', 'repeat(auto-fit,minmax(400px,1fr))', 'repeat(auto-fit,400px)']) for (const outer of ['grid-template-columns:1fr', '']) {
    assert.equal(run(tracks, {outer, min: 400}).status, 'verified', `${tracks} ${outer}`);
    assert.equal(overflowsBelow(run(tracks, {outer})), 400, `${tracks} ${outer}`);
    assert.equal(overflowsBelow(run(tracks, {outer, css: '.g{padding:0 8px;gap:10px}'})), 416, `${tracks} ${outer}`);
    // Not wider for its items.
    assert.equal(overflowsBelow(run(tracks, {outer, items: '<div class="c z"></div>'.repeat(3), css: '.z{min-width:0}'})), 400);
  }
});

test('a min(L, 100%) track: the parent column is at least what an item needs', () => {
  const tracks = 'repeat(auto-fill,minmax(min(400px,100%),1fr))';
  assert.equal(run(tracks).status, 'verified');
  assert.equal(run('repeat(auto-fill,minmax(min(100%,25rem),1fr))', {css: 'html{font-size:16px}'}).status, 'verified');
  const items = '<div class="c"><div class="b"></div></div>'.repeat(3);
  assert.equal(overflowsBelow(run(tracks, {items, css: '.b{width:350px}'})), 350);
  assert.equal(overflowsBelow(run(tracks, {items, css: '.b{width:350px}.g{padding:0 8px;gap:10px}'})), 366);
});

test('what adds columns, or was not measured, stays Unknown', () => {
  const tracks = 'repeat(auto-fill,minmax(100px,1fr))';
  assert.equal(run(tracks, {css: '.c{grid-column:span 2}'}).status, 'unknown');
  assert.equal(run(tracks, {css: '.g{grid-auto-flow:column}'}).status, 'unknown');
  for (const outer of ['grid-template-columns:auto 1fr', 'grid-template-columns:max-content', 'display:flex']) {
    const report = run(tracks, {outer});
    assert.equal(report.status, 'unknown', outer);
    assert.match(report.diagnostics[0].message, /auto-fill/, outer);
  }
});

test('a max-width or a min-width sets the number of tracks: Unknown', () => {
  const wrapped = (tracks, css) => analyzeHTML(`<html lang="en"><body><div class="o"><div><div class="g"><div></div><div></div><div></div></div></div></div></body></html>`,
    {name: 'P', css: `body{margin:0}.o{display:grid;grid-template-columns:1fr}.g{display:grid;grid-template-columns:${tracks};${css}}`, viewport: {min: 200, max: 1280}}).status;
  for (const tracks of ['repeat(auto-fill,100px)', 'repeat(auto-fit,minmax(100px,1fr))', 'repeat(auto-fill,minmax(min(100px,100%),1fr))']) {
    // Three 100px tracks under a 350px max-width: 300px, not 100px.
    assert.equal(run(tracks, {css: '.g{max-width:350px}', min: 200}).status, 'unknown', tracks);
    for (const css of ['max-width:350px', 'max-width:80%', 'min-width:250px']) assert.equal(wrapped(tracks, css), 'unknown', `${tracks} ${css}`);
    assert.equal(wrapped(tracks, ''), 'verified', tracks);
    assert.equal(wrapped(tracks, 'min-width:0'), 'verified', tracks);
  }
});

test('an auto-fit grid with no item in flow collapses its tracks: Unknown', () => {
  for (const items of ['', '<div class="h"></div>']) {
    assert.equal(run('repeat(auto-fit,400px)', {items, css: '.h{display:none}'}).status, 'unknown', items);
    // auto-fill keeps them.
    assert.equal(overflowsBelow(run('repeat(auto-fill,400px)', {items, css: '.h{display:none}'})), 400, items);
  }
});
