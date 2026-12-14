import type {LayoutOptions, LayoutSummary} from 'veriss/src/layout-contracts.d.ts';

/** The structural part of a Playwright Page this adapter uses (no import of playwright). */
export interface PageLike { evaluate<T>(fn: () => T | Promise<T>): Promise<T> }

export interface PageSnapshot {
  /** The live document as HTML: form values written back as attributes; the head cut to meta and title; script, style, link, noscript and template in the body replaced by an empty template. */
  html: string;
  /** Every readable stylesheet in cascade order (the document's, then the adopted ones), one string. */
  css: string;
  /** Where each part of css came from: `source` is the sheet's own text, `cssom` its rules as the browser serialized them (declarations it rejected are gone). */
  sheets: { origin: 'style' | 'link' | 'adopted' | 'import'; href?: string; media?: string; text: 'source' | 'cssom' }[];
  /** Loaded images' natural sizes by the src (or srcset candidate) as written: the analysis's images option. */
  images: Record<string, { width: number; height: number }>;
  /** What the snapshot cannot carry over; analyzePage reports each as U_ADAPTER_PAGE (Unknown). */
  problems: string[];
}

export function snapshotPage(page: PageLike): Promise<PageSnapshot>;
/** analyzeHTML over the page as it stands now (after its scripts ran). The css and images come from the page (options.images wins per src). */
export function analyzePage(page: PageLike, options: Omit<LayoutOptions, 'css' | 'cssFile'> & Record<string, unknown>): Promise<LayoutSummary>;
