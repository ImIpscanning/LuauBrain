export * from './types';
import type { BlackHole, BlackHoleOptions, MapGraph } from './types';
export function createBlackHole(container: HTMLElement, graph: MapGraph, options?: BlackHoleOptions): BlackHole;
export function supportsWebGL2(doc: Document): boolean;
