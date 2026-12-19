import type {LayoutDiagnostic, LayoutRange, LayoutSummary} from './layout-contracts.d.ts';

export interface WitnessWidthsOptions {
  /** Which error diagnostics with a range to sample (default: all of them). The prediction is over these only. */
  select?: (diagnostic: LayoutDiagnostic) => boolean;
  /** The browser's viewport height: an integer in the analysed height range (default: its least integer). A diagnostic
   * that depends on the height is cut at this height. Without a height range in the report, it is only carried along. */
  height?: number;
}
interface DiagnosticRef {
  /** Index in report.diagnostics. */
  diagnostic: number;
  code: string; box?: string; path?: string;
}
export interface WidthReason extends DiagnosticRef {
  /** Where the diagnostic holds at the plan's height (exact ends in minExact/maxExact). */
  interval: LayoutRange;
  /** Whether this width is in the interval: inside, the browser should show the violation. Outside, this diagnostic
   * says nothing about the width (see WidthCase.predicted). */
  inside: boolean;
  /** The interval's ends this width is next to (both for a single-width interval). edge: the end is the analysed
   * range's own, so the violation may go on past it. */
  bounds: {end: 'min' | 'max'; at: string; inclusive: boolean; edge: boolean}[];
}
export interface WidthCase {
  width: number;
  /** Over the selected diagnostics: violated where one holds; unknown where an Unknown covers the width or a selected
   * diagnostic depends on a height not given; clear otherwise (no selected diagnostic holds and nothing is Unknown). */
  predicted: 'violated' | 'clear' | 'unknown';
  reasons: WidthReason[];
}
export interface ExactCounterexample extends DiagnosticRef {
  /** no-integer-width: the interval holds no integer width, so no browser width reproduces it; other-height: it holds
   * at other heights than the plan's only; no-height: it depends on the height and the plan has none. */
  reason: 'no-integer-width' | 'other-height' | 'no-height';
  interval: LayoutRange;
  /** The exact counterexample (the report's witness, or the interval's midpoint). */
  viewportExact?: string;
  viewportHeightExact?: string;
}
export interface WidthPlan {
  /** The analysed width range: no width outside it is sampled. */
  viewport: LayoutSummary['scope']['viewport'];
  height?: number;
  /** Unique integer widths, ascending, each with every diagnostic that needed it. */
  widths: WidthCase[];
  exact: ExactCounterexample[];
}
/** The integer widths on both sides of each end of each violated interval, inside the analysed range. No browser. */
export function witnessWidths(report: LayoutSummary, options?: WitnessWidthsOptions): WidthPlan;
