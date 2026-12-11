import { Activity, Brain, Database, FileCode2, FolderGit2, FunctionSquare, HardDrive, Lightbulb, Orbit, Plug } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { isNotImplemented } from '../api/backend';
import type { Project } from '../api/contracts';
import { Badge, EmptyState, ErrorState, Skeleton } from '../components/ui';
import { adaptGraph } from '../graph/adapter';
import { BlackHoleCanvas } from '../graph/BlackHoleCanvas';
import { supportsWebGL2 } from '../engine/blackhole/blackhole.js';
import { formatBytes, relativeTime, useQuery } from '../lib/useQuery';
import { useApp } from '../state/app';
import { prefersReducedMotion, useSettings } from '../state/settings';
import { McpBadge } from './Mcp';

const webgl2 = typeof document !== 'undefined' && supportsWebGL2(document);

function Stat({ icon, label, value, foot }: { icon: ReactNode; label: string; value: number | string | null; foot?: string }) {
  return (
    <div className="stat">
      <div className="label">{icon}{label}</div>
      <div className={`value${value === null ? ' na' : ''}`}>{value === null ? '—' : value}</div>
      {foot && <div className="foot">{foot}</div>}
    </div>
  );
}

export function IndexBadge({ project }: { project: Project }) {
  const progress = useApp(s => s.indexProgress[project.id]);
  if (project.index_state === 'indexing' || (progress && progress.done < progress.total)) {
    return <Badge tone="info" dot>Indexando{progress ? ` ${progress.done}/${progress.total}` : ''}</Badge>;
  }
  if (project.index_state === 'ready') return <Badge tone="ok" dot>Indexado</Badge>;
  if (project.index_state === 'error') return <Badge tone="danger" dot>Error</Badge>;
  return <Badge dot>{project.index_state === 'pending' ? 'Pendiente' : project.index_state}</Badge>;
}

export function Dashboard() {
  const go = useApp(s => s.go);
  const settings = useSettings();
  const stats = useQuery(b => b.getStats(), []);
  const projects = useQuery(b => b.listProjects(), []);
  const memories = useQuery(b => b.listMemories({ limit: 8 }), []);
  const graph = useQuery(b => b.getGraph({ limit: 300 }), []);
  const mcp = useQuery(b => b.getMcpStatus(), []);

  const hero = useMemo(() => graph.data && graph.data.nodes.length
    ? adaptGraph(graph.data, { groupBy: 'project', maxNodes: 220, projects: projects.data }).map : null, [graph.data, projects.data]);

  const statsMissing = stats.status === 'error' && isNotImplemented(stats.error);
  const s = stats.data;
  // When get_stats is not available yet, only counts that are actually known are shown.
  const projectCount = s?.projects ?? projects.data?.length ?? null;
  const pendingFoot = statsMissing ? 'Pendiente: get_stats' : undefined;

  if (projects.status === 'error' && !projects.data && !isNotImplemented(projects.error)) {
    return <div className="page"><ErrorState error={projects.error} onRetry={projects.reload} what="el panel" /></div>;
  }

  return (
    <div className="page">
      <div className="page-narrow">
        <section className="hero" aria-label="Resumen del universo">
          {hero && webgl2 && (
            <BlackHoleCanvas graph={hero} quality={settings.quality === 'high' ? 'medium' : settings.quality} maxFps={30}
              motion={!prefersReducedMotion(settings.motion)} label="Vista previa del universo de conocimiento" />
          )}
          <div className="hero-overlay">
            <h2>Tu universo Luau</h2>
            <p>{hero ? `${graph.data?.nodes.length ?? 0} nodos y ${graph.data?.edges.length ?? 0} conexiones derivados de tus proyectos y memorias.`
              : 'Aún no hay nodos. Añade un proyecto o guarda memorias desde Claude Code.'}</p>
            <div className="actions">
              <button className="btn btn-primary" onClick={() => go('blackhole')}><Orbit />Abrir Black Hole</button>
              <button className="btn" onClick={() => go('projects')}><FolderGit2 />Proyectos</button>
            </div>
          </div>
        </section>

        <div className="stats">
          <Stat icon={<FolderGit2 />} label="Proyectos indexados" value={projectCount} />
          <Stat icon={<FileCode2 />} label="Archivos Luau" value={s?.luau_files ?? null} foot={pendingFoot} />
          <Stat icon={<Brain />} label="Memorias" value={s?.memories ?? null} foot={pendingFoot} />
          <Stat icon={<FunctionSquare />} label="Funciones detectadas" value={s?.symbols ?? null} foot={pendingFoot} />
          <Stat icon={<Lightbulb />} label="Soluciones guardadas" value={s?.solutions ?? null} foot={pendingFoot} />
          <Stat icon={<HardDrive />} label="Almacenamiento" value={s ? formatBytes(s.storage_bytes) : null} foot={pendingFoot} />
        </div>

        <div className="grid-2">
          <div className="card">
            <div className="card-head"><Activity size={15} /><h2>Actividad reciente</h2><div style={{ flex: 1 }} />
              <button className="btn btn-ghost btn-sm" onClick={() => go('memory')}>Ver memoria</button></div>
            {memories.status === 'loading' && !memories.data ? <Skeleton /> : memories.status === 'error' && !memories.data
              ? <ErrorState error={memories.error} onRetry={memories.reload} what="la actividad" />
              : memories.data?.items.length ? (
                <div className="list">
                  {memories.data.items.map(m => (
                    <div key={m.id} className="row interactive" onClick={() => go('memory', m.id)}>
                      <div className="grow"><span className="title">{m.title}</span><span className="sub">{m.kind} · rev {m.revision}</span></div>
                      <span className="muted" style={{ fontSize: 11.5 }}>{relativeTime(m.updated_at)}</span>
                    </div>
                  ))}
                </div>
              ) : <EmptyState icon={<Brain />} title="Sin memorias todavía">Las decisiones y soluciones que guarde Claude Code aparecerán aquí.</EmptyState>}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="card">
              <div className="card-head"><Plug size={15} /><h2>Claude Code (MCP)</h2><div style={{ flex: 1 }} />
                {mcp.data && <McpBadge state={mcp.data.state} />}</div>
              <div className="card-body">
                {mcp.status === 'error' && !mcp.data ? <ErrorState error={mcp.error} onRetry={mcp.reload} what="el estado MCP" /> : (
                  <>
                    <p className="muted" style={{ margin: '0 0 10px' }}>
                      {mcp.data?.evidence ?? 'Sin evidencia de conexión verificada.'}
                    </p>
                    <button className="btn btn-sm" onClick={() => go('mcp')}>Gestionar conexión</button>
                  </>
                )}
              </div>
            </div>
            <div className="card">
              <div className="card-head"><Database size={15} /><h2>Indexación</h2></div>
              {projects.status === 'loading' && !projects.data ? <Skeleton rows={3} /> : projects.data?.length ? (
                <div className="list">
                  {projects.data.map(p => (
                    <div key={p.id} className="row interactive" onClick={() => go('projects', p.id)}>
                      <div className="grow"><span className="title">{p.name}</span></div>
                      <IndexBadge project={p} />
                    </div>
                  ))}
                </div>
              ) : projects.status === 'error' ? <ErrorState error={projects.error} onRetry={projects.reload} what="los proyectos" />
                : <EmptyState icon={<FolderGit2 />} title="Sin proyectos" actions={<button className="btn btn-sm btn-primary" onClick={() => go('projects')}>Añadir proyecto</button>} />}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
