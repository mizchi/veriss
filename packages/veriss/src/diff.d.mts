import type {LayoutOptions, LayoutSummary, LayoutRange, LayoutRectangle} from './layout-contracts.d.ts';

export interface DiffOptions {
  before: string;
  after: string;
  targets: string[];
  viewport: {min: number; max: number; height: number};
  boxes?: LayoutOptions['boxes'];
}
interface Shortfall {code: string; box: string; path: string; axis: 'inline' | 'block'; required: string; available: string; shortfall: string}
export interface LayoutChange {
  target: string;
  fields: (keyof LayoutRectangle | 'presence')[];
  range: LayoutRange;
  witness: {width: string; before: Record<keyof LayoutRectangle, string> | null; after: Record<keyof LayoutRectangle, string> | null; shortfalls: {before: Shortfall[]; after: Shortfall[]}};
}
export interface LayoutDiff {
  version: 1;
  status: 'equal' | 'changed' | 'unknown';
  viewport: DiffOptions['viewport'];
  before: Pick<LayoutSummary, 'status' | 'diagnostics'>;
  after: Pick<LayoutSummary, 'status' | 'diagnostics'>;
  changes: LayoutChange[];
  shots: {width: number; height: number}[];
  reasons: string[];
  assumptions: string[];
}
export function diffLayout(html: string, options: DiffOptions): LayoutDiff;
