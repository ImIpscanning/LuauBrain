import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import '../engine/blackhole/blackhole.css';
import { createBlackHole } from '../engine/blackhole/blackhole.js';
import type { BlackHole, MapGraph, MapNode, Quality } from '../engine/blackhole/types';

export interface BlackHoleHandle {
  select(index: number | null): void;
  focusRegion(name: string | null): void;
  zoomBy(f: number): void;
  reset(): void;
  setOverlayOpen(open: boolean): void;
}

interface Props {
  graph: MapGraph;
  quality: Quality;
  maxFps: number;
  motion: boolean;
  /** Rebuilds the engine; overrides the OS reduced-motion setting. */
  reducedMotion: boolean;
  label: string;
  onSelect?(index: number | null, node: MapNode | null): void;
  onRegionChange?(name: string | null): void;
  onHover?(index: number | null, at: { x: number; y: number }): void;
  onFps?(fps: number): void;
  onError?(error: unknown): void;
  className?: string;
}

/**
 * Owns one renderer instance. Data changes go through `update()` (keeps WebGL contexts and camera);
 * quality/FPS changes rebuild it; unmount calls `destroy()` which loses the WebGL contexts and frees canvases.
 * Callers must not pass an empty graph (the lens shader needs at least one region).
 */
export const BlackHoleCanvas = forwardRef<BlackHoleHandle, Props>(function BlackHoleCanvas(props, ref) {
  const { graph, quality, maxFps, motion, reducedMotion, label, className } = props;
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<BlackHole | null>(null);
  const callbacks = useRef(props);
  useEffect(() => { callbacks.current = props; });
  const graphRef = useRef(graph);
  useEffect(() => { graphRef.current = graph; }, [graph]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    try {
      engine.current = createBlackHole(el, graphRef.current, {
        readingPanel: true,
        quality,
        maxFps,
        reducedMotion,
        label,
        onSelect: (node, info) => callbacks.current.onSelect?.(info.index, node),
        onRegionChange: name => callbacks.current.onRegionChange?.(name),
        onHover: (index, at) => callbacks.current.onHover?.(index, at),
        onFps: fps => callbacks.current.onFps?.(fps),
      });
    } catch (error) {
      callbacks.current.onError?.(error);
    }
    return () => { engine.current?.destroy(); engine.current = null; };
  }, [quality, maxFps, reducedMotion, label]);

  useEffect(() => { engine.current?.update(graph); }, [graph]);
  useEffect(() => { engine.current?.setMotion(motion); }, [motion, quality, maxFps]);

  useImperativeHandle(ref, () => ({
    select: i => engine.current?.select(i),
    focusRegion: name => engine.current?.focusRegion(name),
    zoomBy: f => engine.current?.zoomBy(f),
    reset: () => engine.current?.resetCamera(),
    setOverlayOpen: open => engine.current?.setOverlayOpen(open),
  }), []);

  return <div ref={host} className={className ?? 'bh-canvas'} />;
});
