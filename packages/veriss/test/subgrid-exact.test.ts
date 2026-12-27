// subgrid.ts: gaps, the area of a run of tracks, and the tracks a subgrid takes from its parent, worked out by hand.
import {expect, test} from 'vite-plus/test';
import {q} from '../src/layout/linear.ts';
import {scalar, sum, times, width} from '../src/layout/region.ts';
import {gapSize, inheritTracks, trackArea, trackSlice} from '../src/layout/subgrid.ts';

const px = (...values: number[]) => values.map(value => scalar(value));

test('gapSize: normal is the parent gap in a subgrid and 0 elsewhere', () => {
  expect(gapSize('normal')).toEqual(scalar(0));
  expect(gapSize('normal', {gap: scalar(8)})).toEqual(scalar(8));
  expect(gapSize('5px', {gap: scalar(8)})).toEqual(scalar(5));
  expect(() => gapSize('5%')).toThrow('Unsupported CSS pixel length: 5%');
});

test('trackArea: the tracks an item covers and the gaps between them', () => {
  const values = [...px(10, 20, 40), width];
  expect(trackArea(values, scalar(3), 0, 1)).toEqual(scalar(10));
  expect(trackArea(values, scalar(3), 1, 2)).toEqual(scalar(63));
  expect(trackArea(values, scalar(3), 1, 3)).toEqual(sum(width, scalar(66)));
  // A gap that varies with the viewport is taken once between each pair.
  expect(trackArea(values, width, 0, 3)).toEqual(sum(scalar(70), times(width, q(2))));
});

test('trackSlice: the covered tracks, with the line they start at', () => {
  expect(trackSlice(px(10, 20, 40), scalar(3), 'box', 1, 2)).toEqual({values: px(20, 40), gap: scalar(3), box: 'box', startLine: 2});
  expect(trackSlice(px(10, 20, 40), scalar(3), 'box', 0, 1)).toEqual({values: px(10), gap: scalar(3), box: 'box', startLine: 1});
});

test('inheritTracks: insets come off the outer tracks, half the gap difference goes to each inner edge', () => {
  const parent = {values: px(100, 200, 300), gap: scalar(10)};
  expect(inheritTracks(parent, scalar(10), q(0), q(0))).toEqual(parent.values);
  expect(inheritTracks(parent, scalar(10), q(7), q(9))).toEqual(px(93, 200, 291));
  // A narrower gutter: the inner edges move out by 3. A wider one: in by 5.
  expect(inheritTracks(parent, scalar(4), q(0), q(0))).toEqual(px(103, 206, 303));
  expect(inheritTracks(parent, scalar(20), q(7), q(9))).toEqual(px(88, 190, 286));
  // The tracks and gutters still fill the parent's tracks less the insets: 620 - 16.
  expect(trackArea(inheritTracks(parent, scalar(20), q(7), q(9)), scalar(20), 0, 3)).toEqual(scalar(604));
  // One track has no inner edge, and may end up negative (the engine makes that Unknown).
  expect(inheritTracks({values: px(10), gap: scalar(10)}, scalar(4), q(7), q(9))).toEqual(px(-6));
});
