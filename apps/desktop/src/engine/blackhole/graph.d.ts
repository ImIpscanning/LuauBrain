import type { Edge, Region } from './types';
export type ClusterMode = 'auto' | 'folders' | 'tags' | 'links';
export const CLUSTER_MODES: ClusterMode[];
export function degrees(count: number, edges: Edge[]): number[];
export function buildRegions(groups: string[]): { regions: Record<string, Region>; regionOf: (group: string) => string };
