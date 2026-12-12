import { useCallback, useRef, useState, type ReactNode } from 'react';

/** Two-pane horizontal split with a pointer- and keyboard-resizable divider. Size persists per id. */
export function Split({ id, left, right, initial = 300, min = 180, max = 640, side = 'left' }: {
  id: string; left: ReactNode; right: ReactNode; initial?: number; min?: number; max?: number;
  /** Which pane has the fixed size. */
  side?: 'left' | 'right';
}) {
  const key = `luaubrain.split.${id}`;
  const [size, setSize] = useState(() => {
    const saved = Number(localStorage.getItem(key));
    return saved >= min && saved <= max ? saved : initial;
  });
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ x: number; size: number } | null>(null);
  const commit = useCallback((v: number) => {
    const clamped = Math.round(Math.min(max, Math.max(min, v)));
    setSize(clamped);
    localStorage.setItem(key, String(clamped));
  }, [key, min, max]);

  const fixed = { width: size, flexShrink: 0 };
  return (
    <div className="split">
      <div className="split-pane" style={side === 'left' ? fixed : { flex: 1 }}>{left}</div>
      <button
        type="button"
        className="resizer"
        role="separator"
        aria-orientation="vertical"
        aria-valuenow={size}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-label="Redimensionar panel"
        data-dragging={dragging}
        onPointerDown={e => { start.current = { x: e.clientX, size }; setDragging(true); e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={e => {
          if (!start.current) return;
          const dx = e.clientX - start.current.x;
          commit(start.current.size + (side === 'left' ? dx : -dx));
        }}
        onPointerUp={() => { start.current = null; setDragging(false); }}
        onPointerCancel={() => { start.current = null; setDragging(false); }}
        onKeyDown={e => {
          const step = e.shiftKey ? 48 : 16;
          if (e.key === 'ArrowLeft') commit(size + (side === 'left' ? -step : step));
          else if (e.key === 'ArrowRight') commit(size + (side === 'left' ? step : -step));
          else return;
          e.preventDefault();
        }}
      />
      <div className="split-pane" style={side === 'right' ? fixed : { flex: 1 }}>{right}</div>
    </div>
  );
}
