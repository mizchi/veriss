// React renders adjacent text children as separate text nodes (renderToString puts `<!-- -->` between them),
// and Chromium starts a new shaping item at each: kerning across that edge may be lost.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeReact, expandReact} from '../src/index.mjs';
import {loadTextMetrics} from '../../veriss/src/text-node.mjs';

const fixtures = fileURLToPath(new URL('../../veriss/text-metrics/fixtures/', import.meta.url));
const metrics = await loadTextMetrics({fonts: {NotoJP: {file: fixtures + 'japanese-variable.ttf'}}});
const font = {family: 'NotoJP', size: 16, lineHeight: 24, weight: 400};
const options = width => metrics.resolveOptions({
  css: `*{margin:0;padding:0;box-sizing:border-box}body{font-family:NotoJP;font-size:16px;line-height:24px}.t{width:${width}px}`,
  viewport: {min: 300, max: 300, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
  boxes: {'.t': {text: {font, content: '日日パン日日'}, wrap: 'normal'}},
});
const height = (src, width) => {
  const [state] = analyzeReact(src, options(width)).states, row = state.report.sizes.find(s => s.box === '.t' && s.rect);
  return state.report.status === 'verified' ? Number(row.rect.blockSize.constant) : null;
};

test('separate text children are separate text nodes in the markup', () => {
  const [state] = expandReact(`export default function A(){ return <p className="t">日日{'パン'}日日</p>; }`).states;
  assert.match(state.html, /日日<!-- -->パン<!-- -->日日/);
  const [one] = expandReact(`export default function A(){ return <p className="t">日日パン日日</p>; }`).states;
  assert.match(one.html, /日日パン日日/);
});

test('text split into text nodes is not claimed to wrap where Chromium keeps it on fewer lines', () => {
  // Chromium at 48.5px: one text node 3 lines (72px); split into 日日|パン|日日, 2 lines (48px).
  assert.equal(height(`export default function A(){ return <p className="t">日日パン日日</p>; }`, 48.5), 72);
  assert.notEqual(height(`export default function A(){ return <p className="t">日日{'パン'}日日</p>; }`, 48.5), 72);
  assert.notEqual(height(`const k = 'パン'; export default function A(){ return <p className="t">日日{k}日日</p>; }`, 48.5), 72);
});
