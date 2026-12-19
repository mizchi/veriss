
/** The structural part of a Playwright Locator these checks use (no import of playwright). Named apart from index's
 * LocatorLike (what analyzeLocator uses): index re-exports this module, and its own LocatorLike would hide this one. */
export interface ContractLocatorLike { elementHandles(): Promise<{ dispose(): Promise<void> }[]>; toString(): string }
/** A CSS selector string (matched in the document with querySelectorAll) or a Playwright Locator. It must match exactly one element. */
export type ContractTarget = string | ContractLocatorLike;

export type Contract =
  | { kind: 'contains'; parent: ContractTarget; child: ContractTarget }
  | { kind: 'noOverlap'; a: ContractTarget; b: ContractTarget }
  | { kind: 'clickable'; target: ContractTarget }
  | { kind: 'noHorizontalScroll'; target: ContractTarget };

/** The child's border box lies inside the parent's content box (inside its padding, borders and scrollbars). */
export function contains(parent: ContractTarget, child: ContractTarget): Contract;
/** The two border boxes share no area; touching edges is no overlap. */
export function noOverlap(a: ContractTarget, b: ContractTarget): Contract;
/** Visible and enabled, and at the current scroll position the centre of its first box hits it or a descendant. */
export function clickable(target: ContractTarget): Contract;
/** scrollWidth − clientWidth is 0. On html (the scrolling element) it is the page's; children that scroll on their own are listed apart. */
export function noHorizontalScroll(target: ContractTarget): Contract;

export interface Rect { left: number; top: number; right: number; bottom: number; width: number; height: number }

/** Why a contract could not be judged. `target` is the role (parent, child, a, b, target). */
export interface ContractProblem {
  target: string;
  code: 'missing' | 'ambiguous' | 'invalid-selector' | 'other-frame' | 'no-box' | 'inline' | 'transformed';
  /** How many elements the target matched (missing, ambiguous). */
  matches?: number;
  /** The element whose transform makes the client rect only a bound (transformed). */
  element?: string;
}

export interface ContainsEvidence {
  parent: { label: string; rect: Rect; contentBox: Rect };
  child: { label: string; rect: Rect };
  /** How far the child's border box goes past each edge of the parent's content box, in CSS px (0 inside). */
  overflow: { top: number; right: number; bottom: number; left: number };
  edges: ('top' | 'right' | 'bottom' | 'left')[];
}
export interface NoOverlapEvidence {
  a: { label: string; rect: Rect };
  b: { label: string; rect: Rect };
  /** The largest area the two share (between their box fragments); null when none. */
  intersection: Rect | null;
  /** One is the other's ancestor. */
  nested: boolean;
}
export interface ClickableEvidence {
  target: { label: string; rect: Rect | null };
  visible: boolean;
  enabled: boolean;
  disabledBy?: ':disabled' | 'aria-disabled' | 'inert';
  /** The centre of the first box fragment, in viewport coordinates; null when the target has no box. */
  point: { x: number; y: number } | null;
  inViewport: boolean;
  /** What document.elementFromPoint returned at the point (followed into open shadow roots); null when not hit-tested. */
  hit: { label: string; isTarget: boolean; insideTarget: boolean } | null;
}
export interface NoHorizontalScrollEvidence {
  scope: 'page' | 'element';
  label: string;
  scrollWidth: number;
  clientWidth: number;
  /** scrollWidth − clientWidth (at least 0). */
  overflow: number;
  /** The overflow-x in effect: for the page, the root's, or the body's when the root's is visible. */
  overflowX: string;
  /** Page only: descendants with overflow-x auto or scroll that scroll horizontally; they do not count against the page. At most 20. */
  scrollableChildren?: { label: string; overflow: number }[];
  scrollableChildrenLeft?: number;
}

interface ResultBase<K extends Contract['kind'], E> {
  kind: K;
  /** A browser observation at observedAt, not a static result over a viewport range: a pass is never `verified`. */
  basis: 'browser-observation';
  /** Each role's target as given: the selector, or the Locator's description. */
  targets: Record<string, string>;
  /** pass and fail hold for this viewport, scroll position and DOM state only. unknown: see problems. */
  status: 'pass' | 'fail' | 'unknown';
  message: string;
  evidence: E | null;
  problems?: ContractProblem[];
}
export type ContractResult =
  | ResultBase<'contains', ContainsEvidence>
  | ResultBase<'noOverlap', NoOverlapEvidence>
  | ResultBase<'clickable', ClickableEvidence>
  | ResultBase<'noHorizontalScroll', NoHorizontalScrollEvidence>;

export interface ContractsReport {
  basis: 'browser-observation';
  /** fail if any contract fails, else unknown if any is unknown, else pass. */
  status: 'pass' | 'fail' | 'unknown';
  /** The state every result was observed in (all in one task). */
  observedAt: { viewport: { width: number; height: number }; scroll: { x: number; y: number }; devicePixelRatio: number };
  results: ContractResult[];
}

/** Checks the contracts on the page as it stands now, without clicking, scrolling or focusing anything. */
export function checkContracts(page: { evaluate<T, A>(fn: (arg: A) => T | Promise<T>, arg: A): Promise<T>; mainFrame?(): unknown }, contracts: Contract[]): Promise<ContractsReport>;
