import { Check, ChevronDown, Orbit } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useQuery } from '../lib/useQuery';
import { useApp } from '../state/app';

/** Header project selector: a listbox in the app's own style (the native popup cannot be styled). */
export function ProjectPicker() {
  const projectId = useApp(s => s.projectId);
  const setProject = useApp(s => s.setProject);
  const projects = useQuery(b => b.listProjects(), []).data ?? [];
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const options = [{ id: null as string | null, name: 'Todos los proyectos' }, ...projects];
  const current = options.find(o => o.id === projectId) ?? options[0]!;

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open]);

  const close = () => { setOpen(false); button.current?.focus(); };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && open) { e.preventDefault(); e.nativeEvent.stopImmediatePropagation(); close(); return; }
    if (e.key === 'Tab') { setOpen(false); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    if (!open) { setOpen(true); return; }
    const items = [...root.current!.querySelectorAll<HTMLElement>('[role="option"]')];
    const at = items.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1);
    items[(at + items.length) % items.length]?.focus();
  };

  return (
    <div className="picker" ref={root} onKeyDown={onKeyDown}>
      <button ref={button} className="pill" aria-haspopup="listbox" aria-expanded={open} aria-label={`Proyecto activo: ${current.name}`} disabled={!projects.length} onClick={() => setOpen(o => !o)}>
        <Orbit aria-hidden="true" /><span className="picker-name">{current.name}</span><ChevronDown className="picker-arrow" aria-hidden="true" />
      </button>
      {open && (
        <div className="picker-menu" role="listbox" aria-label="Proyecto activo">
          {options.map(o => (
            <button key={o.id ?? 'all'} role="option" aria-selected={o.id === current.id} onClick={() => { setProject(o.id); close(); }}>
              <span className="picker-name">{o.name}</span>{o.id === current.id && <Check aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
