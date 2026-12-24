// Sample a numeric track by absolute time. No clock, DOM or rendering side effects.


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

export function createMotionTrack<Tag extends string = string>(initial: number, steps: ReadonlyArray<MotionStep<Tag>>): MotionTrack<Tag> {
  if (!Number.isFinite(initial)) throw new RangeError('initial must be finite');
  const segments: any[] = [];
  let start = 0, from = initial;
  for (const {duration, to = from, tag = null, easing = 'linear'} of steps) {
    const end = start + duration;
    if (!Number.isFinite(duration) || duration < 0 || !Number.isFinite(end) || (duration > 0 && end === start)) {
      throw new RangeError('duration must give a finite, representable interval');
    }
    if (!Number.isFinite(to)) throw new RangeError('to must be finite');
    if (!['linear', 'smoothstep', 'step-end'].includes(easing)) throw new RangeError('unknown easing: ' + easing);
    if (duration > 0) segments.push(Object.freeze({start, end, from, to, tag, easing}));
    start = end;
    from = to;
  }
  const duration = start, finalValue = from;
  function sample(time: number) {
    if (!Number.isFinite(time)) throw new RangeError('sample time must be finite');
    const t = Math.max(0, time);
    if (t >= duration) return {value: finalValue, tag: null, done: true};
    // Find the first segment whose end is strictly after t, including on reverse seeks.
    let low = 0, high = segments.length - 1;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (segments[mid].end <= t) low = mid + 1;
      else high = mid;
    }
    const section = segments[low];
    let progress = (t - section.start) / (section.end - section.start);
    if (section.easing === 'smoothstep') progress = progress * progress * (3 - 2 * progress);
    if (section.easing === 'step-end') progress = 0;
    const value = section.from === section.to ? section.from : section.from * (1 - progress) + section.to * progress;
    return {value, tag: section.tag, done: false};
  }
  return Object.freeze({duration, segments: Object.freeze(segments), sample});
}
