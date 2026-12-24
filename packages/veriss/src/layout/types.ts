// The shapes the stages hand to each other (types only). A box, a style, a row and a rule also carry facts one stage sets
// for one rule: the common ones are named here, and what is not named is `any` (the index signatures).
import type { LayoutBoxContract, LayoutOptions } from '../layout-contracts.ts';
import type { Rational, SerializedRange } from './linear.ts';
import type { Axes } from './positioned.ts';
import type { Expression, Region, SerializedExpression } from './region.ts';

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
  imageSize?: ImageFacts;
  svgSize?: SvgFacts;
  /** The size contract of `boxes`, validated. */
  contract?: BoxContract | undefined;
  owner?: string;
  pseudo?: string;
  role?: string | undefined;
  lang?: string | undefined;
  href?: string | undefined;
  tabIndex?: number | undefined;
  ariaLabel?: string;
  labelFor?: string;
  inputType?: string;
  inlineStyle?: string;
  documentRoot?: boolean;
  placeholder?: boolean;
  anonymous?: boolean;
  treeScope?: number;
  shadowScope?: number;
  /** What an adapter could not decide of the element. */
  adapterUnknowns?: { code: string; message: string }[];
  [fact: string]: any;
}

/** A computed style: property names (logical sizes, physical sides) to their text, and the stages' own facts ($…). */
export interface Styles {
  [fact: `$${string}`]: any;
  [property: string]: string;
}

/** Where a declaration was written. */
export interface Source { file?: string; line?: number; column?: number; selector?: string }

/** One declaration of a rule as the cascade reads it (css.ts). */
export interface Decl {
  property: string;
  value: string;
  file?: string;
  line?: number;
  [fact: string]: any;
}

/** One simple selector of a compound: a tag, a class, an attribute, a pseudo-class. */
export interface SelectorPart {
  kind: string;
  /** The selectors of :is(), :not(), :where(), :has(). */
  choices?: Selector[];
  [fact: string]: any;
}

/** A selector compiled by compileSelector (selectors.ts): its last compound, and the chain of compounds before it. */
export interface Selector {
  source: string;
  parts: SelectorPart[];
  specificity: number[];
  pseudoElement?: string | undefined;
  state?: string;
  scopeMode?: string;
  treeScope?: number;
  [fact: string]: any;
}

/** A condition around a rule: @media, @container, @supports. */
export interface RuleContext {
  kind: string;
  name?: string | undefined;
  params?: string;
  listed?: number;
  [fact: string]: any;
}

/** A style rule as the cascade reads it (css.ts). */
export interface Rule {
  selectors: Selector[];
  contexts: RuleContext[];
  declarations: Decl[];
  layer: number | null;
  layerName?: string | undefined;
  file: string;
  line: number;
  [fact: string]: any;
}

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

/** What a box paints, as the paint order and the contrast read it. */
export interface Paint {
  color: string;
  backgroundColor: string;
  backgroundImage: string;
  opacity: string;
  visibility: string;
  pointerEvents: string;
  [fact: string]: any;
}

/** A box in one region, where only its place in the tree is read. */
export interface Located { box: Box; path: string; region: Region }

/** A laid-out box in one region of the viewport. Its origin and its sizes are null where they are not known. */
export interface Row {
  box: Box;
  path: string;
  region: Region;
  origin: Axes | null;
  inline: Expression | null;
  block: Expression | null;
  paint: Paint;
  /** What the box and its ancestors paint, outermost first. */
  chain: Paint[];
  position?: string;
  zIndex?: number | null;
  overflow?: string;
  overflowX?: string;
  overflowY?: string;
  overflowValue?: string;
  overflowClips?: any;
  clipAxes?: any;
  clipOrigin?: Axes | null | undefined;
  /** The box as it is painted (a transform, a clip-path), where it differs from the layout's. */
  bounds?: any;
  borders?: Sides;
  /** Set on the row of a state that is not known. */
  unknown?: any;
  scroller?: boolean;
  sticky?: { parent: any } | null;
  stickyFrom?: Expression;
  stickyUntil?: Expression;
  fixed?: boolean;
  fixedFrom?: string;
  containingPath?: string | null;
  pageFlow?: boolean;
  inlineFlow?: boolean;
  direction?: string;
  whiteSpace?: string;
  textAlign?: string;
  fontSize?: string;
  lineHeight?: string;
  extent?: any;
  content?: any;
  contentBlockSize?: Expression | null;
  uaControl?: boolean;
  /** The states laid out again: hovered, focused, checked, under prefers-reduced-motion. */
  hoverStates?: any[];
  focusStates?: any[];
  checkedStates?: any[];
  reducedMotion?: any[];
  placeholderPaint?: any[];
  [fact: string]: any;
}

/** A box the layout is inside of, with what its descendants read of it. */
export interface Ancestor {
  box: Box;
  style: Styles;
  inline?: Expression | null;
  block?: Expression | null;
  contentOrigin?: Axes | null;
  paddingOrigin?: Axes | null;
  paddingInline?: Expression;
  paddingBlock?: Expression | null;
  positioned?: boolean;
  names?: string[];
  type?: string;
  [fact: string]: any;
}

/** A box with its computed style in one state. */
export interface StyledBox { box: Box; style: Styles; inherited?: Styles; [fact: string]: any }

/** The computed style of a box where it holds. */
export interface StyleState { region: Region; style: Styles }

/** The children of a container, each with its style, where these styles hold. */
export interface ChildrenState { region: Region; children: StyledBox[]; [fact: string]: any }

/** The options an analysis runs with: the caller's, and the marks ($…) an inner re-layout sets. */
export type EngineOptions = LayoutOptions & {
  accessibility?: any; integrity?: any; ancestors?: any; images?: any; scope?: any; reset?: any;
  /** Which stylesheets are the element defaults. */
  ua?: any; defaultColors?: any; knownFonts?: string[] | undefined; defaultFontSize?: number | undefined;
  selectors?: boolean; reportTextFonts?: boolean; reportHiddenBoxes?: boolean; experimental_plugin?: any;
  [fact: string]: any;
};

/** A grid item in its area: lines and spans on both axes. */
export interface PlacedBox extends StyledBox { start: number; span: number; row: number; rowSpan: number }

/** A size over a part of the viewport. */
export interface Sized { region: Region; inline: Expression | null; block: Expression | null; [fact: string]: any }

/** A box painted over (part of) another. */
export interface Cover { cover: Row; region: Region; [fact: string]: any }

/** The space a parent gives a box, and what the parent already decided of its place (engine.ts, solve). */
export interface Available {
  inline: Expression;
  block?: Expression | null;
  percentInline?: Expression;
  percentBlock?: Expression | null;
  containingBlock?: any;
  origin?: Axes | null;
  staticOrigin?: Axes | null;
  marginEnd?: { inline: Rational; block: Rational };
  /** Stretched alignment decided by the parent. */
  alignInline?: Rational;
  alignBlock?: Rational;
  fitArea?: Expression;
  fitStartsInside?: boolean;
  fitInline?: boolean;
  fitBlock?: boolean;
  gridItem?: boolean;
  autoMargins?: any;
  justifyHandled?: boolean;
  blockFlowChild?: boolean;
  collapsedTop?: boolean;
  collapsedBottom?: boolean;
  definiteBlock?: boolean;
  scrollbarFrame?: boolean;
  tracks?: any;
  root?: boolean;
  /** Set for a flex item: its main axis; and whether its block minimum is its content's. */
  flexItem?: any;
  flexBlockMinimum?: boolean;
  /** Marks of a measuring pass (engine.ts). */
  $crossMeasure?: boolean;
  $minNatural?: boolean;
  $raisedBlock?: Expression;
  $minRaised?: boolean;
  $boundedBlock?: boolean;
  $startForNow?: boolean;
  $fitContent?: any;
  $rootFrame?: any;
  [fact: string]: any;
}

/** One track of a flex line or of a grid axis, as flex() sizes it (engine.ts). */
export interface TrackDefinition { weight?: Rational; min?: Rational; auto?: any; [fact: string]: any }

/** A box's contract after validation: the caller's, with the bounds the text measurement and the layout add. */
export type BoxContract = Omit<LayoutBoxContract, 'textMetrics' | 'intrinsicBlockSize'> & { textMetrics?: any; intrinsicBlockSize?: any; [fact: string]: any };

/** What an img, source, video or iframe says of its size (tree.ts); 'dynamic' where the value is not known. */
export interface ImageFacts { src?: string; width?: any; height?: any; srcset?: string; media?: string; type?: string; loading?: string; [fact: string]: any }

/** An svg's size attributes and what it paints (tree.ts, html.ts). */
export interface SvgFacts { width?: string; height?: string; viewBox?: any; paint?: any; [fact: string]: any }

/** The work an analysis may still do, shared by its profiles and re-layouts. */
export interface Budget { remaining: number; work?: any }

/** The widths a scrollbar takes in the profile analysed. */
export interface ScrollbarProfile { name: string; inlineSize: number; blockSize: number; [fact: string]: any }

/** Safe-area insets or another set of px sides. */
export interface PxSides { top?: number; right?: number; bottom?: number; left?: number }

/** The outer and the inner rectangle of a box in one region. */
export interface BoundsPiece { region: Region; outer: any; inner: any; [fact: string]: any }

/** How far a line box reaches above and below its baseline. */
export interface Strut { top: Rational; bottom: Rational; textAbove: Rational; textBelow: Rational; [fact: string]: any }

/** Margins, borders or paddings by physical side. */
export interface Sides<T = Rational> { left: T; right: T; top: T; bottom: T }

/** A value over a part of the viewport. */
export interface Piece<T = Expression> { region: Region; value: T; [fact: string]: any }

/** An @font-face rule (css.ts). */
export interface FontFace {
  family: string;
  local: boolean;
  embedded: boolean;
  overrides: string[];
  weight?: string | undefined;
  style?: string | undefined;
  unicodeRange?: string | undefined;
  src: string;
  [fact: string]: any;
}

/** The font a text is measured in. */
export interface TextFontSpec { family: string; size: number; lineHeight: number; weight: number; letterSpacing?: number }

/** A node of parse5's tree, with the marks shadow-tree.ts and html.ts leave on it ($…). */
export interface HtmlNode {
  nodeName: string;
  tagName?: string;
  attrs?: { name: string; value: string }[];
  childNodes?: HtmlNode[];
  parentNode?: HtmlNode | null;
  value?: string;
  content?: HtmlNode;
  sourceCodeLocation?: any;
  [fact: string]: any;
}

/** One row of a report's `sizes`: a box's size and place over a range of widths. */
export interface SizeRow {
  box: string;
  path: string;
  display: string;
  position?: string;
  range: SerializedRange;
  heightRange?: SerializedRange;
  inlineSize?: SerializedExpression;
  blockSize?: SerializedExpression;
  [fact: string]: any;
}

/** The options of an analysis, before validateOptions fills them in. */
export type Options = Record<string, any>;
