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

export * from './contracts.d.mts';
