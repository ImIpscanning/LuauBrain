// Layout of the prototype: full-screen universe underneath, header with brand block and pill buttons,
// modules open as the centred glass sheet (#home-panel), nodes as the right aside.
import { Command, X } from 'lucide-react';
import { lazy, Suspense, useEffect } from 'react';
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

  const sheetOpen = view !== 'blackhole';
  return (
    <main className="app">
      <BlackHoleView overlayOpen={sheetOpen} />
      <header className="header">
        <BrandBlock />
        <nav className="nav" aria-label="Secciones">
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
      {sheetOpen && (
        <section className="sheet" role="dialog" aria-label={labelOf(view)}>
          <div className="sheet-top">
            <h2>{labelOf(view)}</h2>
            <div className="spacer" />
            <button className="close" aria-label={`Cerrar ${labelOf(view)}`} title="Esc" onClick={() => go('blackhole')}><X /></button>
          </div>
          <div className="sheet-body">
            <Suspense fallback={<div className="state"><div className="spinner" /></div>}>
              <Sheet id={view} />
            </Suspense>
          </div>
        </section>
      )}
      <CommandPalette />
    </main>
  );
}
