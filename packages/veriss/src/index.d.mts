import type {LayoutOptions,LayoutSummary,LayoutDeclaration,SourceSpan} from './layout-contracts.d.ts';
export type * from './layout-contracts.d.ts';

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
export function analyzeLayout(tree:BoxTree,options:LayoutOptions):LayoutSummary;
/** The stylesheet without its @veriss rules (the author's constraints), for a production build. */
export function stripVerissRules(css:string):string;
export function authoredItems(text:string|undefined):{min:number,max:number}|undefined;
/** A data-veriss attribute's declarations: values by key (maxLength, noshift, skeleton, …) and a message for each part that does not parse. */
export function readVerissAttribute(text:string):{values:Record<string,unknown>,problems:string[]};
/** One key of a data-veriss attribute (undefined when the text is not a string or does not give it). */
export function verissValue(text:string|undefined,key:string):unknown;
/** The attributes veriss read before data-veriss: each gives the data-veriss declaration to write in its place. */
export const retiredAttributes:Record<string,(value:string)=>string>;
/** The E_CONTRACT_SYNTAX message for an attribute veriss no longer reads. */
export function retiredMessage(attribute:string,value?:string):string;
