export interface SourceSpan {start:number;end:number}
export interface LayoutDeclaration {contract:import('./layout-contract.ts').ContractIR;source:SourceSpan}
export interface LayoutOptions {
  /** Record subtrees the layout explicitly excludes via display: none. */
  reportHiddenBoxes?: boolean;
  /** Opaque subject identifier; also used as the root path. */
  name?: string;
  /** Trusted exact native gutter geometries of the target environments. */
  scrollbars?: readonly LayoutScrollbarProfile[];
  /** Exact device pixel ratios to analyze, including resolution media queries. */
  devicePixelRatios?: readonly number[];
  /** Static counterparts of vlmkit's box-model integrity rules (ADR-0012). */
  integrity?: boolean | LayoutIntegrityOptions;
  /** Accessibility rules (WCAG); the report's `accessibility` member. */
  accessibility?: boolean | LayoutAccessibilityOptions;
  /** EXPERIMENTAL, UNSTABLE: rules turned off by code ({E_OR_W_CODE: 'off'}). Their findings move to `suppressed` and do
   * not count toward the status. Unknowns (U_) and assumptions cannot be turned off. */
  experimental_rules?: Record<string, 'off'>;
  css: string;
  cssFile?: string;
  /** Ordered reset sources, before css in the same author cascade. */
  reset?: readonly { css: string; file?: string }[];
  /** Real ancestors, outermost first; used for inherited styles, not host sizing. */
  ancestors?: readonly { tag: string; id?: string; classes?: readonly string[]; /** lang attribute (content language, inherited) */ lang?: string }[];
  /** Closed finite interval in CSS pixels. */
  viewport: { min: number; max: number; height?: { min: number; max: number } };
  /** Defaults to true when viewport.height is supplied. */
  block?: boolean;
  /** Host's total inline inset, outside the selected root. */
  hostInset?: number;
  hostBlockInset?: number;
  boxes?: Record<string, LayoutBoxContract> | undefined;
  /** Contracts by a box's path (the `path` of a diagnostic and of its `needs`), each for that box alone. */
  boxesByPath?: Record<string, LayoutBoxContract> | undefined;
  /**
   * What states that a box's content may scroll on an axis (ADR-0021). 'css' (default): a computed overflow of auto or
   * scroll does, unless the box's contract says `fit`. 'contract': only an `overflow`/`overflowBlock` contract does.
   */
  scrollIntent?: 'css' | 'contract';
  /** The device's safe-area insets in px, read by env(safe-area-inset-*) and the safe-area-target rule on a viewport-fit=cover page. */
  safeArea?: { top?: number; right?: number; bottom?: number; left?: number };
  /** The natural size of static image files by src, in px (read at build time): an img's loaded ratio. */
  images?: Record<string, { width: number; height: number }> | undefined;
  /**
   * Take an img's width/height attributes as its file's size where `images` does not give it (the layout before the
   * file loads; stated in `assumptions`). Default false: an img whose size depends on the attributes' ratio is Unknown.
   */
  trustImageAttributes?: boolean | undefined;
  /** What a frame's document holds, read by the caller on its own (with veriss or a browser): selector, a simple selector
   * of the iframe; paintsContent, false when its content paints nothing but a flat background; contentBlockSize, its
   * content's laid-out height in px; controls, the visible hit-testable controls in it; dismiss, whether one of them
   * closes it. Decides U_A11Y_CLICK_TRAP behind the frame and reports E_A11Y_DEAD_FRAME. #50 */
  frames?: { selector: string; paintsContent: boolean; contentBlockSize?: number; controls: number; dismiss: boolean }[];
  /** Touch and wheel listeners on a document root of the page or of a frame (frame: a simple selector of the iframe), as a
   * capture step reads them (CDP DOMDebugger.getEventListeners). A non-passive one may cancel scrolling: W_A11Y_SCROLL_BLOCKED,
   * or E_A11Y_SCROLL_BLOCKED with prevents: true (the capture step saw the handler cancel a synthetic event). #51 */
  listeners?: { frame?: string; target: 'window' | 'document' | 'html' | 'body'; type: 'touchstart' | 'touchmove' | 'wheel'; passive: boolean; prevents?: boolean }[];
  /** A dual-screen device's hinge in viewport px: what lies under it is not shown (the hinge-target rule). */
  hinge?: { left: number; top: number; width: number; height: number };
  /** EXPERIMENTAL, UNSTABLE: its shape may change or go away in any release. Facts the caller declares about its own
   * markup (at most 16 plugins). customElements names autonomous custom elements that render their own children (no
   * shadow root): they are laid out as block containers instead of Unknown (U_LAYOUT_ELEMENT). */
  experimental_plugin?: LayoutPlugin[];
}
/** EXPERIMENTAL, UNSTABLE: one experimental_plugin entry. */
export interface LayoutPlugin {
  /** [A-Za-z][\w.-]{0,63} */
  name: string;
  /** At most 256 tags, each a custom element name the box tree carries: [a-z][a-z0-9]*-[a-z0-9-]* (64 characters at most). */
  customElements?: Record<string, 'light'>;
}
/** What a component's own check cannot see of where it is placed (ADR 0031): judged where its root is. */
export interface PlacementFacts {
  /** Its pointer targets: none, some, or one under the target size (it passes only by the space around it). */
  targets: 'none' | 'any' | 'small';
  /** How far (px) a box of it paints or takes the pointer outside its root's border box, on each side. */
  outset: { top: number; right: number; bottom: number; left: number };
  /** Whether such a box may lie under an in-flow box that paints nothing (it is not positioned, or its z-index is negative). */
  under: boolean;
}
export interface LayoutBoxContract {
  /** For the box that stands for a child component: its summary's facts (veriss/component-summary). */
  placement?: PlacementFacts;
  /** Trusted sufficient content-width bound for every allowed input/font (the min-content width). */
  minInlineSize?: number;
  /**
   * Trusted max-content width: the content laid out on one unbroken line. Needs a `minInlineSize` no larger than it.
   * Sizes boxes that shrink-wrap their content (automatic table columns, flex items with an auto basis or width).
   */
  maxInlineSize?: number;
  /**
   * The least min-content and max-content widths a browser may take, where they may be less than `minInlineSize` and
   * `maxInlineSize` (`/text` sets it where the exact fit rule does not decide them). A layout that takes them is also
   * laid out at these, and a box whose block position or size differs there is Unknown.
   */
  intrinsicLow?: { minInlineSize: number; maxInlineSize?: number };
  /** Width of a text field's placeholder measured with its font; wider than the field's content box is W_A11Y_PLACEHOLDER_CLIPPED. */
  placeholderInlineSize?: number;
  minBlockSize?: number;
  /** Trusted exact auto content height, or an ascending inline-width profile. */
  intrinsicBlockSize?: number | readonly { atLeastInlineSize: number; blockSize: number | null; exceeds?: { lines: number; text: string } }[];
  /** The profile bounds the text's height from above (lines: N): decided only where a min-height or height holds it. */
  intrinsicBlockUpperBound?: true;
  /** `'one-line'`: CSS may wrap, but the text is expected on one line; narrower widths are E_LAYOUT_CONTENT. */
  wrap?: 'normal' | 'anywhere' | 'nowrap' | 'one-line';
  /** The computed wrapping the widths were measured under; where the CSS computes to another, the box is Unknown. */
  wrapping?: { whiteSpace: string; overflowWrap: string };
  /**
   * A form field's default width (its border box) as a browser drew it, and the style it was measured under, as the
   * reportControlStyles option gives it. Used where the style is the same; the CSS's own width comes first.
   */
  control?: { inlineSize: number; style: Record<string, string> };
  overflow?: 'fit' | 'scroll' | 'clip' | 'visible';
  overflowBlock?: 'fit' | 'scroll' | 'clip' | 'visible';
  /** Font the size bounds were measured with (`/text`); the computed CSS font must match or the box is Unknown. */
  /** stack: the whole font-family list, where the widths were measured as a browser resolved it (the first family may not be there). */
  /** lineHeight: left out where the contract gives widths only (they do not depend on it); the CSS line-height is then any. */
  /** ua: the values that are the UA's for a form control; the CSS must leave exactly these to the UA, on a form control. */
  /** ascent / descent: the font's whole-px ascent and descent as Chromium rounds them (both or neither), for the strut of a line that holds only an inline replaced box. */
  font?: { family: string; size: number; lineHeight?: number; weight?: number; style?: 'normal'; stack?: string; ua?: readonly ('family' | 'size')[]; ascent?: number; descent?: number };
  /** Provenance of font-derived bounds. A domain bound table indexed by character count. */
  textMetrics?: { kind: 'content'; text: string; width: number; font?: object; allowance?: string }
    | { kind: 'domain'; characters: string; maxLength: number; perCharacter: number; pairAdjustment: number; widest: string; bounds: number[]; font?: object; allowance?: string; linesBound?: { lines: number; provenFrom: number; fits?: number } }
    | { kind: 'lines'; text: string; width: number; minContent: number; overflowWrap: 'normal' | 'anywhere' | 'break-word'; profile: { atLeastInlineSize: number; lines: number | null }[]; lang?: string; font?: object; allowance?: string; kerning?: boolean };
  /** A table cell's anonymous text blocks, in DOM order: one contract per text run. */
  textRuns?: readonly Omit<LayoutBoxContract, 'textRuns'>[];
  /** Wrapping text whose pairs kern (textMetrics.kerning), measured for element edges inside it (inline elements, generated text): used for a box with inline elements. */
  edgeContract?: Omit<LayoutBoxContract, 'textRuns' | 'edgeContract'>;
}
export interface CheckedLayoutBoxContract extends Omit<LayoutBoxContract, 'overflow' | 'overflowBlock'> {
  overflow?: 'fit' | 'clip' | 'scroll';
  overflowBlock?: 'fit' | 'clip' | 'scroll';
}
export interface LayoutScrollbarProfile { name: string; inlineSize: number; blockSize: number; thinInlineSize?: number; thinBlockSize?: number }
export interface LayoutStructure {
  complete: boolean;
  variants: { id: number; choices: {kind:'state'|'branch'|'boundary'|'repeat'|'attribute';owner?:string;source?:number;arm?:number|string;count?:number;name?:string;value?:string|number|boolean|null;alternative?:number}[] }[];
  bounds: {component:string;owner:string;state:string;length:{min:number;max:number|null}}[];
}
/** Build artifact only. This attests to the model and trusted bounds, not analyzer soundness. */
export interface LayoutBuildCertificate {
  proof:import('./layout-z3.ts').LayoutProof;
  version: 1;
  status: 'verified';
  profile: 'closed-document';
  component: string;
  document: { file: string; sha256: string };
  stylesheet: { sha256: string };
  sources: { file: string; sha256: string }[];
  contracts: { viewport: LayoutOptions['viewport'] & { height: { min: number; max: number } }; boxes: Record<string, CheckedLayoutBoxContract>; scrollbars?:readonly LayoutScrollbarProfile[]; integrity?: true | LayoutIntegrityOptions; fonts?: readonly { family: string; file: string; sha256: string }[] };
  report: LayoutSummary & { ok: true; status: 'verified'; scope: LayoutSummary['scope'] & { axis: 'both'; blockSizing: true } };
  declarations?:import('./layout-contract.ts').ContractProof[];
}
export interface LayoutRange {
  min: number; max: number; minInclusive: boolean; maxInclusive: boolean;
  /** Rational values are authoritative; numeric endpoints are display approximations. */
  minExact: string; maxExact: string;
}
export interface LayoutDiagnostic extends LayoutScenarioIdentity {
  code: string; severity: 'error' | 'unknown'; message: string;
  box?: string; path?: string; range?: LayoutRange;
  axis?: 'inline' | 'block'; heightRange?: LayoutRange; region?: LayoutRegion;
  css?: { file: string; line: number; column?: number };
  hint?: string;
  /** On an Unknown: the box contracts that, given in options.boxes (or, by the path, options.boxesByPath), let the analysis go on past it (a measuring adapter reads these, not the message). */
  needs?: { path: string; box: string; contract: 'minInlineSize' | 'maxInlineSize' | 'control' }[];
  related?: { message:string; css:{file:string;line:number;column?:number} }[];
  conflict?: {properties:[string,string];longhands:string[]};
  source?: SourceSpan;
  witness?: { viewport: number; viewportExact: string; viewportHeight?: number; viewportHeightExact?: string; available: number; required: number };
  /** For a text domain: how many characters fit at the witness (font-derived contracts only). */
  text?: { maxLength: number; fitsUpTo: number; widest: string } | { lines: number; fitsLines: number };
  /** Build/debug provenance of both sides (ADR-0002). Never consulted by the proof. */
  explanation?: LayoutExplanation;
}
/** A declaration whose var() reference is guaranteed-invalid; it computes as unset (CSS Variables 1 section 3). */
export interface LayoutInvalidSubstitution {
  box:string; path:string; range:LayoutRange; heightRange?:LayoutRange;
  /** Authored property, possibly a shorthand, and the longhands it decided. */
  property:string; longhands:string[];
  css:{file:string;line:number}; reason:'guaranteed-invalid'|'cycle'; message:string; resolution:'unset';
}
export interface LayoutIntegrityOptions {
  /** WCAG 2.2 SC 2.5.8 target size for button/a (default 24). */
  targetSize?: number;
  /** 'all' parents (default) or only those with a border or background, as vlmkit judges. */
  protrusion?: 'all' | 'painted';
}
export interface LayoutAccessibilityOptions {
  contrast?: 'AA' | 'AAA';
  targetLevel?: 'AA' | 'AAA';
  /** Target size in CSS px (default 24, or 44 with targetLevel 'AAA'). */
  targetSize?: number;
  /** 'all' rules (default) or the 'core' ones. */
  profile?: 'all' | 'core';
  /** 'page' (default): the document is a page. 'embedded': it is the document of an iframe, whose page structure (h1,
   * main, landmarks, skip link) belongs to the page that embeds it, so the page-level rules are not applied. */
  document?: 'page' | 'embedded';
}
/** An accessibility warning: a diagnostic row reported beside `diagnostics`. */
export interface LayoutAccessibilityWarning extends Omit<LayoutDiagnostic, 'severity' | 'witness'> {
  severity: 'warning';
  /** A sample viewport inside the region. */
  witness?: { viewport: number; viewportExact: string; viewportHeight?: number; viewportHeightExact?: string };
  rule?: string;
  /** Usefulness tier of the rule ('core', 'heuristic', 'dom', ...). */
  tier?: string;
  /** The region's constraints when the analysis has a block axis. */
  regionConstraints?: (LayoutAffine & { strict: boolean })[];
  /** Rule-specific details (side, inset, ratio, ...). */
  [detail: string]: unknown;
}
/** A finding a rule would report but does not, with the reason (user agent control, essential, equivalent). */
export interface LayoutAccessibilityExemption extends LayoutScenarioIdentity { code: string; rule: string; box: string; path: string; range: LayoutRange; heightRange?: LayoutRange; region?: LayoutRegion; reason: string; equivalent?: string }
export interface LayoutIntegrityRow extends LayoutScenarioIdentity { code: string; severity: 'error' | 'warning'; rule: string; message: string; box: string; path: string; range: LayoutRange; heightRange?: LayoutRange; other?: string; parent?: string; axis?: 'inline' | 'block'; reason?: string }
export interface LayoutCSSCondition { kind:'media'|'container'; name?:string; params:string; css:{file:string;line:number} }
export interface LayoutCSSOrigin { file:string; line:number; selector:string; layer?:string; specified:string; conditions?:LayoutCSSCondition[] }
export type LayoutExplanationFact =
  | { path:string; box:string; owner:string; property:string; value:string; origin:'author'; css:LayoutCSSOrigin; overridden?:{css:LayoutCSSOrigin}[]; dormant?:{css:LayoutCSSOrigin}[] }
  | { path:string; box:string; owner:string; property:string; value:string; origin:'default'; overridden?:{css:LayoutCSSOrigin}[]; dormant?:{css:LayoutCSSOrigin}[] }
  | { kind:'viewport'; axis:'inline'|'block'; hostInset?:number }
  | { kind:'contract'; path:string; box:string; owner:string; property:'minInlineSize'|'minBlockSize'; value:number; selector:string; trusted:true };
export interface LayoutExplanation {
  version:1;
  /** Facts that determine the offered size (parent tracks/gaps up to a definite size or the viewport). */
  available:{facts:LayoutExplanationFact[]};
  /** Facts that determine the box's own requirement. */
  required:{facts:LayoutExplanationFact[]};
}
export interface LayoutScenarioIdentity { variant?:number; scrollbarProfile?:string; devicePixelRatio?:number }
export interface LayoutElement extends LayoutScenarioIdentity {
  path:string;tag:string;id?:string;classes:string[];owner:string;
  targets?:string[];targetIdentity?:'stable'|'unknown';
}
export interface LayoutPosition {
  /** Unscrolled border rectangle relative to the analyzed root border origin. */
  rect?:LayoutRectangle;
  position?:'static'|'relative'|'absolute';
  /** Local border-box origin in the actual containing block's padding box. */
  origin?:{inline:LayoutAffine;block:LayoutAffine};
  containingBlock?:{path:string;inline:LayoutAffine;block:LayoutAffine};
}
export interface LayoutRectangle {inlineStart:LayoutAffine;blockStart:LayoutAffine;inlineSize:LayoutAffine;blockSize:LayoutAffine}
export interface LayoutSummary {
  /** EXPERIMENTAL, UNSTABLE: the findings of rules turned off by experimental_rules, with the list each came from. */
  suppressed?: (LayoutDiagnostic & {from: string})[];
  hiddenBoxes?: (LayoutScenarioIdentity & {path:string;range:LayoutRange;heightRange?:LayoutRange;region?:LayoutRegion})[];
  /** Author rules that reach a box veriss/component-summary put in for a child's root or for children (veriss-child,
   * veriss-slot), with the declarations they write (ADR 0031). */
  /** The inherited values (layout-relevant inherited properties and lang) of the body and of the boxes for a child's root
   * or for children: what a root inherits (ADR 0031). varied where they differ across the viewport's widths. */
  inheritedContext?: {path:string;tag:string;values?:Record<string,string>;varied?:true;custom?:Record<string,InheritedCustom>}[];
  /** The custom properties the boxes below the body read from it, with the body's value (null: not set, false: not
   * known) and whether a declaration that may move a box reads it (ADR 0031). */
  inheritedReads?: Record<string,{value:string|null|false;layout:boolean}>;
  /** With the accessibility checks: the paint layers behind the body, a child's tag, the box for children and each child of the body, and its own (ADR 0031). */
  paintContext?: {path:string;tag:string;behind?:PaintLayer[];own?:PaintLayer;varied?:true}[];
  /** With the accessibility checks and block sizing: what the boxes below the body leave to where they are placed (ADR 0031). */
  placement?: PlacementFacts;
  /** 'default' where the contrast assumed the UA canvas and text colors (defaultColors), else null. */
  paintCanvas?: 'default'|null;
  placeholderRules?: {path:string;tag:'veriss-child'|'veriss-slot';selector:string;file?:string;line?:number;declarations:{property:string;value?:string}[]}[];
  /** Structural identities, including CSS-hidden boxes; never contract assumptions. */
  elements?:LayoutElement[];
  layoutBindings?:(LayoutScenarioIdentity & {path:string;declaration:LayoutDeclaration})[];
  structure?: LayoutStructure;
  scrollbars?: {box:string;path:string;inlineSize:number;blockSize:number;viewport:boolean;variant?:number;scrollbarProfile?:string;range:LayoutRange;heightRange?:LayoutRange;region?:LayoutRegion}[];
  invalidSubstitutions?: LayoutInvalidSubstitution[];
  layoutWarnings?: (LayoutScenarioIdentity & { code: string; severity: 'warning'; message: string; [detail: string]: unknown })[];
  integrity?: { rules: string[]; targetSize: number; protrusion: 'all' | 'painted'; warnings: LayoutIntegrityRow[]; exempted: LayoutIntegrityRow[] };
  /** Present when options.accessibility is set. */
  accessibility?: { rules: string[]; profile: 'all' | 'core'; contrast: 'AA' | 'AAA'; targetLevel: 'AA' | 'AAA'; targetSize: number; warnings: LayoutAccessibilityWarning[]; exempted: LayoutAccessibilityExemption[]; notes: string[] };
  version: 1; ok: boolean; status: 'verified' | 'violated' | 'unknown'; component: string;
  scope: { axis: 'inline' | 'both'; viewport: LayoutRange & { height?: LayoutRange | null }; hostInset: number; hostBlockInset?: number; closedCSS: true; browserRounding: false; blockSizing: boolean; scrollbarProfiles?:readonly LayoutScrollbarProfile[] };
  assumptions: string[];
  styleSources: { kind: 'reset' | 'app'; file: string }[];
  diagnostics: LayoutDiagnostic[];
  policies: (LayoutScenarioIdentity & { box: string; path: string; axis: 'inline' | 'block'; overflow: 'fit' | 'scroll' | 'clip' | 'visible'; range: LayoutRange; heightRange?: LayoutRange; region?: LayoutRegion })[];
  checks: (LayoutScenarioIdentity & { box: string; path: string; code: string; axis: 'inline' | 'block'; range: LayoutRange; heightRange?: LayoutRange; region?: LayoutRegion; available: LayoutAffine; required: LayoutAffine; enforced: boolean; /** Waived only because the viewport scrolls (the document root taller than the viewport). */ pageScroll?: boolean })[];
  sizes: (LayoutScenarioIdentity & LayoutPosition & { box: string; path: string; /** The author's display (a block container is laid out as a one-column grid inside; it is reported as block). */ display?: string; float?: string; alignContent?: string; childMarginCollapsedThrough?: true; range: LayoutRange; heightRange?: LayoutRange; region?: LayoutRegion; allocatedInlineSize:LayoutAffine;allocatedBlockSize?:LayoutAffine;inlineSize: LayoutAffine; blockSize?: LayoutAffine;contentInlineSize:LayoutAffine;contentBlockSize?:LayoutAffine;paddingInlineSize?:LayoutAffine;paddingBlockSize?:LayoutAffine; boxSizing: 'border-box' | 'content-box'; boxSizingSource?: { file: string; line: number; selector: string; layer?: string; specified: string } })[];
  queries: (LayoutScenarioIdentity & { box: string; path: string; range: LayoutRange; heightRange?:LayoutRange;region?:LayoutRegion;name?: string; target?: string; targetPath?: string; matched: boolean })[];
  /** Resolved shared tracks, local line numbering, effective gap and edge insets. Build-only. */
  subgrids: LayoutSubgrid[];
}
export interface LayoutSubgrid extends LayoutScenarioIdentity {
  box: string; path: string; axis: 'inline' | 'block';
  parent: string; parentPath: string; startLine: number; span: number;
  gap: string; insets: [string, string]; tracks: LayoutAffine[];
  range: LayoutRange; heightRange?: LayoutRange; region?: LayoutRegion;
}
export interface LayoutAffine { coefficient: string; constant: string; heightCoefficient?: string }
export interface LayoutRegion { vertices: { width: string; height: string }[]; constraints: (LayoutAffine & { strict: boolean })[] }

/** A custom property set at the body, or between it and a placeholder: its value there, and the names it takes from the body. */
export interface InheritedCustom {value:string|null|false;reads:string[]}
/** A paint layer as the contrast reads it (paintContext). */
export interface PaintLayer {color:string;backgroundColor:string;backgroundImage:string;opacity:string;filter:string;position:string;paintUnmodeled?:true}
