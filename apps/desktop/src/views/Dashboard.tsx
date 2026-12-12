// Home: the prototype's #home-panel (search, KPIs with one hue per meaning, bar-list cards, recent feeds),
// filled with LuauBrain data from the Rust core. Counts that the core does not report yet show "—".
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { isNotImplemented } from '../api/backend';
import type { Project } from '../api/contracts';
import { Badge, ErrorState } from '../components/ui';
import { FAMILIES, FAMILY_COLORS, FAMILY_LABELS, familyOf } from '../graph/palette';
import { formatBytes, relativeTime, useQuery } from '../lib/useQuery';
import { useApp } from '../state/app';
import { McpBadge } from './Mcp';
import { openHit, useDebounced } from './SearchView';

export function IndexBadge({ project }: { project: Project }) {
  const progress = useApp(s => s.indexProgress[project.id]);
  if (project.index_state === 'indexing' || (progress && progress.done < progress.total)) {
    return <Badge tone="info" dot>Indexando{progress ? ` ${progress.done}/${progress.total}` : ''}</Badge>;
  }
  if (project.index_state === 'ready') return <Badge tone="ok" dot>Indexado</Badge>;
  if (project.index_state === 'error') return <Badge tone="danger" dot>Error</Badge>;
  return <Badge dot>{project.index_state === 'pending' ? 'Pendiente' : project.index_state}</Badge>;
}

// Prototype countUpNumber: ease-out cubic over 900 ms, skipped with reduced motion.
function CountUp({ value }: { value: number }) {
  const el = useRef<HTMLElement>(null);
  useEffect(() => {
    const node = el.current;
    if (!node || document.documentElement.dataset.motion === 'reduce') return;
    const start = performance.now();
    let id = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 900);
      node.textContent = Math.round(value * (1 - (1 - t) ** 3)).toLocaleString();
      if (t < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [value]);
  return <b ref={el}>{value.toLocaleString()}</b>;
}

type Bar = { key: string; name: string; value: number; onClick(): void };
function BarList({ bars, color }: { bars: Bar[]; color: string }) {
  const max = Math.max(1, ...bars.map(b => b.value));
  if (!bars.length) return <p className="home-empty">Sin datos todavía.</p>;
  return (
    <div className="bar-list" style={{ '--bar': color } as CSSProperties}>
      {bars.map((b, j) => (
        <button key={b.key} onClick={b.onClick} title={b.name}>
          <span className="name">{b.name}</span><span className="value">{b.value}</span>
          <span className="track"><span className="fill" style={{ width: `${(100 * b.value) / max}%`, '--j': j } as CSSProperties} /></span>
        </button>
      ))}
    </div>
  );
}

export function Dashboard() {
  const go = useApp(s => s.go);
  const setProject = useApp(s => s.setProject);
  const projectId = useApp(s => s.projectId);
  const [text, setText] = useState('');
  const query = useDebounced(text.trim(), 200);
  const stats = useQuery(b => b.getStats(), []);
  const projects = useQuery(b => b.listProjects(), []);
  const memories = useQuery(b => b.listMemories({ projectId, limit: 6 }), [projectId]);
  const graph = useQuery(b => b.getGraph({ projectId, limit: 2000 }), [projectId]);
  const mcp = useQuery(b => b.getMcpStatus(), []);
  const hits = useQuery(b => (query ? b.search({ query, projectId, limit: 8 }) : Promise.resolve(null)), [query, projectId]);

  const g = graph.data;
  const byProject = useMemo<Bar[]>(() => {
    if (!g) return [];
    const count = new Map<string, number>();
    g.nodes.forEach(n => count.set(n.project_id, (count.get(n.project_id) ?? 0) + 1));
    return [...count].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([id, value]) => ({
      key: id, name: projects.data?.find(p => p.id === id)?.name ?? id, value,
      onClick: () => { setProject(id); go('blackhole'); },
    }));
  }, [g, projects.data, setProject, go]);
  const byType = useMemo<Bar[]>(() => {
    if (!g) return [];
    return FAMILIES.map(f => ({ key: f, name: FAMILY_LABELS[f], value: g.nodes.filter(n => familyOf(n.kind) === f).length, onClick: () => go('blackhole') }))
      .filter(b => b.value > 0).sort((a, b) => b.value - a.value);
  }, [g, go]);
  const connected = useMemo<Bar[]>(() => {
    if (!g) return [];
    const deg = new Map<string, number>();
    g.edges.forEach(e => { deg.set(e.source, (deg.get(e.source) ?? 0) + 1); deg.set(e.target, (deg.get(e.target) ?? 0) + 1); });
    return g.nodes.map(n => ({ n, d: deg.get(n.id) ?? 0 })).filter(x => x.d > 0).sort((a, b) => b.d - a.d).slice(0, 7)
      .map(({ n, d }) => ({ key: n.id, name: n.label, value: d, onClick: () => go('blackhole', n.id) }));
  }, [g, go]);

  const s = stats.data;
  const pending = stats.status === 'error' && isNotImplemented(stats.error) ? 'pendiente en el núcleo' : undefined;
  const kpis: { label: string; value: number | string | null; sub?: string; color: string; tag?: string }[] = [
    { label: 'Proyectos', value: s?.projects ?? projects.data?.length ?? null, sub: projects.data ? `${projects.data.filter(p => p.index_state === 'ready').length} indexados` : undefined, color: 'var(--c-pages)' },
    { label: 'Nodos en el universo', value: g?.nodes.length ?? null, sub: g ? `${g.edges.length} conexiones` : undefined, color: 'var(--c-ideas)' },
    { label: 'Memorias', value: s?.memories ?? null, sub: s ? `${s.solutions} soluciones` : pending, color: 'var(--c-updates)' },
    { label: 'Archivos Luau', value: s?.luau_files ?? null, sub: s ? `${s.symbols} funciones · ${formatBytes(s.storage_bytes)}` : pending, color: 'var(--c-links)' },
  ];

  if (projects.status === 'error' && !projects.data && !isNotImplemented(projects.error)) {
    return <div className="page"><ErrorState error={projects.error} onRetry={projects.reload} what="el inicio" /></div>;
  }

  return (
    <div className="page">
      <input className="search-field" type="search" style={{ height: 48, fontSize: 15 }} placeholder="Buscar en memorias, código y documentación…"
        aria-label="Buscar" value={text} onChange={e => setText(e.target.value)} />
      {query && (
        <div className="results" aria-live="polite" style={{ maxHeight: 'none' }}>
          {hits.status === 'error' ? <ErrorState error={hits.error} what="la búsqueda" />
            : hits.data?.items.length ? hits.data.items.map(h => (
              <button key={h.entity_id} className="result" onClick={() => openHit(go, h.kind, h.entity_id)}>
                <span className="kind-dot" style={{ color: FAMILY_COLORS[familyOf(h.kind)] }} />
                <span className="grow"><span style={{ display: 'block' }}>{h.title}</span><small>{h.kind} · {h.source_ref}</small></span>
              </button>
            )) : hits.data ? <p className="home-empty">Sin resultados para «{query}».</p> : null}
        </div>
      )}

      <div className="kpis" style={{ marginTop: 20 }}>
        {kpis.map((k, i) => (
          <div key={k.label} className="kpi" style={{ '--kpi': k.color, '--i': i } as CSSProperties}>
            {typeof k.value === 'number' ? <CountUp value={k.value} /> : <b className={k.value === null ? 'na' : undefined}>{k.value ?? '—'}</b>}
            <span>{k.label}</span>
            {k.sub && <small>{k.sub}</small>}
          </div>
        ))}
      </div>

      <div className="dash-grid">
        <section className="chart-card" style={{ '--dot': 'var(--c-updates)' } as CSSProperties}>
          <h3>Nodos por proyecto</h3><p className="sub">Clic para verlo en el universo</p>
          <BarList bars={byProject} color="var(--c-updates)" />
        </section>
        <section className="chart-card" style={{ '--dot': 'var(--c-ideas)' } as CSSProperties}>
          <h3>Nodos por tipo</h3><p className="sub">Scripts, código, memorias y más</p>
          <BarList bars={byType} color="var(--c-ideas)" />
        </section>
        <section className="chart-card" style={{ '--dot': 'var(--c-links)' } as CSSProperties}>
          <h3>Más conectados</h3><p className="sub">Conexiones · clic para enfocar</p>
          <BarList bars={connected} color="var(--c-links)" />
        </section>
      </div>

      <div className="home-columns">
        <section>
          <h3>Actividad reciente</h3>
          {memories.status === 'error' && !memories.data ? <ErrorState error={memories.error} what="la actividad" />
            : memories.data?.items.length ? memories.data.items.map(m => (
              <button key={m.id} className="result" onClick={() => go('memory', m.id)}>
                <span className="kind-dot" style={{ color: FAMILY_COLORS[familyOf(m.kind, m.state)] }} />
                <span className="grow"><span style={{ display: 'block' }}>{m.title}</span><small>{m.kind} · {relativeTime(m.updated_at)}</small></span>
              </button>
            )) : <p className="home-empty">Las memorias que guarde Claude Code aparecerán aquí.</p>}
        </section>
        <section>
          <h3>Proyectos e indexación</h3>
          {projects.data?.length ? projects.data.map(p => (
            <button key={p.id} className="result" onClick={() => go('projects')}>
              <span className="grow"><span style={{ display: 'block' }}>{p.name}</span><small>{p.root}</small></span>
              <IndexBadge project={p} />
            </button>
          )) : projects.status === 'error' ? <ErrorState error={projects.error} what="los proyectos" />
            : <p className="home-empty">Sin proyectos. <button className="link-btn" onClick={() => go('projects')}>Añadir proyecto</button></p>}
          <h3 style={{ marginTop: 18 }}>Claude Code (MCP)</h3>
          <button className="result" onClick={() => go('mcp')}>
            <span className="grow"><span style={{ display: 'block' }}>Conexión MCP</span><small>{mcp.data?.evidence ?? (mcp.status === 'error' ? 'Estado no disponible' : 'Sin evidencia de conexión verificada')}</small></span>
            {mcp.data && <McpBadge state={mcp.data.state} />}
          </button>
        </section>
      </div>
    </div>
  );
}
