import { Activity, Command, Cpu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Kbd } from '../components/ui';
import { useQuery } from '../lib/useQuery';
import { useApp, type ViewId } from '../state/app';
import { prefersReducedMotion, useSettings } from '../state/settings';
import { McpView, mcpLabel } from '../views/Mcp';
import { SearchView } from '../views/SearchView';
import { Dashboard } from '../views/Dashboard';
import { Planned } from '../views/Planned';
import { CommandPalette } from './CommandPalette';
import { labelOf, NAV, SECTION_LABELS, SHORTCUTS, shortcutOf } from './nav';

// Heavier views load on demand.
const BlackHoleView = lazy(() => import('../views/BlackHoleView').then(m => ({ default: m.BlackHoleView })));
const ProjectsView = lazy(() => import('../views/Projects').then(m => ({ default: m.ProjectsView })));
const MemoryView = lazy(() => import('../views/MemoryView').then(m => ({ default: m.MemoryView })));
const SettingsView = lazy(() => import('../views/SettingsView').then(m => ({ default: m.SettingsView })));

function View({ id }: { id: ViewId }) {
  switch (id) {
    case 'dashboard': return <Dashboard />;
    case 'blackhole': return <BlackHoleView />;
    case 'projects': return <ProjectsView />;
    case 'memory': return <MemoryView />;
    case 'search': return <SearchView />;
    case 'mcp': return <McpView />;
    case 'settings': return <SettingsView />;
    case 'vault': return <Planned title="Code Vault" phase="la fase 4" needs={['índice de símbolos (code_search)', 'colecciones y versiones de snippets en el núcleo']} />;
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
    <select className="select" style={{ height: 30, maxWidth: 220 }} aria-label="Proyecto activo" value={projectId ?? ''}
      onChange={e => setProject(e.target.value || null)} disabled={!q.data?.length}>
      <option value="">Todos los proyectos</option>
      {q.data?.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  );
}

function StatusBar() {
  const backend = useApp(s => s.backend);
  const go = useApp(s => s.go);
  const progress = useApp(s => s.indexProgress);
  const mcp = useQuery(b => b.getMcpStatus(), []);
  const running = Object.values(progress).filter(p => p.done < p.total);
  const core = backend?.kind === 'tauri' ? 'Núcleo Rust' : backend?.kind === 'fixtures' ? 'Fixtures de desarrollo' : 'Sin núcleo';
  return (
    <footer className="statusbar">
      <span className="item" title="Origen de los datos"><Cpu size={12} />{core}</span>
      <button className="item" onClick={() => go('mcp')} title="Estado MCP verificado por el núcleo">
        <span className="kind-dot" style={{ width: 6, height: 6, color: mcp.data?.state === 'active' ? 'var(--ok)' : mcp.data?.state === 'registered' ? 'var(--blue)' : 'var(--unknown)', boxShadow: 'none' }} />
        MCP: {mcp.data ? mcpLabel(mcp.data.state).label : mcp.status === 'error' ? 'no disponible' : '…'}
      </button>
      {running.map(p => <span key={p.project_id} className="item"><Activity size={12} />Indexando {p.done}/{p.total}</span>)}
      <span className="spacer" />
      <span className="item"><Kbd>Ctrl</Kbd><Kbd>K</Kbd> comandos</span>
    </footer>
  );
}

export function Shell() {
  const view = useApp(s => s.view);
  const go = useApp(s => s.go);
  const setPalette = useApp(s => s.setPalette);
  const toggleInspector = useApp(s => s.toggleInspector);
  const backend = useApp(s => s.backend);
  const settings = useSettings();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('luaubrain.sidebar') === 'collapsed');

  useEffect(() => { localStorage.setItem('luaubrain.sidebar', collapsed ? 'collapsed' : 'open'); }, [collapsed]);
  useEffect(() => {
    document.documentElement.dataset.motion = prefersReducedMotion(settings.motion) ? 'reduce' : 'full';
    document.documentElement.style.zoom = String(settings.uiScale);
  }, [settings.motion, settings.uiScale]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'k') { setPalette(!useApp.getState().paletteOpen); e.preventDefault(); }
      else if (k === 'b') { setCollapsed(c => !c); e.preventDefault(); }
      else if (k === 'i') { toggleInspector(); e.preventDefault(); }
      else if (/^[1-9]$/.test(k)) { const id = SHORTCUTS[Number(k) - 1]; if (id) { go(id); e.preventDefault(); } }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, setPalette, toggleInspector]);

  return (
    <div className="shell" data-collapsed={collapsed}>
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark" aria-hidden="true" /><div className="brand-name">Luau<span>Brain</span></div></div>
        <nav className="nav" aria-label="Secciones">
          {NAV.map((n, i) => {
            const header = n.section !== NAV[i - 1]?.section && <div key={`s-${n.section}`} className="nav-section">{SECTION_LABELS[n.section]}</div>;
            return [header, (
              <button key={n.id} className="nav-item" aria-current={view === n.id ? 'page' : undefined} onClick={() => go(n.id)}
                title={collapsed ? n.label : undefined}>
                <n.icon aria-hidden="true" /><span>{n.label}</span>
                {n.phase ? <span className="phase">{n.phase}</span> : shortcutOf(n.id) ? <span className="kbd" aria-hidden="true">{shortcutOf(n.id)}</span> : null}
              </button>
            )];
          })}
        </nav>
        <div className="sidebar-foot">
          <button className="btn btn-ghost btn-sm icon-btn" aria-label={collapsed ? 'Expandir barra lateral' : 'Contraer barra lateral'} title="Ctrl+B" onClick={() => setCollapsed(c => !c)}>
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <h1>{labelOf(view)}</h1>
          {backend?.kind === 'fixtures' && <span className="fixture-banner" role="status">DATOS DE PRUEBA · fixtures de desarrollo, no son datos reales</span>}
          <div className="spacer" />
          <ProjectSwitcher />
          <button className="palette-trigger" onClick={() => setPalette(true)} aria-label="Abrir paleta de comandos">
            <Command size={14} /><span>Buscar o ejecutar…</span><span className="kbd">Ctrl K</span>
          </button>
        </header>
        <div className="content">
          <Suspense fallback={<div className="state"><div className="spinner" /></div>}>
            <View id={view} />
          </Suspense>
        </div>
      </main>
      <StatusBar />
      <CommandPalette />
    </div>
  );
}
