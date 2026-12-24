import {analyzeInput} from './analyze.ts';
import type {LayoutOptions,LayoutSummary,LayoutDeclaration,SourceSpan} from './layout-contracts.ts';
export type * from './layout-contracts.ts';

/** Concrete finite structure; text geometry comes from explicit content bounds. */
export interface BoxTree {
  readonly tag:string;
  readonly id?:string;
  /** lang attribute: the content language, inherited by descendants. */
  readonly lang?:string;
  readonly classes?:readonly string[];
  readonly children?:readonly BoxTree[];
  readonly text?:boolean;
  /** Otherwise empty text nodes; Unknown if CSS preserves their geometry. */
  readonly whitespace?:boolean;
  /** Ordered child indices preceded by collapsible whitespace, excluding the first child. */
  readonly spacesBefore?:readonly number[];
  /** An SVG replaced box has DOM element or text children that count for :empty. */
  readonly svgHasContent?:boolean;
  readonly path?:string;
  readonly owner?:string;
  readonly source?:SourceSpan;
  readonly documentRoot?:boolean;
  /** On the root only: it is the content of a document's body (the HTML adapter's fragment input), so the viewport
   * scrolls past it (where the scrollbars option declares a profile) instead of the root having to fit the host's
   * height. Without it the root must fit the host. */
  readonly pageContent?:boolean;
  readonly layoutContracts?:readonly LayoutDeclaration[];
  /** Build-only semantic target IDs supplied by the input adapter. */
  readonly targets?:readonly string[];
  readonly targetIdentity?:'stable'|'unknown';
}


/** Static box model only. This module never renders or executes UI code. */
export function analyzeLayout(tree: BoxTree,options: LayoutOptions): LayoutSummary {
  return analyzeInput(tree,options);
}

// Form-control UA profiles per browser (the ua layout option) and the smallest reset that makes them agree.
export { uaProfiles, resolveUAProfile } from './layout/ua-profile.ts';
export { suggestReset } from './layout/ua-reset.ts';
export { stripVerissRules, authoredItems } from './authored.ts';
export { readVerissAttribute, verissValue, retiredAttributes } from './veriss-attribute.ts';
export { retiredMessage } from './authored.ts';
