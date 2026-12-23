// Types for the adapted renderer (originally blackhole.d.ts / graph.d.ts from second-brain-black-hole 0.1.3, MIT).
export type Edge = [number, number];
export interface Region { center: number[]; spread: number[]; density: number; extent?: number }
export interface MapNode {
  title: string; region: string; path: string; degree: number; ideas?: string[];
  category?: string; color?: string; position?: number[];
  /** LuauBrain: always labelled while its region is open. */
  pin?: boolean;
}
export interface MapGraph { nodes: MapNode[]; edges: Edge[]; regions: Record<string, Region> }
export interface SelectInfo { index: number | null; idea: { page: number; k: number; title: string } | null; event: PointerEvent | null }
export type Quality = 'low' | 'medium' | 'high';
export interface BlackHoleOptions {
  onSelect?: (node: MapNode | null, info: SelectInfo) => void;
  readingPanel?: boolean;
  onRegionChange?: (name: string | null, source: 'hub' | 'select' | 'api' | 'update') => void;
  onHover?: (index: number | null, at: { x: number; y: number }) => void;
  onCoreClick?: () => void;
  onFps?: (fps: number) => void;
  onMotionChange?: (enabled: boolean) => void;
  label?: string;
  quality?: Quality;
  /** LuauBrain: overrides the OS prefers-reduced-motion setting. */
  reducedMotion?: boolean;
  maxFps?: number;
  /** LuauBrain: opening camera flight. */
  intro?: boolean;
}
export interface BlackHole {
  update(graph: MapGraph): void;
  resize(): void;
  destroy(): void;
  resetCamera(): void;
  select(index: number | null): void;
  focusRegion(name: string | null): void;
  zoomBy(factor: number): void;
  flyHome(): void;
  setOverlayOpen(open: boolean): void;
  setMotion(enabled: boolean): void;
  hubButton(name: string): HTMLButtonElement | undefined;
  readonly region: string | null;
  readonly selected: number | null;
  readonly motion: boolean;
  readonly moving: boolean;
}
