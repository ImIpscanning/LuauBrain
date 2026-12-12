// Small floating preview of a star's content: code lines for scripts/functions, the text of a memory.
import { useEffect, useState } from 'react';
import type { GraphNode } from '../api/contracts';
import { useApp } from '../state/app';

export interface HoverTarget { node: GraphNode; x: number; y: number }

/** `file:<project>:<path>` or `file:<project>:<path>#<name>:<line>` -> path and line (1-based). */
export function codeRef(node: GraphNode): { path: string; line: number } | null {
  const prefix = `file:${node.project_id}:`;
  if (!node.id.startsWith(prefix)) return null;
  const rest = node.id.slice(prefix.length);
  const hash = rest.lastIndexOf('#');
  if (hash < 0) return { path: rest, line: 1 };
  const line = Number(rest.slice(rest.lastIndexOf(':') + 1));
  return { path: rest.slice(0, hash), line: Number.isFinite(line) && line > 0 ? line : 1 };
}

// shortcut: unbounded per-session cache of hovered file texts; fine for a few projects, bound it if memory grows.
const cache = new Map<string, Promise<string>>();
const LINES = 12;

export function HoverPreview({ target }: { target: HoverTarget }) {
  const backend = useApp(s => s.backend);
  const { node } = target;
  const [text, setText] = useState<{ id: string; lines: string[]; from: number } | null>(null);

  useEffect(() => {
    if (!backend) return;
    let alive = true;
    // Wait a moment so sweeping the mouse across stars does not fetch every one of them.
    const timer = setTimeout(() => {
      const ref = codeRef(node);
      const key = ref ? `${node.project_id}:${ref.path}` : `${node.project_id}:${node.id}`;
      if (!cache.has(key)) {
        cache.set(key, (ref ? backend.readProjectFile(node.project_id, ref.path).then(f => f.content)
          : backend.getMemory(node.project_id, node.id).then(m => m.body)).catch(() => { cache.delete(key); return ''; }));
      }
      void cache.get(key)!.then(body => {
        if (!alive) return;
        const all = body.split('\n');
        const from = ref ? Math.max(1, ref.line) : 1;
        setText({ id: node.id, lines: all.slice(from - 1, from - 1 + LINES), from });
      });
    }, 220);
    return () => { alive = false; clearTimeout(timer); };
  }, [backend, node]);

  const left = Math.min(target.x + 18, window.innerWidth - 440);
  const top = Math.min(target.y + 18, window.innerHeight - 300);
  const ready = text?.id === node.id;
  const isCode = codeRef(node) !== null;
  return (
    <div className="hover-preview" style={{ left, top }} role="tooltip">
      <div className="hover-preview-head"><b>{node.label}</b><span>{node.kind}</span></div>
      {ready && text.lines.some(l => l.trim()) ? (
        isCode
          ? <pre>{text.lines.map((l, i) => <div key={i}><span className="ln">{text.from + i}</span>{l}</div>)}</pre>
          : <p>{text.lines.join('\n').slice(0, 420)}</p>
      ) : <p className="muted">{ready ? 'Sin contenido' : 'Cargando…'}</p>}
    </div>
  );
}
