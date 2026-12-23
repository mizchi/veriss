import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {brotliCompressSync, gzipSync} from 'node:zlib';
import {generateSkeleton, packSkeleton} from 'veriss/skeleton';
import {unpackSkeleton} from 'veriss/skeleton/compact';

const viewport = {min: 320, max: 1024, height: {min: 400, max: 900}};
const sheet = '*{box-sizing:border-box;margin:0}.cards{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}header{height:34px}footer{height:100px}';
function fixture(count, css) {
  const cards = Array.from({length: count}, (_, i) => '<div data-veriss="skeleton: placeholder" class="p' + i + '"></div>').join('');
  const html = '<html><body><header></header><main data-veriss="skeleton: outlet"><section class="cards">' + cards + '</section></main><footer></footer></body></html>';
  return generateSkeleton(html, {css: sheet + css, viewport});
}

test('compact plans reduce both the raw JSON and its HTTP transfer encodings', async t => {
  for (const plan of [generateSkeleton('<main></main>', {css: '*{margin:0}', viewport}),
    fixture(2, '.p0{height:20vw}.p1{height:52px}@media(min-width:600px){.p1{height:100px}}'),
    fixture(12, '.cards{grid-template-columns:repeat(3,minmax(0,1fr))}.cards>div{height:44px}'),
    fixture(4, '.cards>div{height:32px}@media(min-width:500px){.p1{height:80px}}@media(min-width:700px){.p3{height:140px}}')]) {
    assert.equal(plan.status, 'ready');
    const raw = JSON.stringify(plan), packed = JSON.stringify(packSkeleton(plan));
    assert.deepEqual(unpackSkeleton(JSON.parse(packed)), plan);
    assert.ok(Buffer.byteLength(packed) < Buffer.byteLength(raw) / 2);
    assert.ok(gzipSync(packed, {level: 9}).length < gzipSync(raw, {level: 9}).length);
    assert.ok(brotliCompressSync(packed).length < brotliCompressSync(raw).length);
    assert.equal(JSON.stringify(packSkeleton(plan)), packed);
    await t.annotate(JSON.stringify({parts: plan.parts, json: [raw.length, packed.length],
      gzip: [raw, packed].map(s => gzipSync(s, {level: 9}).length), brotli: [raw, packed].map(s => brotliCompressSync(s).length)}));
  }
});

test('literal CSS, JSON escapes and Unicode survive a round trip', () => {
  let seed = 317;
  const chars = 'ABCxyz~$"\\雪😀!;{}09';
  for (let n = 0; n < 100; n++) {
    let css = '';
    for (let i = 0; i < n; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      css += Array.from(chars)[seed % Array.from(chars).length];
    }
    const plan = {status: 'ready', parts: n, css: css + 'i:nth-child(1){height:44px}'.repeat(n % 3)};
    const packed = packSkeleton(plan);
    assert.deepEqual(unpackSkeleton(JSON.parse(JSON.stringify(packed))), plan);
    assert.ok(Buffer.byteLength(JSON.stringify(packed)) <= Buffer.byteLength(JSON.stringify(plan)));
  }
});

test('invalid or unsupported wire records cannot be mistaken for CSS', () => {
  for (const input of [null, [], [9, 1, ''], [0, -1, ''], [0, 1, '', 'extra'], [1, 1, '~'], [1, 1, 'z'], [1, 1, '', 1]]) {
    assert.throws(() => unpackSkeleton(input), TypeError);
  }
  assert.throws(() => packSkeleton({status: 'unknown', reasons: []}), TypeError);
});

test('standalone CSS factors recurring grid geometry while retaining selector specificity', () => {
  const plan = fixture(12, '.cards{grid-template-columns:repeat(3,minmax(0,1fr))}.cards>div{height:44px}');
  assert.match(plan.css, /i:nth-child\(3n\)/);
  assert.equal(plan.css.match(/height:44px/g).length, 1);
});

test('persisted v1 words, escapes and per-route aliases stay decodable', () => {
  const allWords = unpackSkeleton([1, 0, 'ABCDEFGHIJKLMNOPQRSTUVWXYZa']).css;
  assert.equal(createHash('sha256').update(allWords).digest('hex'), '2a082d762b4e2fb7d664f106465f9b5961e1bf2b9b8a45d0bff2de088758bb58');
  assert.equal(unpackSkeleton([1, 3, 'b~A~~b', 'O20PT128Q)']).css, 'calc(20cqw + 128px)A~calc(20cqw + 128px)');
  const css = Array.from({length: 12}, (_, i) => 'i:nth-child(' + i + '){height:calc(20cqw + 128px);top:' + i + 'px}').join('');
  const plan = {status: 'ready', parts: 12, css};
  const packed = packSkeleton(plan);
  assert.ok(packed.length > 3);
  assert.deepEqual(unpackSkeleton(packed), plan);
});
