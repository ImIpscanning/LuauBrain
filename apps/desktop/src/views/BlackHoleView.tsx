import {
  Box, Crosshair, ExternalLink, Layers, Maximize2, Minimize2, Minus, PanelRightClose, PanelRightOpen, Plus, RotateCcw, Search, Sparkles,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { supportsWebGL2 } from '../engine/blackhole/blackhole.js';
import { adaptGraph, neighboursOf, type GroupBy } from '../graph/adapter';
import { BlackHoleCanvas, type BlackHoleHandle } from '../graph/BlackHoleCanvas';
import { Graph2D } from '../graph/Graph2D';
import { FAMILIES, FAMILY_COLORS, FAMILY_LABELS, familyOf, type NodeFamily } from '../graph/palette';
import { Badge, EmptyState, ErrorState, Segmented } from '../components/ui';
import { useQuery } from '../lib/useQuery';
import { useApp } from '../state/app';
import { prefersReducedMotion, useSettings } from '../state/settings';

const webgl2 = typeof document !== 'undefined' && supportsWebGL2(document);

export function BlackHoleView() {
  const projectId = useApp(s => s.projectId);
  const focusId = useApp(s => s.focusId);
  const go = useApp(s => s.go);
  const inspectorOpen = useApp(s => s.inspectorOpen);
  const toggleInspector = useApp(s => s.toggleInspector);
  const settings = useSettings();
  const [groupBy, setGroupBy] = useState<GroupBy>('project');
  const [families, setFamilies] = useState<Set<NodeFamily>>(() => new Set(FAMILIES));
  const [selectedId, setSelectedId] = useState<string | null>(focusId);
  const [prevFocus, setPrevFocus] = useState(focusId);
  // Focus requested from elsewhere (search, memory, palette) while this view is mounted.
  if (focusId !== prevFocus) { setPrevFocus(focusId); setSelectedId(focusId); }
  const [fps, setFps] = useState<number | null>(null);
  const [engineError, setEngineError] = useState<unknown>(null);
  const [query, setQuery] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const engine = useRef<BlackHoleHandle>(null);
  const stage = useRef<HTMLDivElement>(null);

  const graphQ = useQuery(b => b.getGraph({ projectId, limit: Math.max(settings.maxNodes * 2, 400) }), [projectId, settings.maxNodes]);
  const projectsQ = useQuery(b => b.listProjects(), []);

  const adapted = useMemo(() => graphQ.data && adaptGraph(graphQ.data, {
    groupBy, families, maxNodes: settings.maxNodes, projects: projectsQ.data,
  }), [graphQ.data, groupBy, families, settings.maxNodes, projectsQ.data]);

  const familyCounts = useMemo(() => {
    const counts = Object.fromEntries(FAMILIES.map(f => [f, 0])) as Record<NodeFamily, number>;
    graphQ.data?.nodes.forEach(n => { counts[familyOf(n.kind)]++; });
    return counts;
  }, [graphQ.data]);

  const use3D = webgl2 && !engineError && settings.graphMode !== '2d';
  const motion = !prefersReducedMotion(settings.motion);

  // The selection is kept by id so it survives data updates and filter changes.
  const selected: number | null = selectedId === null ? null : adapted?.indexById.get(selectedId) ?? null;
  useEffect(() => { engine.current?.select(selected); }, [selected]);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === stage.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !adapted) return [];
    return adapted.source.map((n, i) => ({ n, i })).filter(({ n }) => n.label.toLowerCase().includes(q)).slice(0, 30);
  }, [query, adapted]);
  const [cursor, setCursor] = useState(0);

  const pick = (i: number | null) => setSelectedId(i === null ? null : adapted?.source[i]?.id ?? null);

  const toggleFamily = (f: NodeFamily) => setFamilies(prev => {
    const next = new Set(prev);
    if (next.has(f)) next.delete(f); else next.add(f);
    return next.size ? next : new Set(FAMILIES);
  });

  const node = adapted && selected !== null ? adapted.source[selected] : null;
  const links = adapted && selected !== null ? neighboursOf(adapted, selected) : [];
  const projectName = (id: string) => projectsQ.data?.find(p => p.id === id)?.name ?? id;

  let body;
  if (graphQ.status === 'error' && !graphQ.data) body = <div className="page"><ErrorState error={graphQ.error} onRetry={graphQ.reload} what="el grafo" /></div>;
  else if (!adapted) body = <div className="state"><div className="spinner" /><p>Cargando universo…</p></div>;
  else if (!adapted.source.length) {
    body = (
      <EmptyState icon={<Sparkles />} title={graphQ.data?.nodes.length ? 'Ningún nodo coincide con los filtros' : 'El universo está vacío'}
        actions={graphQ.data?.nodes.length
          ? <button className="btn btn-sm" onClick={() => setFamilies(new Set(FAMILIES))}>Mostrar todo</button>
          : <button className="btn btn-sm btn-primary" onClick={() => go('projects')}>Añadir proyecto</button>}>
        {graphQ.data?.nodes.length ? 'Activa más tipos en la leyenda.' : 'Importa e indexa un proyecto Luau, o guarda memorias desde Claude Code, para ver sus estrellas aquí.'}
      </EmptyState>
    );
  } else if (use3D) {
    body = (
      <BlackHoleCanvas
        ref={engine}
        graph={adapted.map}
        quality={settings.quality}
        maxFps={settings.maxFps}
        motion={motion}
        label={`Mapa 3D de conocimiento: ${adapted.source.length} nodos. Arrastra para rotar, rueda para hacer zoom.`}
        onSelect={pick}
        onFps={settings.showFps ? setFps : undefined}
        onError={setEngineError}
      />
    );
  } else {
    body = <Graph2D graph={adapted.map} selected={selected} onSelect={pick} />;
  }

  return (
    <div className="bh-view">
      <div className="bh-stage" ref={stage}>
        {body}
        {adapted && adapted.source.length > 0 && (
          <>
            <div className="bh-toolbar">
              <div className="glass bh-search">
                <Search />
                <input
                  aria-label="Buscar nodo"
                  placeholder="Buscar estrella…"
                  value={query}
                  onChange={e => { setQuery(e.target.value); setCursor(0); }}
                  onKeyDown={e => {
                    if (e.key === 'ArrowDown') { setCursor(c => Math.min(matches.length - 1, c + 1)); e.preventDefault(); }
                    else if (e.key === 'ArrowUp') { setCursor(c => Math.max(0, c - 1)); e.preventDefault(); }
                    else if (e.key === 'Enter' && matches[cursor]) { pick(matches[cursor].i); setQuery(''); }
                    else if (e.key === 'Escape') setQuery('');
                  }}
                />
                {matches.length > 0 && (
                  <div className="glass bh-results" role="listbox">
                    {matches.map(({ n, i }, k) => (
                      <button key={n.id} role="option" aria-selected={k === cursor} data-active={k === cursor} onClick={() => { pick(i); setQuery(''); }}>
                        <span className="kind-dot" style={{ color: FAMILY_COLORS[familyOf(n.kind)] }} />
                        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.label}</span>
                        <span className="muted" style={{ fontSize: 11 }}>{n.kind}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="glass" style={{ padding: 3 }}>
                <Segmented label="Agrupar por" value={groupBy} onChange={setGroupBy}
                  options={[{ value: 'project', label: 'Proyecto' }, { value: 'family', label: 'Tipo' }]} />
              </div>
              <div style={{ flex: 1 }} />
              <div className="glass">
                {use3D && <>
                  <button className="btn btn-ghost btn-sm icon-btn" title="Acercar" aria-label="Acercar" onClick={() => engine.current?.zoomBy(1.25)}><Plus /></button>
                  <button className="btn btn-ghost btn-sm icon-btn" title="Alejar" aria-label="Alejar" onClick={() => engine.current?.zoomBy(0.8)}><Minus /></button>
                  <button className="btn btn-ghost btn-sm icon-btn" title="Restablecer cámara" aria-label="Restablecer cámara" onClick={() => { engine.current?.reset(); setSelectedId(null); }}><RotateCcw /></button>
                </>}
                <button className="btn btn-ghost btn-sm icon-btn" title={use3D ? 'Vista 2D' : 'Vista 3D'} aria-label="Alternar vista 2D/3D"
                  disabled={!webgl2} onClick={() => settings.set('graphMode', settings.graphMode === '2d' ? 'auto' : '2d')}>
                  {use3D ? <Layers /> : <Box />}
                </button>
                <button className="btn btn-ghost btn-sm icon-btn" title="Pantalla completa" aria-label="Pantalla completa"
                  onClick={() => (fullscreen ? document.exitFullscreen() : stage.current?.requestFullscreen())}>
                  {fullscreen ? <Minimize2 /> : <Maximize2 />}
                </button>
                <button className="btn btn-ghost btn-sm icon-btn" title="Inspector" aria-label="Mostrar inspector" aria-pressed={inspectorOpen} onClick={toggleInspector}>
                  {inspectorOpen ? <PanelRightClose /> : <PanelRightOpen />}
                </button>
              </div>
            </div>
            <div className="glass bh-legend" role="group" aria-label="Filtrar por tipo">
              {FAMILIES.map(f => (
                <button key={f} aria-pressed={families.has(f)} onClick={() => toggleFamily(f)}>
                  <span className="kind-dot" style={{ color: FAMILY_COLORS[f] }} />
                  {FAMILY_LABELS[f]}
                  <span className="count">{familyCounts[f]}</span>
                </button>
              ))}
            </div>
            {(adapted.hidden > 0 || graphQ.data?.truncated || !webgl2 || engineError != null) && (
              <div className="glass bh-notice">
                {!webgl2 ? 'WebGL2 no disponible: vista 2D.' : engineError != null ? 'El motor 3D falló: vista 2D.' : `Mostrando ${adapted.source.length} nodos más conectados (${adapted.hidden} ocultos). Ajusta el límite en Ajustes.`}
              </div>
            )}
            {settings.showFps && use3D && fps !== null && <div className="glass bh-fps">{fps} FPS</div>}
          </>
        )}
      </div>
      {inspectorOpen && adapted && adapted.source.length > 0 && (
        <aside className="inspector" aria-label="Inspector">
          {node ? (
            <>
              <div className="inspector-head">
                <span className="kind-dot" style={{ color: FAMILY_COLORS[familyOf(node.kind)], marginTop: 5 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h3 className="selectable">{node.label}</h3>
                  <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                    <Badge>{node.kind}</Badge>
                    <Badge tone="violet">{projectName(node.project_id)}</Badge>
                  </div>
                </div>
              </div>
              <div className="inspector-body">
                <dl className="kv">
                  <dt>ID</dt><dd className="mono">{node.id}</dd>
                  <dt>Peso</dt><dd>{node.weight}</dd>
                  <dt>Conexiones</dt><dd>{links.length}</dd>
                </dl>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button className="btn btn-sm" onClick={() => engine.current?.select(selected)}><Crosshair />Centrar</button>
                  {familyOf(node.kind) === 'memory' || node.kind === 'solution' || node.kind === 'error' ? (
                    <button className="btn btn-sm" onClick={() => go('memory', node.id)}><ExternalLink />Abrir memoria</button>
                  ) : null}
                </div>
                <div>
                  <p className="section-title">Relaciones ({links.length})</p>
                  <div className="list card" style={{ maxHeight: 360, overflowY: 'auto' }}>
                    {links.length === 0 && <div className="row muted">Sin conexiones en este subgrafo.</div>}
                    {links.map(({ node: other, edge }) => (
                      <div key={other.id + edge.kind} className="row interactive" onClick={() => pick(adapted.indexById.get(other.id) ?? null)}>
                        <span className="kind-dot" style={{ color: FAMILY_COLORS[familyOf(other.kind)] }} />
                        <div className="grow">
                          <span className="title">{other.label}</span>
                          <span className="sub">{edge.kind} · {edge.provenance}{edge.confidence < 1 ? ` · ${Math.round(edge.confidence * 100)}%` : ''}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <EmptyState icon={<Crosshair />} title="Selecciona una estrella">
              Haz clic en un nodo para ver sus relaciones. Arrastra para rotar y usa la rueda para el zoom.
            </EmptyState>
          )}
        </aside>
      )}
    </div>
  );
}
