// calc-px.ts, calc-syntax.ts and math-functions.ts on their own: every token, limit and place of a calc().
import {expect, test} from 'vite-plus/test';
import {foldPxCalc} from '../src/layout/calc-px.ts';
import {calcOperatorProblem} from '../src/layout/calc-syntax.ts';
import {mathFunction} from '../src/layout/math-functions.ts';

const fold = (value: string) => foldPxCalc('left', value);

test('px and number arithmetic', () => {
  for (const [value, folded] of [['calc(1px)', '1px'], ['calc( 1px )', '1px'], ['CALC(1PX)', '1px'], ['calc(12.25px)', '12.25px'], ['calc(.5px)', '0.5px'], ['calc(.25px)', '0.25px'], ['calc(1px * 0)', '0px'], ['calc(-.5px)', '-0.5px'], ['calc(+1px)', '1px'], ['calc(+.5px)', '0.5px'],
    ['calc(1px + 2px - 5px)', '-2px'], ['calc(1px  +  2px)', '3px'], ['calc(1px\n-\n3px)', '-2px'], ['calc(2*3px)', '6px'], ['calc(2px  *  3)', '6px'], ['calc(12px / 2 / 3)', '2px'], ['calc(2px + 3px * 4)', '14px'], ['calc((2px + 3px) * 4)', '20px'],
    ['calc(( 2px + 3px ) * 4)', '20px'], ['calc(1px * (1 + 2))', '3px'], ['calc(calc(2px) * calc( 3 ))', '6px'], ['calc((1 - 3) * 2px)', '-4px'], ['calc(0px)', '0px'], ['calc(6px / 4)', '1.5px'],
    ['calc(1px) calc(2px)', '1px 2px'], ['a calc(1px) B', 'a 1px B'], ['F(calc(1px))', 'F(1px)']]) expect(fold(value), value).toBe(folded);
});

test('what is not folded', () => {
  for (const value of ['calc(1)', 'calc(1 * 2)', 'calc(1 / 2)', 'calc(1px', 'calc(1px))x'.slice(0, 8), 'calc()', 'calc(1px 2px)', 'calc(1px * 2px)', 'calc(1px / 2px)', 'calc(2 / 1px)', 'calc(1px / 0)', 'calc(1px / (1 - 1))', 'calc(10px / 3)', 'calc(1px + 1)', 'calc(1 + 1px)', 'calc(1px+ 1px)', 'calc(1px +1px)',
    'calc(1px +)', 'calc(1px + )', 'calc(1px * )', 'calc(* 1px)', 'calc(+ 1px)', 'calc(1pxx)', 'calc(1px%)', 'calc(1%)', 'calc(1em)', 'calc(1e1px)', 'calc(1.px)', 'calc(2(1px))', 'calc((1px)', 'calc(- 1px)', 'calc(1px + 1%)', 'calc(1px + x)',
    'calc(1234567890123px)', 'calc(123456789012px * 10)', 'min(1px, 2px)', 'x-calc(1px)', 'xcalc(1px)', '-calc(1px)', '1px', '']) expect(fold(value), value).toBe(value);
  // The parts of one that is not are read by themselves.
  expect(fold('calc(1% + calc(1px * 2))')).toBe('calc(1% + 2px)');
  expect(fold('calc(1%) calc(1px)')).toBe('calc(1%) 1px');
  for (const value of [3, undefined, null]) expect(foldPxCalc('left', value)).toBe(value);
});

test('strings and urls are passed over', () => {
  for (const value of ['"calc(1px)"', "'calc(1px)'", '"a\\"calc(1px)"', "'a\\'calc(1px)'", 'url(calc(1px)']) expect(fold(value), value).toBe(value);
  expect(fold('"" calc(1px) ""')).toBe('"" 1px ""');
  expect(fold("'' calc(1px) ''")).toBe("'' 1px ''");
  expect(fold('url(a) calc(1px) f(b)')).toBe('url(a) 1px f(b)');
  // An apostrophe that opens nothing.
  expect(fold("' calc(1px)")).toBe("' 1px");
});

test('a long identifier is read once', () => {
  // (Read from each of its characters to its end, it takes seconds; once, about a millisecond.)
  const long = 'a-b1'.repeat(30_000), start = performance.now();
  expect(fold(`${long} calc(1px)`)).toBe(`${long} 1px`);
  expect(fold(`${long}calc(1px)`)).toBe(`${long}calc(1px)`);
  expect(performance.now() - start).toBeLessThan(1000);
});

test('a negative result: kept, clamped to 0 or left as written', () => {
  const at = (property: string, value = 'X') => foldPxCalc(property, value.replaceAll('X', 'calc(0px - 8px)')).replaceAll('calc(0px - 8px)', 'X');
  for (const property of ['margin', 'margin-left', 'margin-inline-start', 'scroll-margin', 'scroll-margin-top', 'scroll-margin-block-end', 'inset', 'inset-inline', 'inset-inline-start', 'top', 'right', 'bottom', 'left', 'letter-spacing', 'word-spacing', 'text-indent', 'outline-offset', 'vertical-align',
    'translate', 'transform-origin', 'background-position', 'background-position-x', 'background-position-y', 'object-position']) expect(at(property), property).toBe('-8px');
  for (const property of ['padding', 'padding-left', 'padding-inline-start', 'scroll-padding', 'scroll-padding-top', 'scroll-padding-block-end', 'gap', 'row-gap', 'column-gap', 'grid-gap', 'grid-row-gap', 'grid-column-gap', 'outline', 'outline-width', 'border', 'border-width', 'border-top', 'border-right', 'border-bottom',
    'border-left', 'border-block', 'border-inline', 'border-inline-start', 'border-inline-end', 'border-left-width', 'border-inline-start-width', 'width', 'height', 'inline-size', 'block-size', 'min-width', 'max-height', 'flex', 'flex-basis', 'font', 'font-size', 'line-height', 'border-radius',
    'border-top-left-radius', 'border-start-start-radius', 'border-spacing', 'perspective', 'columns', 'column-width', 'grid-template-columns', 'grid-template-rows', 'grid-auto-columns', 'grid-auto-rows']) expect(at(property), property).toBe('0px');
  for (const property of ['filter', 'box-shadow', 'x-margin', 'margin-', 'marginx', 'x-padding', 'padding-', 'paddingx', 'transform', 'clip-path']) expect(at(property), property).toBe('X');
  // Inside functions: tracks take the property's range, translations and polygons are signed, others are not known.
  expect(at('grid-template-columns', 'minmax(X, 1fr) repeat(2, X) fit-content(X) repeat(2, minmax(X, 1fr)) X')).toBe('minmax(0px, 1fr) repeat(2, 0px) fit-content(0px) repeat(2, minmax(0px, 1fr)) 0px');
  expect(at('transform', 'translate(X) translatex(X) translateY(X) translatez(X) translate3d(X, 0, 0) perspective(X) xtranslate(X) translatexy(X)')).toBe('translate(-8px) translatex(-8px) translateY(-8px) translatez(-8px) translate3d(-8px, 0, 0) perspective(X) xtranslate(X) translatexy(X)');
  expect(at('clip-path', 'polygon(X 0, 1px 1px) circle(X)')).toBe('polygon(-8px 0, 1px 1px) circle(X)');
  expect(at('clip-path', 'inset(X)')).toBe('inset(-8px)');
  expect(at('clip-path', 'inset(X round 1px)')).toBe('inset(X round 1px)');
  for (const value of ['f(X)', 'f(minmax(X, 1fr))', 'minmax(f(X), 1fr)', 'xminmax(X)', 'minmaxx(X)', 'var(--x, X)']) expect(at('grid-template-columns', value), value).toBe(value);
  expect(at('left', 'env(x, X)')).toBe('env(x, X)');
  // A closed function no longer counts, and a math function anywhere around makes it an operand.
  expect(at('width', 'min(1%, 2px) X')).toBe('min(1%, 2px) 0px');
  expect(at('width', 'min(1%, f(X)) max(1%, (1px * X))')).toBe('min(1%, f(-8px)) max(1%, (1px * -8px))');
  expect(at('width', 'max(1%, url(a) X)')).toBe('max(1%, url(a) -8px)');
  // Zero is neither.
  expect(foldPxCalc('filter', 'blur(calc(1px - 1px))')).toBe('blur(0px)');
});

test('the names of the math functions', () => {
  const names = ['calc', 'min', 'max', 'clamp', 'round', 'mod', 'rem', 'abs', 'sign', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'pow', 'sqrt', 'hypot', 'log', 'exp'];
  for (const name of names) {
    expect(mathFunction.test(name), name).toBe(true);
    expect(calcOperatorProblem(`${name.toUpperCase()}(1px+2px)`), name).toBe('1px+2px');
  }
  for (const name of ['', 'minmax', 'xmin', 'min-', 'var']) expect(mathFunction.test(name), name).toBe(false);
});

test('an operator without its spaces: the text as written, from its left operand to the end of the right one', () => {
  for (const [value, written] of [['calc(1px+2px)', '1px+2px'], ['calc(1px-2px)', '1px-2px'], ['calc( 1px +2px )', '1px +2px'], ['calc(1px  +2px)', '1px  +2px'], ['calc(12.5px+2px)', '12.5px+2px'], ['calc(1e+3 + 2px +3px)', '2px +3px'], ['calc(MIN(1px+2px) + 3px+4px)', '1px+2px'], ['calc(1px+ 2px)', '1px+ 2px'], ['calc(1px+\n2px)', '1px+\n2px'], ['calc(1px +2px, 3px)', '1px +2px'], ['calc(1px +)', '1px +'], ['calc(1px + 2px +3px)', '2px +3px'],
    ['calc(1px * 2 -3px)', '2 -3px'], ['calc(1px*2-3px)', '2-3px'], ['calc(1px/2-3px)', '2-3px'], ['min(1px, 2px+3px)', '2px+3px'], ['min(1px,2px+3px)', '2px+3px'], ['calc((1px)+2px)', '(1px)+2px'], ['calc((1px+2px))', '1px+2px'], ['calc(f(1px)+2px)', 'f(1px)+2px'], ['calc(f(a(b)c)+2px)', 'f(a(b)c)+2px'],
    ['calc(--f(1px)+2px)', '--f(1px)+2px'], ['calc(-f(1px)+2px)', '-f(1px)+2px'], ['calc(_f1-g(1px)+2px)', '_f1-g(1px)+2px'], ['calc(F(1px)+2px)', 'F(1px)+2px'], ['calc(min(1px,2px)+3px)', 'min(1px,2px)+3px'], ['calc(e +2px)', 'e +2px'], ['calc(PI +2px)', 'PI +2px'], ['calc(-a1_-b +2px)', '-a1_-b +2px'],
    ['calc(1.5px+2px)', '1.5px+2px'], ['calc(1.+2px)', '1.+2px'], ['calc(.55+2px)', '.55+2px'], ['calc(-1+2px)', '-1+2px'], ['calc(+12+2px)', '+12+2px'], ['calc(1e3+2px)', '1e3+2px'], ['calc(1e+33px+2px)', '1e+33px+2px'], ['calc(1E-3+2px)', '1E-3+2px'], ['calc(1%+2px)', '1%+2px'], ['calc(1PX+2px)', '1PX+2px'],
    ['1px calc(1px+2px)', '1px+2px'], ['calc(1px + 2px) calc(3px+4px)', '3px+4px'], ['calc(1px+2px) calc(3px+4px)', '1px+2px'], ['f(calc(1px+2px))', '1px+2px'], ['calc(1px + calc(2px+3px))', '2px+3px'], ['calc(1px + min(2px, 3px+4px) + 5px+6px)', '3px+4px'], ['calc(1px+2px', '1px+2px']])
    expect(calcOperatorProblem(value), value).toBe(written);
});

test('an operator with a space before it and something other than a number after it is not judged: Firefox takes it', () => {
  for (const value of ['calc(1px +calc(2px))', 'calc(1px +(2px))', 'calc(1px +var(--x))', 'calc(1px +pi)', 'calc(1px +-2px)', 'calc(1px +-.5px)', 'calc(1px -(2px))', 'calc(1px -+2px)', 'calc(1px +(2px+3px))']) expect(calcOperatorProblem(value), value).toBe(null);
  // Not where what follows the sign is one token with it, or where no space is before it.
  for (const value of ['1px +2px', '1px +.5px', '1px -2px', '1px -.5px', '1px -calc(2px)', '1px --2px', '1px -PI', '1px -_a', '1px+(2px)', '1px-(2px)', '(1px)+calc(2px)', '1px -', '1px +'].map(v => `calc(${v})`)) expect(calcOperatorProblem(value), value).not.toBe(null);
  expect(calcOperatorProblem('min(1px +, 2px)')).toBe('1px +');
  expect(calcOperatorProblem('calc(1px +2px +(3px))')).toBe('1px +2px');
  // Folding would make the sign a part of the number: left as written.
  expect(fold('calc(1% +calc(2px))')).toBe('calc(1% +calc(2px))');
  expect(fold('calc(1% + calc(2px))')).toBe('calc(1% + 2px)');
});

test('functions nested deeper than 100 are not judged', () => {
  const nested = (depth: number) => 'min('.repeat(depth) + '1px+2px' + ')'.repeat(depth);
  expect(calcOperatorProblem(nested(100))).toBe('1px+2px');
  expect(calcOperatorProblem(nested(101))).toBe(null);
  expect(calcOperatorProblem(nested(20_000))).toBe(null);
  // Parentheses count too; functions side by side do not.
  expect(calcOperatorProblem(`calc(${'('.repeat(100)}1px+2px${')'.repeat(101)}`)).toBe(null);
  expect(calcOperatorProblem(`calc(${'(1px) + '.repeat(200)}1px+2px)`)).toBe('1px+2px');
});

test('valid, or not judged', () => {
  for (const value of ['calc(1px + 2px)', 'calc(1px - 2px)', 'calc(1px\n+\t2px)', 'calc(1px*2)', 'calc(1px * 2)', 'calc(1px/2)', 'calc(1px*-2)', 'calc(1px * -2 + 3px)', 'calc(1px - -2px)', 'min(1px,-2px)', 'min(1px , +2px)', 'calc(-1px)', 'calc((1px) + 2px)', 'calc(-a-b)', 'f(1px+2px)', 'xcalc(1px+2px)', '-calc(1px+2px)',
    'calc(f(1px+2px))', 'calc(f(1px+2px) + 3px)', 'calc(1px 2px+3px)', 'calc(1px #+2px)', 'calc(# 1px+2px)', 'calc(#+2px)', 'calc(1px', 'calc(f(1px', 'calc(', 'calc()', '1px+2px', '', 'calc(1px # +2px)', 'calc(1px (2px)+3px)', 'calc(1px + # calc(1px+2px))'.replace('calc(1px+2px)', '1px+2px')])
    expect(calcOperatorProblem(value), value).toBe(null);
  expect(calcOperatorProblem(undefined)).toBe(null);
  // Reading stops at what is not judged: a later function is not reported either.
  expect(calcOperatorProblem('calc(#) calc(1px+2px)')).toBe(null);
});
