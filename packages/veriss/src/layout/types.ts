// The shapes the stages hand to each other (types only). A box, a style and a row carry many more facts than are named
// here, most of them set by one stage for one rule: what is not named is `any`.
import type {Expression, Region} from './region.ts';

/** A box of the normalized tree (tree.ts). */
export interface Box {
  tag: string;
  path: string;
  label: string;
  id?: string | undefined;
  classes: string[];
  children: Box[];
  /** Phrasing children of a text leaf: inline content of the leaf, not laid out as boxes. */
  inline?: Box[] | undefined;
  text?: boolean;
  textContent?: string;
  owner?: string;
  [fact: string]: any;
}

/** A computed style: property names (logical sizes, physical sides) to their text, and the stages' own facts ($…). */
export type Styles = Record<string, any>;

/** What a stage could not decide, or what a rule found. */
export interface Finding {
  code: string;
  message?: string;
  severity?: string;
  box?: string;
  path?: string;
  region?: any;
  [detail: string]: any;
}

/** A laid-out box in one region of the viewport. Its origin is null where it is not known. */
export interface Row {
  box: Box;
  path: string;
  region: Region;
  origin: any;
  inline: Expression | null | any;
  block: Expression | null | any;
  [fact: string]: any;
}

/** A selector compiled by compileSelector (selectors.ts). */
export type Selector = any;
/** A style rule as the cascade reads it (css.ts). */
export type Rule = Record<string, any>;
/** The options of an analysis, before validateOptions fills them in. */
export type Options = Record<string, any>;
