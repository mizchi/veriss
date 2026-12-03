export type MotionEasing = 'linear' | 'smoothstep' | 'step-end';

export interface MotionStep<Tag extends string = string> {
  readonly duration: number;
  readonly to?: number;
  readonly tag?: Tag;
  readonly easing?: MotionEasing;
}

export interface MotionTrack<Tag extends string = string> {
  readonly duration: number;
  readonly segments: ReadonlyArray<{
    readonly start: number;
    readonly end: number;
    readonly from: number;
    readonly to: number;
    readonly tag: Tag | null;
    readonly easing: MotionEasing;
  }>;
  sample(time: number): {value: number; tag: Tag | null; done: boolean};
}

export function createMotionTrack<Tag extends string = string>(initial: number, steps: ReadonlyArray<MotionStep<Tag>>): MotionTrack<Tag>;
