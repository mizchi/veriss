import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {generateSkeleton} from 'veriss/skeleton';

const viewport = {min: 320, max: 900, height: {min: 400, max: 900}};
const html = '<main><section><div class="hero" data-veriss="skeleton: placeholder"></div><div class="story" data-veriss="skeleton: placeholder"></div></section></main>';
const css = '*{margin:0}.hero{height:20vw;background:url(/hero.svg)}.story{height:40px;color:red}@media(min-width:600px){.story{height:80px}}';

test('skeleton emits responsive geometry and no source content or paint', () => {
  const plan = generateSkeleton(html, {css, viewport});
  assert.equal(plan.status, 'ready', JSON.stringify(plan));
  assert.equal(plan.parts, 2);
  assert.doesNotMatch(plan.css, /hero|story|\.svg|url\(|red\b/);
  assert.match(plan.css, /20cqw/);
  assert.match(plan.css, /600px/);
  assert.deepEqual(plan, generateSkeleton(html, {css, viewport}));
});
test('unmeasured content and unsuitable outlet geometry remain unknown', () => {
  for (const [source, sheet] of [['<main><p>Unmeasured copy</p></main>', '*{margin:0}'],
    [html, css + 'main{padding:10px}'], [html, css + 'main{display:none}']]) {
    const plan = generateSkeleton(source, {css: sheet, viewport});
    assert.equal(plan.status, 'unknown');
    assert.ok(plan.reasons.length);
    assert.equal(plan.css, undefined);
  }
});

test('fallback rectangles follow direct children and decorative declarations do not grow the plan', () => {
  const source = '<main><div class="hero"></div><div class="story"></div></main>';
  const basic = generateSkeleton(source, {css, viewport});
  assert.equal(basic.parts, 2);
  assert.deepEqual(generateSkeleton(source, {css: css + '.hero{border-radius:12px;box-shadow:0 3px #bbb}', viewport}), basic);
  assert.equal(basic.css.match(/i:nth-child\(1\)/g).length, 1);
  assert.ok(basic.css.length < 500);
});

test('height breakpoints and a conditionally hidden part', () => {
  const p = generateSkeleton('<main><div class="a"></div><div class="b"></div></main>', {
    css: '*{margin:0}.a{height:10vh}.b{height:20px}@media(max-height:500px){.b{display:none}}', viewport,
  });
  assert.equal(p.status, 'ready', JSON.stringify(p));
  assert.match(p.css, /10vh/);
  assert.match(p.css, /height>500px/);
});

test('below-fold elements contribute to reserved height without adding placeholder CSS or nodes', () => {
  const result = generateSkeleton('<main><div class="cover"></div><div class="below"></div></main>', {
    css: '*{margin:0}.cover{height:910px}.below{height:40px}', viewport,
  });
  assert.equal(result.status, 'ready');
  assert.equal(result.parts, 1);
  assert.match(result.css, /height:950px/);
  assert.doesNotMatch(result.css, /nth-child\(2\)/);
});

test('document shells require one outlet and place its placeholders relative to that outlet', () => {
  const document = '<!doctype html><html><body><header></header><main data-veriss="skeleton: outlet"><div class="hero"></div></main><footer></footer></body></html>';
  const sheet = '*{margin:0}header{height:10vh}.hero{height:100px}footer{height:90px}';
  const options = {css: sheet, viewport};
  const p = generateSkeleton(document, options);
  assert.equal(p.status, 'ready');
  assert.equal(p.parts, 1);
  assert.doesNotMatch(p.css, /10vh|90px/);
  assert.equal(generateSkeleton(document.replace(' data-veriss="skeleton: outlet"', ''), options).status, 'unknown');
  assert.equal(generateSkeleton(document.replace('<footer>', '<footer data-veriss="skeleton: outlet">'), options).status, 'unknown');
});

test('real text and an image can reserve space without shipping the copy or asset URL', () => {
  const html = '<main><div><img alt="" src="/photo.png" width="160" height="90"></div><div class="title">News</div></main>';
  const p = generateSkeleton(html, {viewport, css: '*{margin:0}img{display:block}.title{font:16px/24px sans-serif;white-space:nowrap}',
    boxes: {'.title': {minInlineSize: 48, intrinsicBlockSize: 24, wrap: 'nowrap'}}, images: {'/photo.png': {width: 160, height: 90}}});
  assert.equal(p.status, 'ready');
  assert.match(p.css, /height:114px/);
  assert.doesNotMatch(JSON.stringify(p), /photo\.png|News/);
});

test('child margins collapsing out of the outlet would move the rest of the shell', () => {
  const shell = '<html><body><header></header><main data-veriss="skeleton: outlet"><article></article></main><footer></footer></body></html>';
  const css = '*{margin:0}header,footer{height:30px}article{height:100px;margin:20px 0 40px}';
  const plan = generateSkeleton(shell, {css, viewport});
  assert.equal(plan.status, 'unknown');
  assert.match(plan.reasons.join(' '), /margin/i);
  assert.equal(generateSkeleton(shell, {css: css + 'article{margin:0;padding:20px 0 40px}', viewport}).status, 'ready');
});

test('selectors must keep matching the same shell elements while a route is reserved', () => {
  const shell = '<html><body><header></header><main data-veriss="skeleton: outlet"><article class="hero"></article></main><footer></footer></body></html>';
  const css = '*{margin:0}header,footer{height:20px}.hero{height:100px}';
  for (const rule of ['body:has(.hero) header{height:60px}', 'main[aria-busy="true"] + footer{height:5px}']) {
    assert.equal(generateSkeleton(shell, {css: css + rule, viewport}).status, 'unknown', rule);
  }
  assert.equal(generateSkeleton(shell, {css: css + 'body:has(footer) header{height:60px}', viewport}).status, 'ready');
});
