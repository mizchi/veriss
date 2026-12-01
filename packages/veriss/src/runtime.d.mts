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
