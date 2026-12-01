import type {LayoutOptions} from './layout-contracts.d.ts';

export interface SkeletonOptions extends Pick<LayoutOptions, 'css' | 'boxes' | 'images' | 'trustImageAttributes'> {
  viewport: {min: number; max: number; height: {min: number; max: number}};
}
export interface SkeletonPlan {status: 'ready'; parts: number; css: string}
export function generateSkeleton(source: string, options: SkeletonOptions): SkeletonPlan | {status: 'unknown'; reasons: string[]};

export type PackedSkeleton = readonly [0, number, string] | readonly [1, number, string, ...string[]];
export function packSkeleton(plan: SkeletonPlan): PackedSkeleton;
