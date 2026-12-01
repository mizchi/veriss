import type {CriticalPath, ShiftTarget} from './critical.mjs';

export interface ShiftRect { x: number; y: number; width: number; height: number }
export interface ObservedShift {
  startTime: number;
  value: number;
  cls: number;
  sources: {
    selector: string | null;
    line: number | null;
    contract: string | null;
    target: ShiftTarget | null;
    previousRect: ShiftRect;
    currentRect: ShiftRect;
  }[];
}
export function observeLayoutShifts(options?: {
  criticalPath?: Pick<CriticalPath, 'contracts'>;
  onShift?: (event: ObservedShift) => void;
}): {
  readonly supported: boolean;
  readonly cls: number | null;
  assertBudget(max?: number): void;
  disconnect(): void;
};

/** Replaces the dedicated outlet's children, reserving space until the application commits the route. */
export function applySkeleton(outlet: HTMLElement, plan: import('./skeleton.mjs').SkeletonPlan, options?: {nonce?: string}): {
  /** Atomically replace the current placeholder. Stale handles return false. */
  replace(...nodes: (Node | string)[]): boolean;
  /** Cancel, or release aria-busy after a framework has mounted its own DOM. */
  remove(): boolean;
};
