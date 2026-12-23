// Layout of the prototype: full-screen universe underneath, header with brand block and pill buttons,
// modules open as the centred glass sheet (#home-panel), nodes as the right aside.
import { Command, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { dropTypes, pushDrop } from '../lib/drop';
import { useQuery } from '../lib/useQuery';
import { useApp, type ViewId } from '../state/app';
import { prefersReducedMotion, useSettings } from '../state/settings';
import { BlackHoleView } from '../views/BlackHoleView';
import { Dashboard } from '../views/Dashboard';
import { McpView, mcpLabel } from '../views/Mcp';
import { Planned } from '../views/Planned';
import { ScriptsView } from '../views/ScriptsView';
import { SearchView } from '../views/SearchView';
import { CommandPalette } from './CommandPalette';
import { labelOf, NAV, SHORTCUTS } from './nav';

const ProjectsView = lazy(() => import('../views/Projects').then(m => ({ default: m.ProjectsView })));
const MemoryView = lazy(() => import('../views/MemoryView').then(m => ({ default: m.MemoryView })));
const SettingsView = lazy(() => import('../views/SettingsView').then(m => ({ default: m.SettingsView })));

function Sheet({ id }: { id: Exclude<ViewId, 'blackhole'> }) {
  switch (id) {
    case 'dashboard': return <Dashboard />;
    case 'projects': return <ProjectsView />;
    case 'memory': return <MemoryView />;
    case 'search': return <SearchView />;
    case 'mcp': return <McpView />;
    case 'settings': return <SettingsView />;
    case 'vault': return <ScriptsView />;
    case 'notes': return <Planned title="Notes" phase="la fase 3" needs={['read_project_file / save_project_file', 'editor Monaco con Markdown']} />;
    case 'snippets': return <Planned title="Snippets" phase="la fase 4" needs={['memorias de tipo snippet con versiones']} />;
    case 'sessions': return <Planned title="Sessions" phase="la fase 4" needs={['session_summary persistido por el MCP']} />;
    case 'tasks': return <Planned title="Tasks" phase="la fase 4" needs={['memorias de tipo todo con estado']} />;
  }
}

function ProjectSwitcher() {
  const projectId = useApp(s => s.projectId);
  const setProject = useApp(s => s.setProject);
  const q = useQuery(b => b.listProjects(), []);
  return (
    <select className="select" aria-label="Proyecto activo" value={projectId ?? ''} onChange={e => setProject(e.target.value || null)} disabled={!q.data?.length}>
      <option value="">Todos los proyectos</option>
      {q.data?.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  );
}

function BrandBlock() {
  const backend = useApp(s => s.backend);
  const fps = useApp(s => s.fps);
  const view = useApp(s => s.view);
  const mcp = useQuery(b => b.getMcpStatus(), []);
  const source = backend?.kind === 'tauri' ? 'núcleo Rust' : backend?.kind === 'fixtures' ? null : 'sin núcleo';
  return (
    <div className="brand-block">
      <h1 className="brand"><img className="brand-logo" src="/logo.png" alt="" width={22} height={22} />LuauBrain</h1>
      <p className="brand-sub">
        {source ? <span>{source}</span> : <span className="fixture">datos de prueba (fixtures)</span>}
        <span className="dot" aria-hidden="true">·</span>
        <span>MCP {mcp.data ? mcpLabel(mcp.data.state).label.toLowerCase() : mcp.status === 'error' ? 'no disponible' : '…'}</span>
        {view === 'blackhole' && fps !== null && <>
          <span className="dot" aria-hidden="true">·</span>
          <span className={`fps${fps < 30 ? ' slow' : ''}`} title="Fotogramas por segundo">{fps} fps</span>
        </>}
      </p>
    </div>
  );
}

const HEADER_NAV: ViewId[] = ['dashboard', 'projects', 'vault', 'memory', 'search', 'mcp', 'settings'];

export function Shell() {
  const view = useApp(s => s.view);
  const go = useApp(s => s.go);
  const setPalette = useApp(s => s.setPalette);
  const inspectorOpen = useApp(s => s.inspectorOpen);
  const toggleInspector = useApp(s => s.toggleInspector);
  const settings = useSettings();

  useEffect(() => {
    document.documentElement.dataset.motion = prefersReducedMotion(settings.motion) ? 'reduce' : 'full';
    document.documentElement.style.zoom = String(settings.uiScale);
  }, [settings.motion, settings.uiScale]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !useApp.getState().paletteOpen && useApp.getState().view !== 'blackhole'
        && !(e.target as HTMLElement).closest?.('.overlay')) { go('blackhole'); return; }
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'k') { setPalette(!useApp.getState().paletteOpen); e.preventDefault(); }
      else if (k === 'i') { toggleInspector(); e.preventDefault(); }
      else if (/^[1-9]$/.test(k)) { const id = SHORTCUTS[Number(k) - 1]; if (id) { go(id); e.preventDefault(); } }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, setPalette, toggleInspector]);

  // Drag .lua/.luau/.md/.txt files anywhere onto the window: Scripts opens and uploads them.
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files');
    const enter = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; setDragging(true); };
    const over = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const leave = (e: DragEvent) => { if (hasFiles(e) && --depth <= 0) { depth = 0; setDragging(false); } };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); depth = 0; setDragging(false);
      const files = [...(e.dataTransfer?.files ?? [])].filter(f => dropTypes.test(f.name));
      if (files.length) { go('vault'); pushDrop(files); }
    };
    window.addEventListener('dragenter', enter); window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave); window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter); window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop);
    };
  }, [go]);

  const sheetOpen = view !== 'blackhole';
  // The sheet stays mounted for its short exit animation after going back to the universe.
  const [sheet, setSheet] = useState<Exclude<ViewId, 'blackhole'> | null>(view === 'blackhole' ? null : view);
  if (view !== 'blackhole' && sheet !== view) setSheet(view);
  useEffect(() => {
    if (view !== 'blackhole') return;
    const timer = setTimeout(() => setSheet(null), document.documentElement.dataset.motion === 'reduce' ? 0 : 190);
    return () => clearTimeout(timer);
  }, [view]);

  // A light that slides to the active section.
  const nav = useRef<HTMLElement>(null);
  const glide = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const active = nav.current?.querySelector<HTMLElement>('[aria-pressed="true"]'), light = glide.current;
      if (!light) return;
      light.style.opacity = active ? '1' : '0';
      if (active) { light.style.width = `${active.offsetWidth}px`; light.style.transform = `translate(${active.offsetLeft}px, ${active.offsetTop}px)`; }
    };
    place();
    // The pills move when fonts, the project selector or the window size change.
    if (typeof ResizeObserver === 'undefined' || !nav.current) return;
    const watch = new ResizeObserver(place);
    watch.observe(nav.current);
    for (const pill of nav.current.querySelectorAll('.pill')) watch.observe(pill);
    return () => watch.disconnect();
  }, [view, settings.uiScale]);
  return (
    <main className="app">
      {dragging && <div className="drop-hint" aria-live="polite"><span>Suelta tus scripts .lua / .luau / .md para subirlos al proyecto</span></div>}
      <BlackHoleView overlayOpen={sheetOpen} />
      <header className="header">
        <BrandBlock />
        <nav className="nav" aria-label="Secciones" ref={nav}>
          <span className="nav-glide" ref={glide} aria-hidden="true" />
          {HEADER_NAV.map(id => {
            const n = NAV.find(x => x.id === id)!;
            return (
              <button key={id} className="pill" aria-pressed={view === id} title={labelOf(id)} onClick={() => go(view === id ? 'blackhole' : id)}>
                <n.icon aria-hidden="true" /><span>{n.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="spacer" />
        <ProjectSwitcher />
        <button className="pill" onClick={() => setPalette(true)} aria-label="Abrir paleta de comandos" title="Ctrl+K"><Command /></button>
        <button className="pill" aria-expanded={!sheetOpen && inspectorOpen} onClick={() => { if (sheetOpen) go('blackhole'); useApp.getState().setInspector(sheetOpen || !inspectorOpen); }}>Nodos</button>
      </header>
      {sheet && (
        <section className={`sheet${sheetOpen ? '' : ' closing'}`} role="dialog" aria-label={labelOf(sheet)} inert={!sheetOpen}>
          <div className="sheet-top">
            <h2 key={sheet}>{labelOf(sheet)}</h2>
            <div className="spacer" />
            <button className="close" aria-label={`Cerrar ${labelOf(sheet)}`} title="Esc" onClick={() => go('blackhole')}><X /></button>
          </div>
          <div className="sheet-body">
            <Suspense fallback={<div className="state"><div className="spinner" /></div>}>
              <Sheet id={sheet} />
            </Suspense>
          </div>
        </section>
      )}
      <CommandPalette />
    </main>
  );
}
