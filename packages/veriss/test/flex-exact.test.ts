// flex.ts: the item model (outer base, minimum, maximum) and the alignment factors, worked out by hand.
import {expect, test} from 'vite-plus/test';
import {q} from '../src/layout/linear.ts';
import {crossAlignment, distribution, flexItem, flexUnknown, validateFlexContainer} from '../src/layout/flex.ts';
import type {Axis, ContentSizes} from '../src/layout/flex.ts';

const initial: Record<string, string> = {'flex-direction': 'row', 'flex-wrap': 'nowrap', 'justify-content': 'normal', 'align-content': 'normal', 'align-items': 'normal',
  order: '0', 'flex-grow': '0', 'flex-shrink': '1', 'flex-basis': 'auto', 'box-sizing': 'border-box', 'overflow-x': 'visible', 'overflow-y': 'visible', 'container-type': 'normal',
  'inline-size': 'auto', 'block-size': 'auto', 'min-inline-size': 'auto', 'min-block-size': 'auto', 'max-inline-size': 'none', 'max-block-size': 'none',
  ...Object.fromEntries(['left', 'right', 'top', 'bottom'].flatMap(side => [[`margin-${side}`, '0'], [`padding-${side}`, '0'], [`border-${side}`, '0']]))};
const w = 'inline-size', minW = 'min-inline-size', maxW = 'max-inline-size', h = 'block-size', minH = 'min-block-size', basis = 'flex-basis', shrink = 'flex-shrink', grow = 'flex-grow';
type Options = {empty?: boolean; axis?: Axis; contentSizes?: ContentSizes};
const item = (style: Record<string, string>, options?: Options) => flexItem({...initial, ...style}, options);
/** [base, minimum, maximum], px as numbers. */
const sizes = (style: Record<string, string>, options?: Options) => {
  const {base, minimum, maximum} = item(style, options), number = (v: any) => v === undefined || typeof v === 'string' ? v : Number(v.n) / Number(v.d);
  return [number(base), number(minimum), ...(maximum ? [number(maximum)] : [])];
};
const content = (min: number, max: number) => ({contentSizes: {min: q(min), max: q(max)}});
/** 3px + 4px of padding and 1px + 2px of border on each axis: 10px. */
const edged = {'padding-left': '3px', 'padding-right': '4px', 'border-left': '1px', 'border-right': '2px', 'padding-top': '3px', 'padding-bottom': '4px', 'border-top': '1px', 'border-bottom': '2px'};
const unknown = (f: () => unknown): string => { try { f(); } catch (error: any) { expect(error.code).toBe('U_LAYOUT_FLEX'); return error.message; } throw new Error('did not throw'); };

test('the container: rows wrap, columns do not, nothing is reversed', () => {
  const container = (style: Record<string, string>) => validateFlexContainer({...initial, ...style});
  expect(container({})).toEqual({main: 'inline', wrap: false});
  expect(container({'flex-direction': 'column'})).toEqual({main: 'block', wrap: false});
  for (const value of ['normal', 'stretch', 'flex-start', 'start']) expect(container({'flex-wrap': 'wrap', 'align-content': value})).toEqual({main: 'inline', wrap: true});
  // align-content does nothing on a single line.
  expect(container({'align-content': 'center'})).toEqual({main: 'inline', wrap: false});
  expect(unknown(() => container({'flex-direction': 'row-reverse'}))).toBe('flex-direction row-reverse reverses the item order; only row and column are modeled');
  expect(unknown(() => container({'flex-wrap': 'wrap-reverse'}))).toBe('flex-wrap: wrap-reverse is outside the subset');
  expect(unknown(() => container({'flex-direction': 'column', 'flex-wrap': 'wrap'}))).toContain('A wrapping column');
  expect(unknown(() => container({'flex-wrap': 'wrap', 'align-content': 'center'}))).toBe('align-content center on a multi-line flex container is outside the subset');
  expect(unknown(() => container({'justify-content': 'safe center'}))).toBe('justify-content safe center is outside the subset');
  expect(unknown(() => container({'align-items': 'baseline'}))).toContain('align baseline is outside the subset');
  expect(flexUnknown('x')).toMatchObject({message: 'x', code: 'U_LAYOUT_FLEX'});
});

test('justify-content: the share of the free space before the first item and between two', () => {
  const third = {n: 1n, d: 3n};
  const rows: [string, number, any, any, string][] = [
    ['normal', 3, q(0), q(0), 'start'], ['stretch', 3, q(0), q(0), 'start'], ['flex-start', 3, q(0), q(0), 'start'], ['start', 3, q(0), q(0), 'start'], ['left', 3, q(0), q(0), 'start'],
    ['right', 3, q(1), q(0), 'unknown'], ['flex-end', 3, q(1), q(0), 'same'], ['end', 3, q(1), q(0), 'same'], ['center', 3, q('0.5'), q(0), 'same'],
    ['space-between', 3, q(0), q('0.5'), 'start'], ['space-between', 1, q(0), q(0), 'start'], ['space-around', 3, {n: 1n, d: 6n}, third, 'unknown'], ['space-around', 1, q('0.5'), q(1), 'unknown'],
    ['space-evenly', 2, third, third, 'unknown'],
  ];
  for (const [value, count, lead, extra, negative] of rows) expect(distribution(value, 'inline', count), `${value} of ${count}`).toEqual({lead, extra, negative});
  expect(distribution('space-between', 'block')).toEqual({lead: q(0), extra: q(0), negative: 'start'});
  expect(unknown(() => distribution('left', 'block'))).toBe('justify-content: left applies to rows');
  expect(unknown(() => distribution('right', 'block'))).toBe('justify-content: right applies to rows');
});

test('align-items and align-self: stretch, or the share of the free space before the item', () => {
  for (const value of ['normal', 'stretch']) expect(crossAlignment(value, 'auto')).toBe('stretch');
  for (const value of ['flex-start', 'start', 'self-start']) expect(crossAlignment(value, 'auto')).toEqual(q(0));
  for (const value of ['flex-end', 'end', 'self-end']) expect(crossAlignment(value, 'auto')).toEqual(q(1));
  expect(crossAlignment('center', 'auto')).toEqual(q('0.5'));
  expect(crossAlignment('center', 'normal')).toEqual(q('0.5'));
  expect(crossAlignment('center', 'end')).toEqual(q(1));
  expect(crossAlignment('center', 'stretch')).toBe('stretch');
  expect(unknown(() => crossAlignment('center', 'baseline'))).toContain('align baseline');
});

test('factors, edges and auto margins of the main axis', () => {
  const row = item({[w]: '50px', [minW]: '0', [grow]: '2', [shrink]: '0.5', 'margin-left': 'auto', ...edged});
  expect(row).toEqual({grow: q(2), shrink: q('0.5'), edges: q(10), autoStart: true, autoEnd: false, automaticBelowBase: false, base: q(50), minimum: q(10)});
  expect(item({[w]: '50px', [minW]: '0', 'margin-right': 'auto', 'margin-top': 'auto'})).toMatchObject({autoStart: false, autoEnd: true});
  const column = item({[h]: '50px', [minH]: '0', 'margin-top': 'auto', 'margin-left': 'auto', 'padding-top': '3px', 'border-bottom': '2px', 'padding-left': '9px'}, {axis: 'block'});
  expect(column).toMatchObject({edges: q(5), autoStart: true, autoEnd: false, base: q(50), minimum: q(5)});
  expect(item({[h]: '50px', [minH]: '0', 'margin-bottom': 'auto'}, {axis: 'block'})).toMatchObject({autoStart: false, autoEnd: true});
  for (const order of ['1', '-12']) expect(sizes({order, [basis]: '0', [minW]: '0'})).toEqual([0, 0]);
  for (const order of ['1.5', 'x1', '1x', '--1']) expect(unknown(() => item({order, [basis]: '0', [minW]: '0'}))).toBe('only integer order values are modeled');
});

test('a constant base: flex-basis, else the px size, in either box-sizing', () => {
  for (const zero of ['0', '0px', '0%']) expect(sizes({[basis]: zero, [minW]: '0'})).toEqual([0, 0]);
  expect(sizes({[basis]: '80.5px', [minW]: '0'})).toEqual([80.5, 0]);
  expect(sizes({[basis]: '80px', [w]: '50px', [minW]: '20px'})).toEqual([80, 20]);
  expect(sizes({[w]: '50px', [minW]: '20px'})).toEqual([50, 20]);
  expect(sizes({[w]: '50px', [minW]: '20px', ...edged})).toEqual([50, 20]);
  // border-box: never less than its edges; content-box: the edges are added.
  expect(sizes({[w]: '5px', [minW]: '2px', [maxW]: '7px', ...edged})).toEqual([10, 10, 10]);
  expect(sizes({[w]: '50px', [minW]: '20px', [maxW]: '60px', 'box-sizing': 'content-box', ...edged})).toEqual([60, 30, 70]);
  expect(unknown(() => item({[basis]: 'fit-content', [minW]: '0'}))).toBe('flex-basis fit-content is outside the subset');
  expect(unknown(() => item({[basis]: 'x80px', [minW]: '0'}))).toContain('outside the subset');
  expect(unknown(() => item({[basis]: '80pxx', [minW]: '0'}))).toContain('outside the subset');
  expect(() => item({[w]: '5em', [minW]: '0'})).toThrow('Unsupported CSS pixel length: 5em');
  expect(item({[basis]: '0%', [minW]: '0'})).not.toHaveProperty('percentBasis');
  expect(sizes({[basis]: '80.25px', [minW]: '0', [maxW]: '90.25px'})).toEqual([80.25, 0, 90.25]);
  expect(sizes({[basis]: '0', [w]: '50px', [minW]: '0'})).toEqual([0, 0]);
  expect(unknown(() => item({[h]: 'calc(5px + 1px)', [minH]: '0'}, {axis: 'block'}))).toContain('flex-basis: auto with an auto height');
});

test('no content: the automatic minimum is the edges', () => {
  const style = {[basis]: '80px', ...edged};
  expect(sizes(style, {empty: true})).toEqual([80, 10]);
  for (const overflow of ['hidden', 'auto', 'scroll']) { expect(sizes({...style, 'overflow-x': overflow})).toEqual([80, 10]); expect(sizes({...style, 'overflow-y': overflow})).toEqual([80, 10]); }
  expect(sizes({...style, 'overflow-x': 'hidden', 'overflow-y': 'visible', [h]: '9px'}, {axis: 'block'})).toEqual([80, 10]);
  const message = 'The automatic minimum size of a flex item depends on its content; set min-width, or make it a scroll container';
  expect(unknown(() => item(style))).toBe(message);
  expect(unknown(() => item({...style, 'overflow-x': 'clip', 'overflow-y': 'clip'}))).toBe(message);
  // Sized by its content, a scroll container shrinks to its edges; another item keeps the measured height.
  expect(item({...edged, 'overflow-y': 'hidden'}, {axis: 'block'}).contentMinimum).toEqual(item({...edged, 'min-block-size': '0'}, {axis: 'block'}).contentMinimum);
  expect(item(edged, {axis: 'block'}).contentMinimum).toBeUndefined();
  // On a column's block axis the engine measures it.
  expect(sizes(style, {axis: 'block'})).toEqual([80, 'content']);
  // Contained on the main axis: no content size either.
  for (const type of ['inline-size', 'size']) for (const value of ['auto', 'content']) expect(sizes({[basis]: value, 'container-type': type, ...edged})).toEqual([10, 10]);
  expect(sizes({'container-type': 'size', ...edged}, {axis: 'block'})).toEqual([10, 10]);
  expect(sizes({'container-type': 'inline-size'}, {axis: 'block'})).toEqual(['content', 'content']);
  expect(unknown(() => item({'container-type': 'size', 'contain-intrinsic-inline-size': '30px'}))).toBe('a contained flex item with contain-intrinsic-width: 30px is not modeled');
  expect(unknown(() => item({'container-type': 'size', 'contain-intrinsic-block-size': '30px'}, {axis: 'block'}))).toBe('a contained flex item with contain-intrinsic-height: 30px is not modeled');
  expect(sizes({'container-type': 'size', 'contain-intrinsic-block-size': '30px'})).toEqual([0, 0]);
  expect(sizes({[basis]: '0', [minW]: '0', 'contain-intrinsic-inline-size': '30px'})).toEqual([0, 0]);
  for (const style of [{[basis]: 'fit-content'}, {[w]: 'fit-content'}, {[basis]: 'content', [w]: '50px'}]) expect(unknown(() => item({'container-type': 'size', ...style}))).toContain('flex-basis');
});

test('measured content: the base is the max-content width, the minimum the min-content width', () => {
  for (const value of ['auto', 'content']) expect(sizes({[basis]: value}, content(40, 120))).toEqual([120, 40]);
  expect(sizes({...edged}, content(5, 120))).toEqual([120, 10]);
  // contentSizes are border-box sizes, whatever the box-sizing.
  expect(sizes({'box-sizing': 'content-box', ...edged}, content(40, 120))).toEqual([120, 40]);
  expect(sizes({[maxW]: '100px'}, content(40, 120))).toEqual([120, 40, 100]);
  expect(sizes({[minW]: '60px'}, content(40, 120))).toEqual([120, 60]);
  for (const value of ['auto', 'content']) expect(unknown(() => item({[basis]: value}))).toBe(`flex-basis: ${value} with an auto width uses the content size; give a px width or basis`);
  // A px width: min(the width, the content), capped by max-width.
  expect(sizes({[w]: '80px'}, content(40, 120))).toEqual([80, 40]);
  expect(sizes({[w]: '80px'}, content(100, 120))).toEqual([80, 80]);
  expect(sizes({[w]: '80px', [maxW]: '60px'}, content(100, 120))).toEqual([80, 60, 60]);
  expect(sizes({[w]: '80px', [maxW]: '90px'}, content(100, 120))).toEqual([80, 80, 90]);
  expect(sizes({[w]: '80px', ...edged}, content(5, 120))).toEqual([80, 10]);
  // Unmeasured: at most the base.
  expect(item({[w]: '80px', ...edged})).toMatchObject({base: q(80), minimum: q(10), automaticBelowBase: true});
  expect(unknown(() => item({[w]: '80px', [maxW]: '60px'}))).toBe('An automatic minimum together with a max size depends on the content');
  expect(unknown(() => item({[basis]: 'content', [w]: '50px'}, content(40, 120)))).toContain('flex-basis: content with an auto width');
  expect(item({[w]: '80px', [minW]: '0', [maxW]: '60px'})).not.toHaveProperty('maxNeverCaps');
});

test('a px basis with a px width: the width caps the content-based minimum', () => {
  const both = {[basis]: '50px', [w]: '80px'};
  expect(sizes(both, content(70, 120))).toEqual([50, 70]);
  expect(sizes(both, content(90, 120))).toEqual([50, 80]);
  expect(sizes({...both, [maxW]: '60px'}, content(70, 120))).toEqual([50, 60, 60]);
  expect(sizes({...both, [maxW]: '90px'}, content(100, 120))).toEqual([50, 80, 90]);
  expect(sizes({...both, ...edged}, content(5, 120))).toEqual([50, 10]);
  expect(sizes({...both, ...edged, 'box-sizing': 'content-box'}, content(200, 220))).toEqual([60, 90]);
  for (const width of ['50px', '40.5px']) expect(item({[basis]: '50.5px', [w]: width, ...edged})).toMatchObject({base: q('50.5'), minimum: q(10), automaticBelowBase: true});
  expect(item({[basis]: '50px', [w]: '50px'})).toMatchObject({automaticBelowBase: true});
  expect(item({...both, [maxW]: '50px'})).toMatchObject({automaticBelowBase: true, maximum: q(50)});
  expect(unknown(() => item(both))).toBe('The automatic minimum of a flex item whose width exceeds its flex-basis depends on its content; set min-width');
  const other = 'An item with both flex-basis and';
  expect(unknown(() => item({[basis]: '50px', [h]: '80px'}, {axis: 'block'}))).toContain(`${other} height`);
  expect(unknown(() => item({[basis]: '50px', [w]: '50%'}))).toContain(`${other} width`);
  expect(unknown(() => item({[basis]: '0', [w]: '50px'}))).toContain(`${other} width`);
  expect(sizes({[basis]: '0', [w]: '50px'}, {empty: true})).toEqual([0, 0]);
});

test('max sizes: px on a row; a vw cap the content never reaches', () => {
  expect(unknown(() => item({[h]: '50px', [minH]: '0', 'max-block-size': '40px'}, {axis: 'block'}))).toBe("A flex item's max size 40px is outside the subset (px max-width on a row only)");
  expect(sizes({[h]: '50px', [minH]: '0', [maxW]: '40px'}, {axis: 'block'})).toEqual([50, 0]);
  expect(sizes({[w]: '50px', [minW]: '0', [maxW]: '40.5px'})).toEqual([50, 0, 40.5]);
  for (const max of ['50%', '40pxx', 'x40px']) expect(unknown(() => item({[w]: '50px', [minW]: '0', [maxW]: max}))).toContain(`max size ${max} is outside`);
  for (const value of ['auto', 'content']) expect(item({[basis]: value, [maxW]: '80.5vw'}, content(40, 120))).toEqual({grow: q(0), shrink: q(1), edges: q(0), autoStart: false, autoEnd: false, automaticBelowBase: false, base: q(120), minimum: q(40), maxNeverCaps: true});
  // It could reach it by growing, or without measured content, or with a size of its own.
  for (const [style, options] of [[{[grow]: '1'}, content(40, 120)], [{[w]: '50px'}, content(40, 120)], [{[basis]: '50px'}, content(40, 120)], [{'container-type': 'size'}, {}]] as [Record<string, string>, Options][]) expect(unknown(() => item({...style, [maxW]: '80vw'}, options))).toContain('max size 80vw is outside');
  for (const max of ['x80vw', '80vwx']) expect(unknown(() => item({[maxW]: max}, content(40, 120)))).toContain('is outside');
  expect(item({[maxW]: '80vw'}, content(40, 120)).maxNeverCaps).toBe(true);
  expect(item({[maxW]: '80.25vw'}, content(40, 120)).maxNeverCaps).toBe(true);
  expect(unknown(() => item({'container-type': 'size', 'max-block-size': '80vw'}, {axis: 'block', ...content(40, 120)}))).toContain('max size 80vw is outside');
});

test('a column: the content height is the base, and a px minimum may go below it', () => {
  const block = {axis: 'block'} as const;
  for (const value of ['auto', 'content']) expect(item({[basis]: value, ...edged}, block)).toEqual({grow: q(0), shrink: q(1), edges: q(10), autoStart: false, autoEnd: false, automaticBelowBase: false, base: 'content', minimum: 'content'});
  for (const [min, outer] of [['0', 10], ['0px', 10], ['30.5px', 30.5]] as const) expect(item({[minH]: min, ...edged}, block)).toMatchObject({base: 'content', minimum: 'content', contentMinimum: q(String(outer))});
  expect(item({[minH]: '30px', 'box-sizing': 'content-box', ...edged}, block).contentMinimum).toEqual(q(40));
  for (const min of ['10%', '30pxx', 'x30px', '2rem']) expect(unknown(() => item({[minH]: min}, block))).toBe(`A content-sized item with min-height ${min} is outside the subset (a px minimum only)`);
});

test('a share of the container: a percentage or a linear length, as flex-basis or as width', () => {
  const share = item({[basis]: '25%', [shrink]: '0', [minW]: '0', ...edged});
  expect(share).toEqual({grow: q(0), shrink: q(0), edges: q(10), autoStart: false, autoEnd: false, automaticBelowBase: false, base: q(0), percentBasis: q('0.25'), contentBox: false, minimum: q(10)});
  expect(item({[basis]: '12.5%', [minW]: '30px', [maxW]: '70.5px', 'box-sizing': 'content-box', ...edged})).toMatchObject({percentBasis: q('0.125'), contentBox: true, minimum: q(40), maximum: q('80.5')});
  for (const value of ['calc(50% - 10px)', 'min(50%, 300px)', 'max(10vw, 5px)', 'clamp(1px, 5vw, 9px)', 'calc((100% - 10px) / 3)', '10vw', '-10.5vw', '.5vh', '0.5vh']) {
    const linear = item({[basis]: value, [minW]: '0'});
    expect([linear.linearBasis, linear.percentBasis], value).toEqual([value, q(0)]);
    expect(item({[w]: value, [minW]: '0'}).linearBasis, value).toBe(value);
  }
  expect(share).not.toHaveProperty('linearBasis');
  for (const value of ['calc(var(--x) * 2)', 'calc(env(x) + 1px)', 'xcalc(1px)', 'calc(1px)x', '10vwx', 'x10vw', '10.vw', '10svw', 'hypot(1px, 5vw)']) expect(unknown(() => item({[basis]: value, [minW]: '0'})), value).toBe(`flex-basis ${value} is outside the subset`);
  // The minimum of a flex-basis share: explicit, none, or measured.
  expect(sizes({[basis]: '50%', ...edged}, {empty: true})).toEqual([0, 10]);
  expect(sizes({[basis]: '50%'}, content(40, 120))).toEqual([0, 40]);
  expect(sizes({[basis]: '50%', ...edged}, content(5, 120))).toEqual([0, 10]);
  expect(item({[basis]: '50%'}, content(40, 120))).not.toHaveProperty('minimumCappedByBase');
  expect(unknown(() => item({[basis]: '50%', [shrink]: '0'}))).toBe('The automatic minimum size of a flex item depends on its content; set min-width, or make it a scroll container');
  // A width share caps its own minimum.
  expect(item({[w]: '50%', ...edged})).toMatchObject({percentBasis: q('0.5'), minimum: q(10), automaticBelowBase: true});
  expect(item({[w]: '50%'}, content(40, 120))).toMatchObject({minimum: q(40), minimumCappedByBase: true, automaticBelowBase: false});
  expect(sizes({[w]: '50%', [maxW]: '30px'}, content(40, 120))).toEqual([0, 30, 30]);
  expect(sizes({[w]: '50%', [maxW]: '60px'}, content(40, 120))).toEqual([0, 40, 60]);
  expect(sizes({[w]: '50%', ...edged}, content(5, 120))).toEqual([0, 10]);
  expect(item({[w]: '50%', [minW]: '0'}, content(40, 120))).not.toHaveProperty('minimumCappedByBase');
  // Not a share: on a column, over a size of its own, under a max-width that is one too, or not measured.
  const outside = 'a share of the container, which varies with the viewport';
  expect(unknown(() => item({[basis]: '50%', [minH]: '0'}, {axis: 'block'}))).toContain(outside);
  expect(unknown(() => item({[basis]: '50%', [w]: '50px', [minW]: '0'}))).toContain(outside);
  for (const max of ['50%', '70pxx', 'x70px']) expect(unknown(() => item({[basis]: '50%', [minW]: '0', [maxW]: max}))).toContain(outside);
  expect(unknown(() => item({[basis]: '50%'}))).toContain(outside);
  for (const value of ['x50%', '1.%']) expect(unknown(() => item({[basis]: value, [minW]: '0'}))).toContain(outside);
  expect(() => item({[h]: '50%', [minH]: '0'}, {axis: 'block'})).toThrow('flex-basis: auto with an auto height uses the content size');
  expect(item({[basis]: '12.25%', [minW]: '0'}).percentBasis).toEqual({n: 49n, d: 400n});
  expect(unknown(() => item({[basis]: '5%x', [minW]: '0'}))).toBe('flex-basis 5%x is outside the subset');
  for (const value of ['calc(50%)', 'calc(1px + (2px) + (3px))', '10.25vw', '.25vw']) expect(item({[basis]: value, [minW]: '0'}).linearBasis, value).toBe(value);
  for (const value of ['calc()x()', 'calc(1px', 'calc(((1px)))']) expect(unknown(() => item({[basis]: value, [minW]: '0'})), value).toContain('outside the subset');
});
