// An iframe is interactive content (the user scrolls, taps and types inside it), so a box that takes the pointer and is
// painted over part of it hides and blocks that part, as for a control. Its content is not analysed (the covered part
// may be blank), so the finding is Unknown: U_A11Y_FRAME_OCCLUDED (a cover that paints) and
// U_A11Y_FRAME_INVISIBLE_BLOCKER (a cover that paints nothing), with `frame: true`. From a preview page where fixed
// settings buttons sat over the bottom of a phone-preview iframe at narrow widths.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const viewport = {min: 320, max: 1280, height: {min: 600, max: 900}};
const run = (body, css) => analyzeHTML(`<html lang="en"><body><main>${body}</main></body></html>`, {
  name: 'P', viewport, accessibility: true, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
  css: '*{margin:0;box-sizing:border-box}button{border:0;padding:0}.f{display:block;width:300px;height:400px;border:0}' + css,
});
const find = (report, code) => report.diagnostics.filter(d => d.code === code);
const frameCodes = ['U_A11Y_FRAME_OCCLUDED', 'U_A11Y_FRAME_INVISIBLE_BLOCKER'];
const frameFindings = report => report.diagnostics.filter(d => frameCodes.includes(d.code));
const all = report => JSON.stringify(report.diagnostics.map(d => `${d.code}(${d.box})`));
const frame = '<iframe class="f" title="Preview" src="about:blank"></iframe>';
// A fixed button at the top-left corner of the viewport, over the frame's top-left corner.
const fixedButton = '.b{position:fixed;left:250px;top:350px;width:100px;height:100px;background:#333;z-index:10}';

test('a fixed button painted over part of a frame: U_A11Y_FRAME_OCCLUDED', () => {
  const r = run(`${frame}<button class="b" aria-label="Settings"></button>`, fixedButton);
  const hits = find(r, 'U_A11Y_FRAME_OCCLUDED');
  assert.ok(hits.length > 0, all(r));
  assert.ok(hits.every(d => d.box === '.f' && d.frame === true && d.severity === 'unknown' && typeof d.cover === 'string' && d.rule === 'occluded-target'), JSON.stringify(hits));
  assert.match(hits[0].message, /content is not analysed/);
  // Not an error: the frame is no control, and what it shows there is not known.
  assert.equal(find(r, 'E_A11Y_OCCLUDED').filter(d => d.box === '.f').length, 0);
  assert.equal(r.status, 'unknown');
});

test('a button beside the frame, or painted under it, does not occlude the frame', () => {
  const beside = run(`${frame}<button class="b" aria-label="Settings"></button>`, '.b{position:fixed;left:400px;top:0;width:100px;height:100px;background:#333}');
  assert.deepEqual(frameFindings(beside), [], all(beside));
  // The frame is painted above the button: the button is the one covered (E_A11Y_OCCLUDED, by the frame).
  const under = run(`<div class="w">${frame}<button class="b" aria-label="Settings"></button></div>`, '.w{position:relative}.f{position:relative;z-index:2}.b{position:absolute;left:250px;top:350px;width:100px;height:100px;background:#333;z-index:1}');
  assert.deepEqual(frameFindings(under), [], all(under));
  assert.ok(find(under, 'E_A11Y_OCCLUDED').some(d => d.box === '.b' && d.cover.endsWith('/0')), all(under));
});

test('a cover with pointer-events: none does not occlude the frame', () => {
  const r = run(`${frame}<div class="b"></div>`, fixedButton + '.b{pointer-events:none}');
  assert.deepEqual(frameFindings(r), [], all(r));
});

test('a cover that paints nothing over the frame: U_A11Y_FRAME_INVISIBLE_BLOCKER', () => {
  const r = run(`${frame}<div class="b"></div>`, '.b{position:fixed;left:0;top:0;width:200px;height:200px}');
  const hits = find(r, 'U_A11Y_FRAME_INVISIBLE_BLOCKER');
  assert.ok(hits.length > 0, all(r));
  assert.ok(hits.every(d => d.box === '.f' && d.frame === true && d.rule === 'invisible-blocker' && d.why), JSON.stringify(hits));
  assert.equal(find(r, 'U_A11Y_FRAME_OCCLUDED').length, 0, all(r));
  // opacity 0 on a painted cover, likewise.
  const ghost = run(`${frame}<div class="b"></div>`, fixedButton + '.b{opacity:0}');
  assert.ok(find(ghost, 'U_A11Y_FRAME_INVISIBLE_BLOCKER').some(d => d.why === 'opacity 0'), all(ghost));
});

test('a frame that takes no input or shows nothing is no target', () => {
  for (const [name, attrs, css] of [
    ['pointer-events: none', '', '.f{pointer-events:none}'],
    ['opacity 0', '', '.f{opacity:0}'],
    ['visibility: hidden', '', '.f{visibility:hidden}'],
    ['inert', ' inert', ''],
    ['decorative (aria-hidden, tabindex=-1)', ' aria-hidden="true" tabindex="-1"', ''],
  ]) {
    const r = run(`<iframe class="f" title="Preview" src="about:blank"${attrs}></iframe><button class="b" aria-label="Settings"></button>`, fixedButton + css);
    assert.deepEqual(frameFindings(r), [], `${name}: ${all(r)}`);
  }
  // aria-hidden alone keeps the frame in the pointer's reach (and in the tab order): still a target.
  const hidden = run(`<iframe class="f" title="Preview" src="about:blank" aria-hidden="true"></iframe><button class="b" aria-label="Settings"></button>`, fixedButton);
  assert.ok(find(hidden, 'U_A11Y_FRAME_OCCLUDED').length > 0, all(hidden));
});

test('a control placed on the frame (inside its box, positioned with it) is part of the design; a fixed one is not', () => {
  // An ad slot's close button on the corner of its frame.
  const slot = run(`<div class="slot">${frame}<button class="x" aria-label="Close"></button></div>`,
    '.slot{position:relative;width:300px}.x{position:absolute;top:4px;right:4px;width:24px;height:24px;background:#000}');
  assert.deepEqual(frameFindings(slot), [], all(slot));
  // A clickable div (cursor: pointer) on the frame, likewise.
  const look = run(`<div class="slot">${frame}<div class="x"></div></div>`,
    '.slot{position:relative;width:300px}.x{position:absolute;top:4px;right:4px;width:24px;height:24px;background:#000;cursor:pointer}');
  assert.deepEqual(frameFindings(look), [], all(look));
  // A fixed button follows the viewport, not the frame: lying inside the frame's box it still covers it.
  const fixed = run(`${frame}<button class="b" aria-label="Settings"></button>`, '.b{position:fixed;left:100px;top:100px;width:40px;height:40px;background:#333}');
  assert.ok(find(fixed, 'U_A11Y_FRAME_OCCLUDED').length > 0, all(fixed));
  // A box that is part of no control and does not look clickable (a caption bar over the frame) covers it.
  const bar = run(`<div class="slot">${frame}<div class="cap"></div></div>`,
    '.slot{position:relative;width:300px}.cap{position:absolute;left:0;right:0;bottom:0;height:40px;background:#000}');
  assert.ok(find(bar, 'U_A11Y_FRAME_OCCLUDED').length > 0, all(bar));
});

test('a frame is not a covered page control for the click trap, and a frame inside an open modal dialog is not covered by the page', () => {
  // A full-viewport sheet over the frame alone: the frame is covered (Unknown), but no control of the page is trapped.
  const sheet = run(`${frame}<div class="sheet"></div>`, '.sheet{position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:10}');
  assert.ok(find(sheet, 'U_A11Y_FRAME_OCCLUDED').length > 0, all(sheet));
  assert.deepEqual([...find(sheet, 'E_A11Y_CLICK_TRAP'), ...find(sheet, 'U_A11Y_CLICK_TRAP')], [], all(sheet));
  // A frame outside an open aria-modal dialog, where the dialog renders: covered by intent.
  const modal = run(`${frame}<div class="d" role="dialog" aria-modal="true" aria-label="Dialog"><button aria-label="Close" class="c">x</button></div>`,
    '.d{position:fixed;left:0;top:0;width:500px;height:500px;background:#fff;z-index:10}.c{display:block;width:40px;height:40px}');
  assert.deepEqual(frameFindings(modal), [], all(modal));
});

test('a frame inside an overflow: hidden box under a fixed button: covered at the initial scroll position', () => {
  // The preview page: the phone frame in a box that clips its overflow, the settings buttons fixed at the bottom right.
  const r = analyzeHTML(`<html lang="en"><body><main><div class="buttons"><button aria-label="Settings"></button><button aria-label="Reload"></button></div>
    <div class="mode"><div class="inner"><div class="bar"></div><iframe class="f" title="Preview" src="about:blank"></iframe></div></div></main></body></html>`, {
    name: 'P', viewport: {min: 541, max: 690, height: {min: 700, max: 800}}, accessibility: true, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
    css: '*{box-sizing:border-box;margin:0}.buttons{position:fixed;right:30px;bottom:30px;z-index:100;display:flex}.buttons button{display:block;width:40px;height:40px;margin-left:10px;padding:0;border:0;border-radius:50%;background:#444}'
      + '.mode{padding:40px 0;position:relative}.inner{width:375px;margin:0 auto;border:12px solid #ccc;overflow:hidden;position:relative;background:#fff}.bar{height:44px;background:#eee}.f{display:block;width:100%;height:667px;border:0}',
  });
  const hits = find(r, 'U_A11Y_FRAME_OCCLUDED').filter(d => d.box === '.f');
  assert.ok(hits.length > 0, all(r));
  // Only the narrow end: the buttons' box starts at vw − 130, the frame ends at vw / 2 + 175.5, so they meet below 611px.
  assert.deepEqual(hits.map(d => [d.range.minExact, d.range.maxExact, d.range.maxInclusive]), [['541', '611', false]]);
  assert.ok(hits.every(d => d.frame === true && d.scrollOffset === 0), JSON.stringify(hits));
});

test('a frame inside an overflow: hidden box under a static sibling that paints, with no page control: covered at the initial scroll position', () => {
  // The frame overflows a zero-height wrapper; the next block's background is painted after it (both in flow, neither
  // layered), so it covers the frame. Nothing in the first pass places them, and no control or layer asks for offset 0.
  const page = hidden => run(`<div class="${hidden ? 'h' : ''}"><div class="z">${frame}</div><div class="c"></div></div>`,
    '.h{overflow:hidden;width:300px}.z{height:0}.c{height:100px;background:#000}');
  assert.ok(find(page(false), 'U_A11Y_FRAME_OCCLUDED').some(d => d.box === '.f'), all(page(false)));
  const r = page(true);
  const hits = find(r, 'U_A11Y_FRAME_OCCLUDED').filter(d => d.box === '.f');
  assert.ok(hits.length > 0, all(r));
  assert.ok(hits.every(d => d.frame === true && d.scrollOffset === 0 && d.cover.length > 0), JSON.stringify(hits));
  // A frame that takes no pointer stays no target there too.
  const none = run(`<div class="h"><div class="z">${frame}</div><div class="c"></div></div>`, '.h{overflow:hidden;width:300px}.z{height:0}.c{height:100px;background:#000}.f{pointer-events:none}');
  assert.deepEqual(frameFindings(none), [], all(none));
});
