import type {LayoutOptions, LayoutSummary} from 'veriss/src/layout-contracts.d.ts';

/** The structural part of a Playwright Page this adapter uses (no import of playwright). */
export interface PageLike { evaluate<T>(fn: () => T | Promise<T>): Promise<T> }

export interface PageSnapshot {
  /** The live document as HTML: form values written back as attributes; the head cut to meta and title; script, style, link, noscript and template in the body replaced by an empty template. */
  html: string;
  /** Where the body is in html: its start tag from `tag`, its content from `start` to `end`; null when the document has no body. */
  body: { tag: number; start: number; end: number } | null;
  /** Every readable stylesheet in cascade order (the document's, then the adopted ones), one string. */
  css: string;
  /** Where each part of css came from: `source` is the sheet's own text, `cssom` its rules as the browser serialized them (declarations it rejected are gone). */
  sheets: { origin: 'style' | 'link' | 'adopted' | 'import'; href?: string; media?: string; text: 'source' | 'cssom' }[];
  /** Loaded images' natural sizes by the src as written (imgs with a plain src only; at most 1024, the rest a problem): the analysis's images option. */
  images: Record<string, { width: number; height: number }>;
  /** What the snapshot cannot carry over; analyzePage reports each as U_ADAPTER_PAGE (Unknown). */
  problems: string[];
}

export function snapshotPage(page: PageLike): Promise<PageSnapshot>;
/** analyzeHTML over the page as it stands now (after its scripts ran). The css and images come from the page (options.images wins per src). */
/**
 * The component checkers' check (veriss-adapter-core's analyzeStates) over the page: the body is the one state.
 * Text is assumed (assumeText) or measured (textMetrics, fonts) there. Needs veriss-adapter-core. The result is
 * analyzeStates': status, findings, unknowns (U_ADAPTER_PAGE among them), coverage, states[].report.
 */
export function checkPage(page: PageLike, options: Omit<LayoutOptions, 'css' | 'cssFile'> & Record<string, unknown>): Promise<Record<string, any>>;
export function analyzePage(page: PageLike, options: Omit<LayoutOptions, 'css' | 'cssFile'> & Record<string, unknown>): Promise<LayoutSummary>;

/** The structural part of a Playwright Locator this adapter uses. */
export interface LocatorLike { evaluateAll<T>(fn: (elements: Element[]) => T | Promise<T>): Promise<T> }
/**
 * analyzePage over the one element the locator matches: its ancestors as in the page, their other children left out
 * where they cannot change its inline size (README). The inline axis only: viewport.height and block are rejected.
 * Rejects when the locator matches no element, several, or one in a shadow tree.
 */
export function analyzeLocator(locator: LocatorLike, options: Omit<LayoutOptions, 'css' | 'cssFile' | 'block'> & Record<string, unknown>): Promise<LayoutSummary>;

export {witnessWidths} from 'veriss/widths';
export type {WidthPlan, WidthCase, WidthReason, ExactCounterexample, WitnessWidthsOptions} from 'veriss/widths';
import type {WidthCase, WidthPlan} from 'veriss/widths';

/** The part of a Playwright Page testWidths uses. */
export interface WidthPage { setViewportSize(size: {width: number; height: number}): Promise<void>; viewportSize(): {width: number; height: number} | null }
/** What setup and measure are told: the width and height now set, and what the plan predicts there. */
export interface WidthAt extends WidthCase { height: number }
export interface WidthRun extends WidthAt {
  /** measure's value, or the message of what setup or measure threw. */
  observed: ({violated: boolean} & Record<string, unknown>) | {error: string};
  /** Whether the observation matches predicted; null when predicted is unknown or nothing was observed. */
  agrees: boolean | null;
}
export interface WidthRunReport {
  height: number;
  /** mismatch: some observation contradicts its prediction; incomplete: some width was not compared; consistent:
   * every sampled width agrees. It is about the sampled widths only: never a verdict on the widths between them. */
  status: 'consistent' | 'mismatch' | 'incomplete';
  runs: WidthRun[];
  mismatches: WidthRun[];
  /** The plan's counterexamples that no integer width (at this height) reproduces: not run. */
  exact: WidthPlan['exact'];
}
/**
 * For each width of the plan: set the viewport (the plan's height, else options.height, else the page's), run setup
 * (load the page and do what the state needs), then measure. measure returns whether the violation is seen (a boolean,
 * or an object with a boolean violated and anything else to keep).
 */
export function testWidths<P extends WidthPage>(page: P, plan: WidthPlan, options: {
  setup: (page: P, at: WidthAt) => unknown | Promise<unknown>;
  measure: (page: P, at: WidthAt) => boolean | ({violated: boolean} & Record<string, unknown>) | Promise<boolean | ({violated: boolean} & Record<string, unknown>)>;
  height?: number;
}): Promise<WidthRunReport>;

export * from './contracts.mjs';
