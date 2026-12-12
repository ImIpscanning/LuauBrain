import { CornerDownLeft, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { SearchHit } from '../api/contracts';
import { colorOf } from '../graph/palette';
import { useApp } from '../state/app';
import { useSettings } from '../state/settings';
import { openHit, useDebounced } from '../views/SearchView';
import { NAV, shortcutOf } from './nav';

interface Item { id: string; group: string; label: string; icon?: ReactNode; meta?: string; run(): void }

export function CommandPalette() {
  const open = useApp(s => s.paletteOpen);
  const setOpen = useApp(s => s.setPalette);
  if (!open) return null;
  return <PaletteBody close={() => setOpen(false)} />;
}

function PaletteBody({ close }: { close(): void }) {
  const go = useApp(s => s.go);
  const backend = useApp(s => s.backend);
  const projectId = useApp(s => s.projectId);
  const toggleInspector = useApp(s => s.toggleInspector);
  const settings = useSettings();
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const [found, setFound] = useState<{ query: string; hits: SearchHit[]; failed: boolean } | null>(null);
  const query = useDebounced(text.trim(), 160);
  const searching = query.length >= 2 && !!backend;
  const hits = useMemo(() => (searching && found?.query === query ? found.hits : []), [searching, found, query]);
  const searchState = !searching ? 'idle' : found?.query !== query ? 'loading' : found.failed ? 'error' : 'idle';
  const list = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<Element | null>(document.activeElement);

  useEffect(() => () => { (returnFocus.current as HTMLElement | null)?.focus?.(); }, []);

  useEffect(() => {
    if (!backend || query.length < 2) return;
    let alive = true;
    backend.search({ query, projectId, limit: 8 }).then(
      page => { if (alive) setFound({ query, hits: page.items, failed: false }); },
      () => { if (alive) setFound({ query, hits: [], failed: true }); },
    );
    return () => { alive = false; };
  }, [backend, query, projectId]);

  const items = useMemo<Item[]>(() => {
    const q = text.trim().toLowerCase();
    const match = (s: string) => !q || s.toLowerCase().includes(q);
    const nav: Item[] = NAV.filter(n => match(n.label)).map(n => ({
      id: `nav-${n.id}`, group: 'Ir a', label: n.label, icon: <n.icon />, meta: shortcutOf(n.id) ? `Ctrl+${shortcutOf(n.id)}` : n.phase, run: () => go(n.id),
    }));
    const actions: Item[] = [
      { id: 'a-2d', group: 'Acciones', label: settings.graphMode === '2d' ? 'Black Hole: cambiar a vista 3D' : 'Black Hole: cambiar a vista 2D', run: () => { settings.set('graphMode', settings.graphMode === '2d' ? 'auto' : '2d'); go('blackhole'); } },
      { id: 'a-motion', group: 'Acciones', label: 'Alternar movimiento reducido', run: () => settings.set('motion', settings.motion === 'reduce' ? 'system' : 'reduce') },
      { id: 'a-insp', group: 'Acciones', label: 'Alternar inspector', meta: 'Ctrl+I', run: toggleInspector },
      { id: 'a-q-low', group: 'Acciones', label: 'Calidad gráfica: baja', run: () => settings.set('quality', 'low') },
      { id: 'a-q-high', group: 'Acciones', label: 'Calidad gráfica: alta', run: () => settings.set('quality', 'high') },
    ].filter(a => match(a.label));
    const results: Item[] = hits.map(h => ({
      id: `hit-${h.entity_id}`, group: 'Resultados', label: h.title, meta: h.kind,
      icon: <span className="kind-dot" style={{ color: colorOf(h.kind), width: 7, height: 7 }} />,
      run: () => openHit(go, h.kind, h.entity_id),
    }));
    if (query.length >= 2) results.push({ id: 'search-all', group: 'Resultados', label: `Buscar «${query}» en todo`, icon: <Search />, run: () => go('search') });
    return [...nav, ...actions, ...results];
  }, [text, hits, query, go, settings, toggleInspector]);

  useEffect(() => { list.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active]);

  const choose = (item: Item | undefined) => { if (!item) return; close(); item.run(); };

  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Paleta de comandos">
        <div className="palette-input">
          <Search />
          <input
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={items[active]?.id}
            placeholder="Buscar comandos, memorias, símbolos…"
            value={text}
            onChange={e => { setText(e.target.value); setActive(0); }}
            onKeyDown={e => {
              if (e.key === 'ArrowDown') { setActive(a => Math.min(items.length - 1, a + 1)); e.preventDefault(); }
              else if (e.key === 'ArrowUp') { setActive(a => Math.max(0, a - 1)); e.preventDefault(); }
              else if (e.key === 'Enter') { choose(items[active]); e.preventDefault(); }
              else if (e.key === 'Escape') { close(); e.preventDefault(); }
            }}
          />
          {searchState === 'loading' && <span className="spinner" />}
        </div>
        <div className="palette-list" id="palette-list" role="listbox" ref={list}>
          {items.map((item, i) => {
            const header = item.group !== items[i - 1]?.group ? <div className="palette-group" key={`g-${item.group}`}>{item.group}</div> : null;
            return [header, (
              <div key={item.id} id={item.id} role="option" aria-selected={i === active} className="palette-item" data-active={i === active}
                onMouseMove={() => setActive(i)} onClick={() => choose(item)}>
                {item.icon}<span className="label">{item.label}</span>{item.meta && <span className="meta">{item.meta}</span>}
              </div>
            )];
          })}
          {!items.length && <div className="palette-group" style={{ textTransform: 'none' }}>Sin coincidencias</div>}
          {searchState === 'error' && <div className="palette-group" style={{ textTransform: 'none' }}>Búsqueda no disponible en el núcleo.</div>}
        </div>
        <div className="palette-foot"><span>↑↓ navegar</span><span><CornerDownLeft size={10} /> abrir</span><span>Esc cerrar</span></div>
      </div>
    </div>
  );
}
