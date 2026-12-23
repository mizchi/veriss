import type {LayoutAffine, LayoutBoxContract, LayoutDiagnostic, LayoutRange, LayoutSummary} from './layout-contracts.d.ts';

/** ADR-0031: what a parent needs of a component analysed on its own, without its source. Plain JSON. */
export interface ComponentSummary {
  version: 1; kind: 'summary';
  component: string; file: string;
  /** sha256 of the inputs (source, analysis options, CSS, the summary's own content and the dependencies' fingerprints). */
  fingerprint: string;
  /** The inline widths (CSS px) a parent may allocate to the root, judged over every state. */
  host: {
    analyzed: LayoutRange;
    verified: LayoutRange[];
    violated: (LayoutRange & { reason: SummaryReason })[];
    unknown: (LayoutRange & { reason: SummaryReason })[];
  };
  /** The accessibility findings, by host width (one without a range at every width); out of host, which is the
   * layout's alone. A parent reports a violation here as the child's only for a contrast and a target size; any other
   * may depend on where the child is placed, and is U_A11Y_CHILD (Unknown) there. */
  accessibility: {
    analyzed: LayoutRange;
    verified: LayoutRange[];
    violated: (LayoutRange & { reason: SummaryReason })[];
    unknown: (LayoutRange & { reason: SummaryReason })[];
  };
  /** fills: the root's border box is the allocated width wherever it is not violated (block-level, auto width, no inline margins). */
  /** inherits: the inherited values (layout-relevant inherited properties and lang) the root took where the summary was
   * made; null where they were not known or differed between states. A parent that gives other values is Unknown. */
  /** listItems: false where no box of the component is or may be a list item (no li, summary, display: list-item, child
   * component or children passed): then the list style (list-style-type, list-style-position) a parent gives is not a
   * difference. */
  /** block: the root's height at each host width (h), from the analysis with block sizing; with slotHeights, for each range
   * of the children's height s too (height = coefficient × h + constant + children × s). null without that analysis. */
  /** intrinsic: the root's min-content and max-content widths (null where not known); children: it renders children,
   * which change them. null without those analyses. */
  /** gridItem: the declarations that make the root lay out otherwise as the only item of a grid cell than in block flow
   * (empty: none); null where no root was placed. */
  root: { display: string; fills: boolean; inherits: Record<string, string> | null; listItems?: boolean; gridItem?: string[] | null; block: SummaryBlockPiece[] | null; intrinsic: { min: string | null; max: string | null; children: boolean } | null;
    /** What its text's contrast was judged against: null where not known (made without the accessibility checks). */
    paint: SummaryPaint | null };
  /** The elements it and its children render, and the rules it was analysed with (ADR-0031 stage 5): a parent finds the
   * rules that may style them otherwise than where the summary was made. rules: null where made without the CSS. */
  markup: { elements: { tag: string; classes: string[] }[]; rules: CssRule[] | null;
    /** The keys of the rules that may style other components' elements (a scoped stylesheet's own do not); absent: all. */
    reaching?: string[] };
  /** Where the component renders children (ADR-0031 stage 3; empty until then). */
  slots: SummarySlot[];
  assumptions: string[];
  dependencies: SummaryDependency[];
}
export type SummaryBlockPiece = LayoutRange & ({ size: { coefficient: string; constant: string; children?: string }; childrenHeight?: LayoutRange } | { reason: SummaryReason & { message?: string } });
export interface SummaryReason {
  code: string; box: string; path?: string; line?: number;
  /** The state's choices, as the adapter gives them. */
  choices?: Record<string, string | number | boolean | null>;
}
export interface SummaryBackdrop { layers: { background: string; image: string; opacity: string; filter: string; position: string; unmodeled?: true }[]; opaque: boolean; hazard: boolean }
export interface SummaryPaint { independent: boolean; backdrop: SummaryBackdrop; color: string; canvas: 'default' | null }
export interface SummarySlot {
  /** 'children' for the default slot ({children}, Vue's <slot>), else the slot's name (ADR-0031 stage 5). */
  name: string; path: string;
  inline: (LayoutRange & { size: LayoutAffine })[];
  sizedByContent: boolean;
  /** 'grid' where the children are an item of a grid there: they take the cell of the box that stands for them. */
  item?: 'grid';
  /** The inherited values the children get at the slot (from its ancestors in the component); null where not known. */
  inherits: Record<string, string> | null;
  /** What lies behind the box for the children (the children's contrast is judged against it); null where not known. */
  paint: { backdrop: SummaryBackdrop; color: string; canvas: 'default' | null; hazard: boolean } | null;
}
export interface SummaryDependency { component: string; file: string; fingerprint: string }

/** One analysed state: an adapter's state ({choices, report}) or a bare report. */
export interface SummaryState { choices?: SummaryReason['choices']; report: LayoutSummary }
/**
 * An analysis of one component: the shape adapter-core's analyzeStates returns, or a list of reports.
 * host: the adapter placed the root at an allocated width of [min, max] in place of the viewport, after it found the CSS
 * independent of the viewport (adapter-core's `host` option or an authored `host: fill <min>px <max>px`).
 */
export type SummaryInput = readonly LayoutSummary[] | {
  states: readonly SummaryState[];
  unknowns?: readonly { code?: string; message: string; box?: string }[];
  coverage?: { assumptions?: readonly string[] };
  /** All the CSS the states were analysed with (analyzeStates gives it): the summary keeps its rules (markup.rules). */
  analyzedCSS?: string;
  /** The CSS whose rules may style other components' elements, where a scope says (Svelte's :global rules and the page's). */
  reachCSS?: string;
  host?: { mode: string; min?: number; max?: number };
};
export interface InferSummaryOptions {
  component?: string;
  file?: string;
  /** The component's source text: part of the fingerprint. */
  source?: string;
  /** The analysis options: part of the fingerprint. */
  options?: unknown;
  /**
   * All the CSS the analysis read (page, reset and component). Where the input has no host range, it shows the CSS does
   * not depend on the viewport, so the viewport's width may stand for the host's; without either, every width is Unknown.
   */
  css?: string;
  dependencies?: readonly SummaryDependency[];
  /** The same component analysed with block sizing (its heights; ADR-0031 "子の高さ"). */
  blocks?: SummaryInput;
  /** The elements its children render (their summaries' markup.elements): a rule of a parent may reach them too. */
  markup?: { elements?: readonly { tag: string; classes: string[] }[] };
  /** The same component analysed with veriss-adapter-core's intrinsic option at min-content and max-content. */
  intrinsic?: { min: SummaryInput; max: SummaryInput };
}
export function inferSummary(analysis: SummaryInput, options?: InferSummaryOptions): ComponentSummary;
/** Whether CSS reads the viewport (@media, viewport units, position: fixed): then a host's width is not the viewport's. */
export function viewportDependent(css: string): boolean;
/** A style rule, one per complex selector; key names it with its conditions and declarations. */
export interface CssRule { selector: string; key: string }
export function cssRules(css: string): CssRule[];
export function splitSelectors(list: string): string[];

/** ADR-0031 stage 2: the markup and box contract that stand for a child with a summary at its tag in a parent. */
/** The intrinsicBlockSize profile of a child's placeholder: the summary's heights, or null where one is Unknown. */
export function blockProfile(summary: ComponentSummary, options?: { content?: ComponentSummary }): { atLeastInlineSize: number; blockSize: number }[] | null;
/** Why a layout may follow the viewport's height, read from its CSS and markup, or null. */
export function heightDependent(css: string, html?: string, options?: { scrollbars?: readonly { inlineSize: number; thinInlineSize?: number }[] }): string | null;
/** The child's min-content and max-content widths as its placeholder's contract, or null. */
export function contentWidths(summary: ComponentSummary, options?: { content?: ComponentSummary }): { min: number; max?: number } | null;
export function childPlaceholder(name: string, index: number, line?: number, options?: { heights?: { atLeastInlineSize: number; blockSize: number }[] | null; widths?: { min: number; max?: number } | null }): {
  html: string;
  boxes: Record<string, LayoutBoxContract>;
  /** The placeholder's path in the parent's report (null where no state renders it). */
  find(report: LayoutSummary): { path: string | null; line?: number };
};
export interface ChildPlacement {
  name: string; summary: ComponentSummary; path: string | null; line?: number;
  /** The summary of the markup the parent passes as children (its host: the slot's width), checked at slot(a(v)). */
  content?: ComponentSummary;
  /** The summaries of the markup passed to each slot by its name ('children': the default one); content stands for {children}. */
  contents?: Record<string, ComponentSummary>;
  /** The heights given to the child's placeholder (blockProfile): a tag given another height is Unknown on the block axis. */
  heights?: { atLeastInlineSize: number; blockSize: number }[];
  /** The selectors of the parent's rules that may style the child's elements otherwise than in its summary: U_SUMMARY_SCOPE. */
  reach?: readonly string[];
  /** The same for the children passed (through the child's markup, or the child's own rules). */
  contentReach?: readonly string[];
}
/** A finding of a parent about a child: E_LAYOUT_CHILD_HOST, U_LAYOUT_CHILD_HOST or U_LAYOUT_CHILD_SIZE. */
export interface ChildHostDiagnostic extends LayoutDiagnostic {
  child: string; line?: number;
  witness?: LayoutDiagnostic['witness'] & { allocated: number; allocatedExact: string };
  /** The child's reason at the allocated width: its summary's identity, the code and box there, and the host range.
   * For children the parent passes: the reason in the passed markup, and the child's slot they were checked in. */
  via?: (SummaryReason & Partial<SummaryDependency> & { host: LayoutRange; slot?: SummaryDependency & { name: 'children'; path: string } })[];
}
/**
 * The parent's report with each placed child checked against its summary: the width the parent gives the child's tag,
 * a(v), over every viewport range, in the child's host ranges. Findings inside a placeholder are dropped; an Unknown it
 * causes (the parent asks for its own size or its height) is U_LAYOUT_CHILD_SIZE. `dependencies` lists the summaries used.
 */
/** A state read without block sizing, joined with the block-axis Unknowns of the reading with heights (ADR-0031). */
export function withBlockAxisUnknown<R extends LayoutSummary>(inline: R, stopped: readonly LayoutDiagnostic[]): R & { blockAxis: { status: 'unknown'; diagnostics: number } };
export function checkChildren<R extends LayoutSummary>(report: R, children: readonly ChildPlacement[]): R & { dependencies: SummaryDependency[] };

/** ADR-0031 stage 3: the markup and box contract that stand for the children a component renders ({children}). */
export function slotPlaceholder(index: number, line?: number, options?: { height?: boolean; name?: string }): ReturnType<typeof childPlaceholder>;
/** What the children passed must fit: the slot's width on a viewport range. */
export interface SlotObligation { code: 'OBLIGATION'; severity: 'info'; box: '{children}'; path: string; slot: 'children'; line?: number; range: LayoutRange; size: LayoutAffine; message: string }
/**
 * The component's report with its slots read: where the children's width depends on what is passed (a slot sized by its
 * content, in a flex or grid container, or not filling its block) U_LAYOUT_SLOT_SIZE, otherwise an OBLIGATION.
 */
export function checkSlots<R extends LayoutSummary>(report: R, slots: readonly { path: string | null; line?: number }[]): R & { obligations: SlotObligation[] };
/** Whether a declaration of a rule that reaches a placeholder box may change where it is (ADR 0031): conservative. */
export function movesPlaceholder(declaration: { property: string; value: string }): boolean;
/** A summary Unknown at every host width in [0, max] for the reason given (a cycle, a module that did not compile). */
export function unknownSummary(input: { component?: string; file?: string; reason: SummaryReason & { message?: string }; max?: number; options?: unknown; dependencies?: SummaryDependency[] }): ComponentSummary;
