import { q, div } from './linear.ts';
import type { Rational } from './linear.ts';
import { scalar, sum, diff, times } from './region.ts';
import type { Expression } from './region.ts';
import { spacing } from './lengths.ts';

/** Resolved tracks and the gap between them. */
export interface Tracks { values: Expression[]; gap: Expression }
/** The tracks of `box` that an item of it covers; startLine counts from 1. */
export interface TrackSlice<Box> extends Tracks { box: Box; startLine: number }

/** A used gap: `normal` is the parent's in a subgrid, and 0 elsewhere. */
export const gapSize = (value: string, parent?: Pick<Tracks, 'gap'>): Expression => value === 'normal' ? parent?.gap ?? scalar(0) : spacing(value);
/** The size of `span` tracks from `start`, with the gaps between them. (An item covers at least one track.) */
export const trackArea = (values: readonly Expression[], gap: Expression, start: number, span: number): Expression =>
  values.slice(start, start + span).reduce(sum, times(gap, q(span - 1)));

/** A child borrows the actual track vector, never the parent's fr definitions. */
export function trackSlice<Box>(values: readonly Expression[], gap: Expression, box: Box, start: number, span: number): TrackSlice<Box> {
  return { values: values.slice(start, start + span), gap, box, startLine: start + 1 };
}

/** A subgrid's tracks, inside its insets (padding and border) `before` and `after`: insets are taken off the outer
 * tracks, and gap differences are centered on shared lines (an inner edge moves out where the subgrid's gutter is
 * narrower than the parent's). Keep signed affine lengths here. The engine splits out negative regions as unknown
 * instead of assuming a CSS track-collapse algorithm. */
export function inheritTracks(parent: Tracks, gap: Expression, before: Rational, after: Rational): Expression[] {
  const half = times(diff(parent.gap, gap), div(q(1), q(2))), last = parent.values.length - 1;
  return parent.values.map((value, index) => {
    const from = index === 0 ? diff(value, scalar(before)) : sum(value, half);
    return index === last ? diff(from, scalar(after)) : sum(from, half);
  });
}
