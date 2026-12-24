// What a negative calc() becomes: kept, 0, or an operand inside another math function (calc-px.ts). A declaration with
// the folded value must compute to what the written one computes to, in every property and function the fold decides.
import {test, expect} from '@playwright/test';
import {foldPxCalc} from '../packages/veriss/src/layout/calc-px.ts';
import {calcOperatorProblem} from '../packages/veriss/src/layout/calc-syntax.ts';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';
import {random} from './support/generated-rects.mjs';

const properties = ['margin-left', 'margin-inline-start', 'scroll-margin-top', 'top', 'left', 'inset-inline-start', 'letter-spacing', 'word-spacing', 'text-indent', 'outline-offset', 'vertical-align', 'translate', 'transform-origin', 'background-position-x', 'object-position',
  'padding-left', 'padding-inline-end', 'scroll-padding-top', 'row-gap', 'column-gap', 'outline-width', 'border-left-width', 'width', 'min-width', 'max-height', 'inline-size', 'flex-basis', 'font-size', 'line-height', 'border-top-left-radius', 'border-spacing', 'perspective', 'column-width',
  'grid-template-columns', 'grid-auto-rows'];
const shorthands = [['margin', 'X 1px'], ['padding', 'X 1px'], ['inset', 'X'], ['gap', 'X'], ['grid-gap', 'X'], ['border', 'X solid red'], ['border-left', 'X solid red'], ['border-width', 'X'], ['border-radius', 'X'], ['outline', 'X solid red'], ['flex', '1 1 X'], ['font', 'X serif'], ['font', '10px/X serif'], ['columns', 'X'], ['background-position', 'X 1px'],
  ['grid-template-columns', 'minmax(X, 1fr) 2px'], ['grid-template-columns', 'repeat(2, X)'], ['grid-template-columns', 'fit-content(X)'], ['transform', 'translate(X, 1px)'], ['transform', 'translatex(X)'], ['transform', 'translatez(X)'], ['clip-path', 'inset(X)'], ['clip-path', 'polygon(X 1px, 2px 3px, 4px 5px)'],
  ['width', 'calc(100% + X)'], ['width', 'max(X, 1%)'], ['padding-left', 'calc(20px + max(X, -20px))'], ['width', 'calc(30px + (1 * X))'],
  // Left as written.
  ['transform', 'perspective(X)'], ['clip-path', 'circle(X)'], ['filter', 'blur(X)'], ['box-shadow', '1px 1px X red'], ['background', 'red 1px 1px / X']];

test('a negative calc() computes to its folded value', async ({page}) => {
  await page.setContent('<!doctype html><div style="width:300px"><div id="x" style="border:5px solid;outline:5px solid;position:relative">a</div></div>');
  const cases = [...properties.map(property => [property, 'X']), ...shorthands].flatMap(([property, template]) => ['calc(8px * -1)', 'calc(3px - 10.5px)', 'calc(2px * 3)'].map(value => {
    const written = template.replace('X', value); return [property, written, foldPxCalc(property, written)]; }));
  const computed = await page.evaluate(cases => {
    const x = document.querySelector('#x'), base = x.style.cssText;
    const read = (property, value) => { x.style.cssText = base; x.style.setProperty(property, value); return CSS.supports(property, value) + ' ' + getComputedStyle(x).getPropertyValue(property); };
    return cases.map(([property, written, folded]) => [read(property, written), read(property, folded)]);
  }, cases);
  expect(cases.map((c, i) => [...c, ...computed[i]]).filter(c => c[3] !== c[4])).toEqual([]);
  // The browser took the written ones.
  expect(cases.filter((_, i) => !computed[i][0].startsWith('true'))).toEqual([]);
});

test('+ and − with a space before them only: invalid everywhere before a number, and in Chromium before anything else', async ({page}, {project}) => {
  await page.setContent('<!doctype html>');
  const supports = list => page.evaluate(list => list.map(value => CSS.supports('margin-left', value)), list), row = (list, value) => list.map(() => value);
  const invalid = ['calc(1px +2px)', 'calc(1px -2px)', 'calc(1px +.5px)', 'calc(1px -calc(2px))', 'calc(1px --2px)', 'calc(1px+ 2px)', 'calc(1px+(2px))', 'calc(1px+calc(2px))', 'calc((1px)-(2px))'];
  expect(await supports(invalid)).toEqual(row(invalid, false));
  expect(invalid.map(value => calcOperatorProblem(value) !== null)).toEqual(row(invalid, true));
  // Not reported, and not evaluated (packages/veriss/test/calc-px-fold.test.mjs).
  const dependent = ['calc(1px +calc(2px))', 'calc(1px +(2px))', 'calc(1px -(2px))', 'calc(1px +-2px)', 'calc(1px -+2px)'];
  expect(await supports(dependent)).toEqual(row(dependent, project.name === 'firefox'));
  expect(dependent.map(value => calcOperatorProblem(value))).toEqual(row(dependent, null));
});

test('an operator from var(): what is evaluated is what the browser computes', async ({page}) => {
  // [value, custom properties, px]; px null: veriss does not evaluate it.
  const cases = [['calc(10px var(--op,+) 2px)', '', 12], ['calc(10px var(--op, - ) 2px)', '', 8], ['calc(10px var(--a, var(--b,-)) 2px)', '', 8], ['calc(10px var(--s) 2px)', '--s:+;', 12], ['calc(1px var(--e)+ 2px)', '--e: ;', 3], ['calc(1px +var(--e) 2px)', '--e: ;', 3], ['calc(1px +/**/ 2px)', '', 3],
    ['calc(var(--x) 2px)', '--x:10px +;', 12], ['calc(10px var(--x))', '--x:+ 2px;', 12],
    ['calc(10px var(--op,+)2px)', '', null], ['calc(10px/**/var(--s) 2px)', '--s:+;', null], ['calc(var(--x))', '--x:10px -(2px);', null], ['calc(var(--x))', '--x:10px+var(--y);--y:2px;', null]];
  const html = (width, vars) => [`*{margin:0}html,body{display:block}.a{height:20px;${vars}width:${width}}`, '<div class="a"></div>'];
  const measured = [], analysed = [];
  for (const [width, vars] of cases) {
    const [css, body] = html(width, vars);
    await page.setContent(`<!doctype html><html lang="en"><style>${css}</style><body>${body}</body></html>`);
    measured.push(await page.evaluate(() => document.querySelector('.a').getBoundingClientRect().width));
    const r = analyzeHTML(`<html lang="en"><body>${body}</body></html>`, {name: 'C', css, viewport: {min: 400, max: 800, height: {min: 300, max: 300}}});
    analysed.push(r.status === 'verified' ? Number(r.sizes.find(s => s.box === '.a').rect.inlineSize.constant) : null);
  }
  expect(analysed).toEqual(cases.map(c => c[2]));
  expect(cases.map((c, i) => [...c, measured[i]]).filter(c => c[2] !== null && c[2] !== c[3])).toEqual([]);
});

test('generated calc() values: the fold computes the same, and a reported operator is invalid', async ({page}) => {
  await page.setContent('<!doctype html><div id="x"></div>');
  const pick = random(5), one = list => list[pick(list.length)];
  const term = depth => depth && !pick(3) ? `${one(['calc(', '('])}${sum(depth - 1)})` : one(['1', '2', '-3', '+4', '0.5', '-.5', '0', '10']) + one(['px', 'px', '', '%']);
  const sum = depth => { let text = term(depth); for (let i = pick(3); i > 0; i--) text += one([' + ', ' - ', ' + ', ' - ', '+', '-', ' +', '- ', '*', ' * ', '/', ' / ']) + term(depth); return text; };
  const values = Array.from({length: 5000}, () => one(['calc(X)', 'calc( X )', 'max(X, 2px)']).replace('X', sum(2)));
  const cases = values.map(value => [value, foldPxCalc('margin-left', value)]), problems = values.filter(value => calcOperatorProblem(value) !== null);
  const {differing, valid} = await page.evaluate(([cases, problems]) => {
    const x = document.querySelector('#x'), read = value => { x.style.marginLeft = ''; x.style.marginLeft = value; return (x.style.marginLeft !== '') + ' ' + getComputedStyle(x).marginLeft; };
    return {differing: cases.filter(([value, folded]) => value !== folded && read(value) !== read(folded)), valid: problems.filter(value => CSS.supports('margin-left', value))};
  }, [cases, problems]);
  expect(differing.slice(0, 5), `${differing.length} differ`).toEqual([]);
  expect(valid.slice(0, 5), `${valid.length} are valid`).toEqual([]);
  expect(cases.filter(([value, folded]) => value !== folded).length).toBeGreaterThan(500);
  expect(problems.length).toBeGreaterThan(500);
});
