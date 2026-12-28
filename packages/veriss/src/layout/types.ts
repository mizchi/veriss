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
  /** Of a generated box (pseudo): the element it belongs to. */
  origin?: Box;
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
  $foldedInline?: boolean;
  $starts?: { geometry: number; sizes: number };
  absolutePseudo?: string[] | undefined;
  accessKey?: string;
  alt?: string;
  anonymousRuns?: number;
  aria?: Record<string, string>;
  ariaHidden?: boolean | 'dynamic' | undefined;
  attributes?: Record<string, any>;
  authored?: { characters?: string; lines?: number; maxLength?: number };
  autocomplete?: string;
  autoplay?: boolean;
  boundaries?: { kind: string; name?: string }[];
  buttonType?: string;
  colSpan?: number | 'dynamic';
  contractSelector?: string;
  controls?: boolean;
  detailsOpen?: boolean | 'dynamic';
  dialogOpen?: boolean | 'dynamic';
  dirAttr?: string;
  disabled?: boolean | 'dynamic';
  disabledAttr?: boolean | 'dynamic';
  droppedTags?: string[];
  equivalent?: string;
  essential?: string;
  focusable?: boolean | 'dynamic';
  frameBorder?: string;
  headers?: string[] | 'dynamic';
  hiddenAttr?: boolean | string;
  implied?: boolean;
  inert?: boolean | 'dynamic';
  inertAttributes?: string[];
  inertSubtree?: boolean;
  inputName?: string;
  ismap?: boolean;
  labelledBy?: string[] | 'dynamic';
  lightElements?: number;
  metaViewport?: string;
  muted?: boolean;
  nameSource?: string;
  named?: boolean | 'dynamic' | undefined;
  notAttributes?: string[];
  oneTextNode?: boolean;
  pageContent?: boolean;
  paragraphFlow?: string;
  placeholderAttr?: boolean;
  pragmaLang?: string;
  references?: string[] | 'dynamic';
  restructured?: string;
  rowSpan?: number | 'dynamic';
  runs?: (number | string)[];
  scope?: string;
  shadowSheets?: { css: string; treeScope: number; file: string }[];
  slotIndex?: number;
  spacesBefore?: number[];
  stackedProfiles?: any[];
  svgHasContent?: boolean;
  svgTree?: Box[];
  tableArea?: { column: number; span: number; row: number; down: number };
  tableAt?: { column: number; row: number; span: number; down: number };
  tableBaselineShift?: Rational;
  tableBaselineTop?: boolean;
  tableCell?: boolean;
  tableFlow?: boolean;
  tableMeasuredSpan?: boolean;
  tablePart?: boolean;
  tableRowSpan?: number;
  tableStackedSpan?: Rational;
  tableStretch?: boolean;
  target?: string;
  targetIdentity?: string;
  targets?: string[];
  treeScopes?: number;
  value?: string;
  whitespace?: boolean;
  writtenIn?: string;
  [fact: string]: any;
}

/** A computed style: property names (logical sizes, physical sides) to their text, and the stages' own facts ($…). */
export interface Styles {
  [fact: `$${string}`]: any;
  [property: string]: string;
}

/** Where a declaration was written. */
export interface Source {
  file?: string | undefined;
  line?: number | undefined;
  column?: number;
  selector?: string;
  layer?: string | undefined;
  specified?: string | undefined;
  substituted?: string;
  [fact: string]: any;
}

/** A mistake in the CSS text that the parser met (css.ts, note()), before it is a finding (rules/syntax-notes.ts). */
export interface CssNote {
  code: string;
  selector?: string;
  property?: string;
  value?: string;
  name?: string;
  file?: string;
  line?: number;
  [detail: string]: any;
}

/** What was measured of a text, validated by validateTextMetrics (text-font.ts). */
export interface TextMeasure {
  kind: string;
  text?: string;
  width?: number;
  lang?: string;
  characters?: string;
  maxLength?: number;
  perCharacter?: number;
  pairAdjustment?: number;
  widest?: string;
  bounds?: number[];
  allowance?: string;
  minContent?: number;
  overflowWrap?: string;
  wordBreak?: string;
  kerning?: boolean;
  lineWidth?: number[];
  profile?: LineStep[];
  spacedProfile?: LineStep[];
  baseline?: { ascent: number; descent: number; unitsPerEm?: number; ascender?: number; descender?: number; spaceAdvance?: number; weights?: number[] };
  [fact: string]: any;
}

/** The line count of a text from a width on; null where it is not known. */
export interface LineStep { atLeastInlineSize: number; lines: number | null }

/**
 * One declaration of a rule as the cascade reads it (css.ts). A marker stands for what the analysis does not model
 * ($unmodeled, $paintUnmodeled, $droppedImage): it has no value, and computeStyle takes it before it reads one.
 */
export interface Decl {
  property: string;
  /** Absent on a marker. */
  value?: string;
  file?: string;
  line?: number;
  important?: number;
  /** The value as written, where `value` is what stands for it. */
  specified?: string;
  /** The side a logical property means in an rtl box. */
  flip?: string;
  /** The value of text-wrap as written, on its longhands. */
  wrapShorthand?: string;
  /** A style attribute's value bound at run time. */
  dynamic?: { id: number; written: string };
  /** A custom property's parsed value, and a value with var() to substitute (variables.ts). */
  expression?: any;
  pending?: any;
  /** Markers: why the declaration, or the paint of its rule, is not modeled. */
  unmodeled?: string;
  paintUnmodeled?: string;
  droppedImage?: { property: string; value: string };
  code?: string;
  outOfFlowHide?: boolean;
  /** The property that an unmodeled declaration writes. */
  write?: { property: string; important: number };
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
  chain?: { compound: Selector; combinator: string }[];
  combinator?: string | null | undefined;
  limit?: Selector;
  scope?: Selector;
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
  activeLayout?: boolean;
  attached?: boolean;
  hoverLayout?: boolean;
  marker?: string;
  order?: number;
  preferences?: { feature: string; value: string }[];
  stateGeometry?: boolean;
  stateLayout?: boolean;
  unmodeled?: any[];
  webkitScrollbar?: boolean;
  writes?: { property: string; important: number }[];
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
  animations?: any[];
  backdropFilter?: string;
  borderColors: Record<string, string>;
  boxShadow?: string;
  caretColor?: string;
  clip?: string;
  clippedAway?: boolean;
  cursor?: string;
  decoration?: string;
  droppedImage?: any[];
  filter?: string;
  fontSize: string;
  fontStyle?: string;
  fontSynthesisWeight: string;
  fontWeight: string;
  hiddenVisually?: boolean;
  isolation?: string;
  listStyleType?: string;
  objectFit?: string;
  outlineColor?: string;
  outlineOffset?: string;
  outlineStyle?: string;
  outlineWidth?: string;
  paintUnmodeled?: boolean;
  position: string;
  scrollBehavior?: string;
  scrollMargin?: { top?: string; bottom?: string };
  scrollPadding?: { top?: string; bottom?: string };
  stacks?: boolean;
  touchAction?: string;
  transform?: string;
  transitions?: { property: string; duration: string }[];
  willChange?: string;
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
  overflowClips?: Record<string, boolean>;
  clipAxes?: Record<string, boolean>;
  clipOrigin?: Axes | null | undefined;
  /** The box as it is painted (a transform, a clip-path), where it differs from the layout's. */
  bounds?: any;
  borders?: Sides;
  /** Set on the row of a state that is not known. */
  unknown?: any;
  scroller?: boolean;
  sticky?: { parent: string } | null;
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
  extent?: Expression;
  content?: { left: Expression; top: Expression; inline: Expression; [fact: string]: any };
  contentBlockSize?: Expression | null;
  uaControl?: boolean;
  /** The states laid out again: hovered, focused, checked, under prefers-reduced-motion. */
  hoverStates?: any[];
  focusStates?: FocusState[];
  checkedStates?: any[];
  reducedMotion?: any[];
  placeholderPaint?: { region: Region; color: string; opacity: string }[];
  $mirrored?: Set<string>;
  alignsContent?: boolean;
  containingLabel?: string;
  contentBoxFull?: string[];
  contentLead?: Expression;
  contentLeadUnknown?: boolean;
  fixedTracks?: string;
  fullWidthMargins?: string[];
  imageRatio?: { width: number; height: number; basis: string; follows: boolean };
  outsideMarker?: string;
  pad?: string;
  paddingBlockEnd?: Expression;
  paddingInlineEnd?: Expression;
  painted?: boolean;
  paintsInline?: boolean;
  parentText?: string;
  rotatedBounds?: { origin: Axes; inline: Expression; block: Expression };
  rotatedBy?: string;
  self?: boolean;
  side?: string;
  strut?: Rational;
  vwInline?: string;
  widthFromAttribute?: number;
  wrapsByWords?: boolean;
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
  clipScope?: boolean;
  clipped?: boolean;
  clips?: { box: string; x: boolean; y: boolean };
  pageFlow?: boolean;
  subgrid?: boolean;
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
  selectors?: boolean; reportTextFonts?: boolean; reportControlStyles?: boolean; reportHiddenBoxes?: boolean; experimental_plugin?: any;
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

/** An item of a flex line as the layout resolves it: the sizes are functions of the viewport (engine.ts). */
export interface LineItem {
  grow: Rational;
  shrink: Rational;
  edges: Rational;
  base: Expression;
  minimum: Expression;
  maximum?: Expression | null;
  innerBase?: Rational;
  marginMain?: Rational;
  content?: boolean;
  percentItem?: boolean;
  baseAboveMaximum?: boolean;
  baseAtLeastMinimum?: boolean;
  baseBelowMinimum?: boolean;
  innerShare?: Rational | null;
  innerOffset?: Rational | null;
  [fact: string]: any;
}

/** A child of a flex container with its flex item (flex.ts), before the line is resolved. */
export interface FlexEntry { child: StyledBox; item: any; align: any; margins: any }

/** What a focused element paints in one region. */
export interface FocusState { region: Region; paint: Paint; authorOutline?: boolean; origin?: Axes | null; inline?: Expression | null; block?: Expression | null; [fact: string]: any }

/** One comparison of a media or container query (conditions.ts). */
export interface MediaFeature { feature: string; relation: string; value: Rational; orientation?: string; unit?: string; [fact: string]: any }

/** A touch or wheel listener of the option `listeners`. */
export type Listener = NonNullable<LayoutOptions['listeners']>[number];

/** One track of a flex line or of a grid axis, as flex() sizes it (engine.ts). */
export interface TrackDefinition { weight?: Rational; min?: Rational; auto?: any; [fact: string]: any }

/** A box's contract after validation: the caller's, with the bounds the text measurement and the layout add. */
export type BoxContract = Omit<LayoutBoxContract, 'textMetrics' | 'intrinsicBlockSize' | 'textRuns' | 'edgeContract'> & { textRuns?: readonly BoxContract[]; edgeContract?: BoxContract } & { textMetrics?: TextMeasure; intrinsicBlockSize?: any; [fact: string]: any };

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
  attrs?: HtmlAttribute[];
  childNodes?: HtmlNode[];
  parentNode?: HtmlNode | null;
  value?: string;
  content?: HtmlNode;
  sourceCodeLocation?: any;
  [fact: string]: any;
}

/** An attribute as parse5 gives it. */
export interface HtmlAttribute { name: string; value: string; namespace?: string }

/** An element of the parsed HTML. */
export type HtmlElement = HtmlNode & { tagName: string; attrs: HtmlAttribute[]; childNodes: HtmlNode[] };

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
  alignContent?: string;
  allocatedBlockSize?: SerializedExpression;
  allocatedInlineSize?: SerializedExpression;
  boxSizing?: string;
  boxSizingSource?: Source | undefined;
  childMarginCollapsedThrough?: boolean;
  code?: string;
  contentBlockSize?: SerializedExpression;
  contentInlineSize?: SerializedExpression;
  devicePixelRatio?: number;
  fallback?: string;
  family?: string;
  float?: string;
  gridItemDiffers?: string[];
  message?: string;
  paddingBlockSize?: SerializedExpression;
  paddingInlineSize?: SerializedExpression;
  region?: Region;
  scrollbarProfile?: string;
  severity?: string;
  [fact: string]: any;
}

/** A report while the stages still add to it: the published fields, and the stages' own facts ($…). */
export interface Report {
  ok: boolean;
  status: string;
  component?: string;
  scope: any;
  diagnostics: Finding[];
  sizes: SizeRow[];
  elements?: { path: string; tag: string; classes: string[]; [fact: string]: any }[];
  layoutWarnings?: Finding[];
  integrity?: any;
  accessibility?: any;
  pageScroll?: { fits: boolean; overflows: boolean; stable: boolean };
  transitionSizes?: string[];
  [fact: string]: any;
}

/** The options of an analysis, before validateOptions fills them in. */
export type Options = Record<string, any>;
