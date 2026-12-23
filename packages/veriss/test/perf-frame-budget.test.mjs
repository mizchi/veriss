// Time budget for a shape that once made the frame occlusion check take minutes. The budget is generous (many times
// the time on a laptop) so it only catches a blow-up, not noise; region.test.mjs states the structural property.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const overlay = {name: 'overlay', inlineSize: 0, blockSize: 0}, classic = {name: 'classic', inlineSize: 15, blockSize: 15};

// A frame in a bordered overflow: hidden device box, under a fixed bar of two buttons (z-index 100), on a phone-sized
// 2-D viewport domain. The frame is a covered side (U_A11Y_FRAME_OCCLUDED): its pieces were cut by the cover's region,
// itself intersected with the target's, and each intersection appended every edge again, so a cover region held
// 200+ copies of 3 edges and each subtraction cost minutes.
test('a frame under a fixed button bar on a 2-D domain: regions keep one copy of each edge (time budget)', () => {
  const html = `<html lang="en"><body><main><div class="page"><div class="tools"><button aria-label="Settings"></button><button aria-label="Reload"></button></div>
<div class="stage"><div class="device"><div class="bar"></div><iframe class="screen" title="preview" src="about:blank"></iframe></div></div></div></main></body></html>`;
  const css = '*,*:before,*:after{box-sizing:border-box}html,body{margin:0;padding:0}html{overflow-y:auto}.page{width:100%;position:relative;background:#eee}'
    + '.tools{position:fixed;right:30px;bottom:30px;z-index:100;display:flex;justify-content:flex-end}'
    + '.tools button{appearance:none;display:block;margin:0 0 0 10px;padding:0;border:0;min-width:0;min-height:0;width:40px;height:40px;border-radius:50%;background-color:#444;color:#fff}'
    + '.tools button:first-child{margin-left:0}.stage{padding:40px 0;position:relative}'
    + '.device{width:375px;margin:0 auto;border:12px solid #ccc;overflow:hidden;position:relative;background:#fff}.bar{height:44px;background:#f5f5f5}.screen{display:block;width:100%;height:667px;border:none}';
  const started = performance.now();
  const r = analyzeHTML(html, {name: 'P', css, viewport: {min: 375, max: 400, height: {min: 600, max: 650}}, integrity: true, accessibility: true, scrollbars: [overlay, classic]});
  const elapsed = performance.now() - started;
  // Generous: seconds once each edge is kept once (about 7 minutes before).
  assert.ok(elapsed < 60000, `took ${Math.round(elapsed)} ms`);
  assert.ok(r.diagnostics.some(d => d.code === 'U_A11Y_FRAME_OCCLUDED' && d.box === '.screen' && d.frame), JSON.stringify(r.diagnostics.map(d => d.code)));
});
