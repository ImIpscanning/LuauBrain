// Accessible 2D fallback for machines without WebGL2 or when the user prefers it. Canvas 2D, drawn
// on demand (no animation loop), deterministic layout per group so stars keep their place across updates.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { MapGraph } from '../engine/blackhole/types';

interface Props {
  graph: MapGraph;
  selected: number | null;
  onSelect(index: number | null): void;
}

export function layout2D(graph: MapGraph): [number, number][] {
  const groups = Object.keys(graph.regions);
  const members = new Map<string, number[]>(groups.map(g => [g, []]));
  graph.nodes.forEach((n, i) => members.get(n.region)?.push(i));
  const out: [number, number][] = new Array(graph.nodes.length);
  groups.forEach((g, gi) => {
    const angle = (gi / Math.max(1, groups.length)) * Math.PI * 2 - Math.PI / 2;
    const cx = groups.length > 1 ? Math.cos(angle) * 0.55 : 0, cy = groups.length > 1 ? Math.sin(angle) * 0.55 : 0;
    const list = members.get(g) ?? [];
    const spread = 0.08 + 0.3 * Math.sqrt(list.length / Math.max(1, graph.nodes.length));
    list.forEach((i, k) => {
      const r = spread * Math.sqrt((k + 0.5) / list.length);
      const a = k * 2.399963229728653;
      out[i] = [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    });
  });
  return out;
}

export function Graph2D({ graph, selected, onSelect }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const positions = useMemo(() => layout2D(graph), [graph]);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [hover, setHover] = useState<number | null>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const toScreen = (p: [number, number], w: number, h: number): [number, number] => {
    const s = Math.min(w, h) * 0.45 * view.k;
    return [w / 2 + (p[0] + view.x) * s, h / 2 + (p[1] + view.y) * s];
  };

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const draw = () => {
      const { width: w, height: h } = el.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
      const ctx = el.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const active = selected ?? hover;
      const adjacent = new Set<number>();
      if (active !== null) graph.edges.forEach(([a, b]) => { if (a === active) adjacent.add(b); if (b === active) adjacent.add(a); });
      ctx.lineWidth = 0.7;
      for (const [a, b] of graph.edges) {
        const pa = positions[a], pb = positions[b];
        if (!pa || !pb) continue;
        const lit = a === active || b === active;
        ctx.strokeStyle = lit ? 'rgba(255,255,255,.55)' : 'rgba(180,190,255,.08)';
        const [x1, y1] = toScreen(pa, w, h), [x2, y2] = toScreen(pb, w, h);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      }
      graph.nodes.forEach((n, i) => {
        const p = positions[i];
        if (!p) return;
        const [x, y] = toScreen(p, w, h);
        const r = 2.5 + Math.sqrt(n.degree) * 0.9;
        const dim = active !== null && i !== active && !adjacent.has(i);
        ctx.globalAlpha = dim ? 0.25 : 1;
        ctx.fillStyle = n.color ?? '#fff';
        ctx.beginPath(); ctx.arc(x, y, i === active ? r + 2 : r, 0, Math.PI * 2); ctx.fill();
        if (i === active) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.lineWidth = .7; }
      });
      ctx.globalAlpha = 1;
      ctx.font = '600 12px Inter Variable, Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      const groups = Object.keys(graph.regions);
      groups.forEach(g => {
        const idx = graph.nodes.map((n, i) => (n.region === g ? i : -1)).filter(i => i >= 0);
        if (!idx.length) return;
        const cx = idx.reduce((s, i) => s + (positions[i]?.[0] ?? 0), 0) / idx.length;
        const minY = Math.min(...idx.map(i => positions[i]?.[1] ?? 0));
        const [x, y] = toScreen([cx, minY], w, h);
        ctx.fillStyle = 'rgba(236,238,246,.85)';
        ctx.fillText(g, x, y - 12);
      });
      if (active !== null) {
        const p = positions[active];
        const n = graph.nodes[active];
        if (p && n) {
          const [x, y] = toScreen(p, w, h);
          ctx.font = '500 12px Inter Variable, Segoe UI, sans-serif';
          const tw = ctx.measureText(n.title).width + 20;
          ctx.fillStyle = 'rgba(12,14,24,.92)';
          ctx.beginPath(); ctx.roundRect(x - tw / 2, y - 40, tw, 24, 8); ctx.fill();
          ctx.fillStyle = '#eceef6';
          ctx.fillText(n.title, x, y - 24);
        }
      }
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
  });

  const pick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    let best: number | null = null, bestD = 10;
    positions.forEach((p, i) => {
      const [x, y] = toScreen(p, rect.width, rect.height);
      const d = Math.hypot(x - mx, y - my);
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  };

  return (
    <canvas
      ref={canvas}
      className="graph2d"
      role="img"
      aria-label={`Vista 2D del grafo: ${graph.nodes.length} nodos, ${graph.edges.length} conexiones. Use el buscador o el inspector para navegar.`}
      onPointerDown={e => { drag.current = { x: e.clientX, y: e.clientY, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={e => {
        if (drag.current) {
          const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y;
          if (!drag.current.moved && Math.hypot(dx, dy) < 4) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const s = Math.min(rect.width, rect.height) * 0.45 * view.k;
          setView(v => ({ ...v, x: v.x + dx / s, y: v.y + dy / s }));
          drag.current = { x: e.clientX, y: e.clientY, moved: true };
        } else {
          setHover(pick(e));
        }
      }}
      onPointerUp={e => { if (drag.current && !drag.current.moved) onSelect(pick(e)); drag.current = null; }}
      onWheel={e => setView(v => ({ ...v, k: Math.max(0.4, Math.min(6, v.k * Math.exp(-e.deltaY * 0.0015))) }))}
    />
  );
}
