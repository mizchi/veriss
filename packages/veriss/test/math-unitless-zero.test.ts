// A unitless 0 is a number, not a length, inside a math function (CSS Values 4 §10.1): calc(0 + 10px), min(0, 50%) and
// calc(0) are invalid where a length is expected, and the browser drops the declaration (e2e layout-math-unitless-zero).
// The analysis does not evaluate them: Unknown, never the value they would have with 0px.
import {expect, test} from 'vite-plus/test';
import {analyzeHTML} from '../src/html.mjs';

const status = (declaration: string) => analyzeHTML('<html lang="en"><body><div class="c"><div class="x"></div></div></body></html>', {name: 'C',
  css: `*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}.c{position:relative;height:100px}.x{position:absolute;top:0;left:0;width:20px;height:10px;${declaration}}`,
  viewport: {min: 400, max: 400, height: {min: 600, max: 600}}}).status;

test('a unitless 0 in a math function is not evaluated as a length', () => {
  for (const [property, value] of [['left', 'calc(0 + 10px)'], ['left', 'calc(10% - 0)'], ['left', 'calc(0)'], ['top', 'calc(5px - 0)'], ['width', 'min(0, 50%)'], ['width', 'max(0, 30px)'], ['width', 'max(30px, 0)'], ['width', 'clamp(0, 50%, 90px)'],
    ['width', 'calc(0 + 10px)'], ['height', 'max(0, 5vw)'], ['max-width', 'min(0, 5px)'], ['padding-left', 'max(0, env(safe-area-inset-left))']]) {
    expect(status(`${property}:${value}`), `${property}: ${value}`).toBe('unknown');
    // The same with a unit is evaluated.
    expect(status(`${property}:${value.replace(/\b0(?=[ ,)])/, '0px')}`), `${property}: ${value} with 0px`).toBe('verified');
  }
  for (const declaration of ['left:0', 'width:0', 'width:calc(10px * 0)', 'left:env(safe-area-inset-left, 0)']) expect(status(declaration), declaration).toBe('verified');
});
