import type {LayoutOptions, LayoutSummary} from 'veriss/src/layout-contracts.d.ts';

/** The structural part of a Playwright Page this adapter uses (no import of playwright). */
export interface PageLike { evaluate<T, A = unknown>(fn: (arg: A) => T | Promise<T>, arg?: A): Promise<T> }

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
export function analyzePage(page: PageLike, options: Omit<LayoutOptions, 'css' | 'cssFile'> & { measure?: boolean } & Record<string, unknown>): Promise<MeasuredSummary>;

/** The structural part of a Playwright Locator this adapter uses. */
export interface LocatorLike { evaluateAll<T, A = unknown>(fn: (elements: Element[], arg: A) => T | Promise<T>, arg?: A): Promise<T> }
/**
 * analyzePage over the one element the locator matches: its ancestors as in the page, their other children left out
 * where they cannot change its inline size (README). The inline axis only: viewport.height and block are rejected.
 * Rejects when the locator matches no element, several, or one in a shadow tree.
 */
export function analyzeLocator(locator: LocatorLike, options: Omit<LayoutOptions, 'css' | 'cssFile' | 'block'> & { measure?: boolean } & Record<string, unknown>): Promise<MeasuredSummary>;

/** What `measure: true` (on analyzePage and analyzeLocator) adds to the report: the report is the last analysis. */
export interface Measurement {
  /**
   * verified: the static analysis passed without measured values. violated: a violation in the first or the last
   * analysis. observed-pass: passed only with values measured in this browser (its fonts, this DOM state). unknown:
   * anything left unresolved. The report's status stays the core's.
   */
  outcome: 'verified' | 'violated' | 'observed-pass' | 'unknown';
  /** The analysis before anything was measured. */
  first: LayoutSummary;
  /** Each measured contract, given to the analysis in options.boxes (with the font it was measured with). */
  supplied: { path: string; box: string; code: string; minInlineSize: number; maxInlineSize: number; font: { family: string; size: number; lineHeight: number; weight: number; style: 'normal' }; source: 'range' }[];
  /** A contract an Unknown needs that was not measured, and why. */
  unresolved: { path: string; box: string; contract: 'minInlineSize' | 'maxInlineSize'; code: string; reason: string }[];
  /** The violations of the first and the last analysis, each once. */
  violations: LayoutSummary['diagnostics'];
  /** Where it was measured. */
  conditions?: { viewport: { width: number; height: number }; devicePixelRatio: number; fonts?: string; userAgent: string };
}
export type MeasuredSummary = LayoutSummary & { measurement?: Measurement };

export * from './contracts.mjs';
