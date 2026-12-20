import type {LayoutAffine, LayoutRange, LayoutSummary} from './layout-contracts.d.ts';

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
  /** fills: the root's border box is the allocated width wherever it is not violated (block-level, auto width, no inline margins). */
  root: { display: string; fills: boolean };
  /** Where the component renders children (ADR-0031 stage 3; empty until then). */
  slots: SummarySlot[];
  assumptions: string[];
  dependencies: SummaryDependency[];
}
export interface SummaryReason {
  code: string; box: string; path?: string; line?: number;
  /** The state's choices, as the adapter gives them. */
  choices?: Record<string, string | number | boolean | null>;
}
export interface SummarySlot {
  name: 'children'; path: string;
  inline: (LayoutRange & { size: LayoutAffine })[];
  sizedByContent: boolean;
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
}
export function inferSummary(analysis: SummaryInput, options?: InferSummaryOptions): ComponentSummary;
/** Whether CSS reads the viewport (@media, viewport units, position: fixed): then a host's width is not the viewport's. */
export function viewportDependent(css: string): boolean;
