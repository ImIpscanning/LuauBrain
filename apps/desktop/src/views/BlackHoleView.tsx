// The always-on universe: full-screen map, bottom control pill and the "Nodos" side panel,
// laid out exactly like the prototype (stage + .toolbar + aside#panel).
import {
  ArrowLeft, Box, Copy, Crosshair, ExternalLink, History, Layers, Maximize2, Minimize2, Minus, Pause, Play, Plus, RotateCcw, Sparkles, X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { supportsWebGL2 } from '../engine/blackhole/blackhole.js';
import { preloadSky } from '../engine/blackhole/sky.js';
import { adaptGraph, neighboursOf, type GroupBy } from '../graph/adapter';
import { BlackHoleCanvas, type BlackHoleHandle } from '../graph/BlackHoleCanvas';
import { Graph2D } from '../graph/Graph2D';
import { HoverPreview, type HoverTarget } from '../graph/HoverPreview';
import { FAMILIES, FAMILY_COLORS, FAMILY_LABELS, familyOf, type NodeFamily } from '../graph/palette';
import { BootMark } from '../components/BootMark';
import { ErrorState, Segmented } from '../components/ui';
import { useQuery } from '../lib/useQuery';
import { useApp } from '../state/app';
import { prefersReducedMotion, useSettings } from '../state/settings';

// Start the nebula right away: it is computed in a worker while the interface loads.
void preloadSky();
const webgl2 = typeof document !== 'undefined' && supportsWebGL2(document);

export function BlackHoleView({ overlayOpen }: { overlayOpen: boolean }) {
  const projectId = useApp(s => s.projectId);
  const focusId = useApp(s => s.focusId);
  const go = useApp(s => s.go);
  const panelOpen = useApp(s => s.inspectorOpen);
  const setPanel = useApp(s => s.setInspector);
  const setFps = useApp(s => s.setFps);
  const settings = useSettings();
  // All projects: one arm per project. One project: group it by kind. A manual choice wins.
  const [chosenGroup, setGroupBy] = useState<GroupBy | null>(null);
  const groupBy: GroupBy = chosenGroup ?? (projectId ? 'family' : 'project');
  const [families, setFamilies] = useState<Set<NodeFamily>>(() => new Set(FAMILIES));
  const [selectedId, setSelectedId] = useState<string | null>(focusId);
  const [prevFocus, setPrevFocus] = useState(focusId);
  if (focusId !== prevFocus) { setPrevFocus(focusId); setSelectedId(focusId); }
  const [engineError, setEngineError] = useState<unknown>(null);
  const [paused, setPaused] = useState(false);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  /** Group the camera is inside of (a project, or a kind when one project is active). */
  const [region, setRegion] = useState<string | null>(null);
  const [hover, setHover] = useState<HoverTarget | null>(null);
  const engine = useRef<BlackHoleHandle>(null);
  const search = useRef<HTMLInputElement>(null);

  const graphQ = useQuery(b => b.getGraph({ projectId,focusId,limit:100 }), [projectId,focusId]);
  const projectsQ = useQuery(b => b.listProjects(), []);
  // Timeline: every distinct day with a dated node; `until` = null shows everything.
  const days = useMemo(() => [...new Set((graphQ.data?.nodes ?? []).flatMap(n => n.created_at ? [n.created_at.slice(0, 10)] : []))].sort(), [graphQ.data]);
  const [until, setUntil] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setUntil(u => {
      const next = (u ?? -1) + 1;
      if (next >= days.length - 1) { setPlaying(false); return null; }
      return next;
    }), Math.max(250, 6000 / Math.max(1, days.length)));
    return () => clearInterval(timer);
  }, [playing, days.length]);
  const shown = useMemo(() => {
    if (!graphQ.data || until === null || !days[until]) return graphQ.data;
    const limit = days[until]!;
    return { ...graphQ.data, nodes: graphQ.data.nodes.filter(n => !n.created_at || n.created_at.slice(0, 10) <= limit) };
  }, [graphQ.data, until, days]);
  const adapted = useMemo(() => shown && adaptGraph(shown, {
    groupBy, families, maxNodes: settings.maxNodes, projects: projectsQ.data,
  }), [shown, groupBy, families, settings.maxNodes, projectsQ.data]);
  const [copied, setCopied] = useState(false);
  const counts = useMemo(() => {
    const c = Object.fromEntries(FAMILIES.map(f => [f, 0])) as Record<NodeFamily, number>;
    graphQ.data?.nodes.forEach(n => { c[familyOf(n.kind)]++; });
    return c;
  }, [graphQ.data]);

  const selected: number | null = selectedId === null ? null : adapted?.indexById.get(selectedId) ?? null;
  const use3D = webgl2 && !engineError && settings.graphMode !== '2d';
  // The map keeps moving under sheets; the engine caps that state at 30 fps to keep the blur cheap.
  const motion = !prefersReducedMotion(settings.motion) && !paused;

  // Opening a section or switching project always goes back to the black hole. Declared before the selection effect,
  // so a node requested in the same render still wins.
  useEffect(() => { if (overlayOpen) engine.current?.reset(); }, [overlayOpen]);
  useEffect(() => { engine.current?.reset(); }, [projectId]);
  useEffect(() => { engine.current?.select(selected); }, [selected]);
  useEffect(() => { engine.current?.setOverlayOpen(overlayOpen); }, [overlayOpen, adapted]);
  useEffect(() => {
    const onChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    // "/" anywhere opens the node search, like the prototype.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || (e.target as HTMLElement).matches?.('input, textarea, select')) return;
      e.preventDefault();
      setPanel(true);
      requestAnimationFrame(() => search.current?.focus());
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('fullscreenchange', onChange); document.removeEventListener('keydown', onKey); };
  }, [setPanel]);

  /** Every way out ends here: camera back on the black hole with the whole universe loaded. */
  const leave = () => {
    engine.current?.reset();
    setHover(null); setSelectedId(null); setRegion(null);
    // A node opened from Home or search loads only its neighbourhood; dropping the focus reloads everything.
    const app = useApp.getState();
    if (app.view === 'blackhole' && app.focusId) go('blackhole');
  };
  useEffect(() => {
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !overlayOpen && !useApp.getState().paletteOpen && !e.defaultPrevented
        && !(e.target as HTMLElement).matches?.('input, textarea, select')) leave();
    };
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  });

  const pick = (i: number | null) => {
    if (i === null && region !== null) { leave(); return; } // clicking empty space leaves the group
    setHover(null); // the preview would stay on top of the panel this opens
    setSelectedId(i === null ? null : adapted?.source[i]?.id ?? null);
    if (i !== null) setPanel(true);
  };
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !adapted) return [];
    return adapted.source.map((n, i) => ({ n, i })).filter(({ n }) => n.label.toLowerCase().includes(q)).slice(0, 30);
  }, [query, adapted]);
  const toggleFamily = (f: NodeFamily) => setFamilies(prev => {
    const next = new Set(prev);
    if (next.has(f)) next.delete(f); else next.add(f);
    return next.size ? next : new Set(FAMILIES);
  });

  const node = adapted && selected !== null ? adapted.source[selected] : null;
  const links = adapted && selected !== null ? neighboursOf(adapted, selected) : [];
  const projectName = (id: string) => projectsQ.data?.find(p => p.id === id)?.name ?? id;
  // Contents of the open group, scripts first.
  const inside = region === null || !adapted || !use3D ? [] : adapted.source
    .map((n, i) => ({ n, i })).filter(({ i }) => adapted.map.nodes[i]!.region === region)
    .sort((a, b) => FAMILIES.indexOf(familyOf(a.n.kind)) - FAMILIES.indexOf(familyOf(b.n.kind)) || a.n.label.localeCompare(b.n.label));
  const reading = !!node || inside.length > 0;
  const hasNodes = !!adapted && adapted.source.length > 0;

  let map;
  if (graphQ.status === 'error' && !graphQ.data) map = overlayOpen ? null : <div className="stage-empty"><ErrorState error={graphQ.error} onRetry={graphQ.reload} what="el grafo" /></div>;
  else if (!adapted) map = <BootMark />;
  else if (!hasNodes) {
    map = overlayOpen ? null : (
      <div className="stage-empty">
        <div className="state">
          <div className="state-icon"><Sparkles /></div>
          <h3>{graphQ.data?.nodes.length ? 'Ningún nodo coincide con los filtros' : 'El universo está vacío'}</h3>
          <p>{graphQ.data?.nodes.length ? 'Activa más tipos en el panel Nodos.' : 'Añade e indexa un proyecto Luau, o guarda memorias desde Claude Code.'}</p>
          <div className="actions">
            {graphQ.data?.nodes.length
              ? <button className="pill" onClick={() => setFamilies(new Set(FAMILIES))}>Mostrar todo</button>
              : <button className="pill" onClick={() => go('projects')}>Añadir proyecto</button>}
          </div>
        </div>
      </div>
    );
  } else if (use3D) {
    map = (
      <BlackHoleCanvas
        ref={engine}
        graph={adapted.map}
        quality={settings.quality}
        maxFps={settings.maxFps}
        motion={motion}
        reducedMotion={prefersReducedMotion(settings.motion)}
        label="Mapa 3D de conocimiento. Arrastra para rotar, rueda para hacer zoom."
        onSelect={pick}
        onRegionChange={name => { setHover(null); setRegion(name); if (name !== null) setPanel(true); }}
        onHover={(i, at) => setHover(i === null || !adapted ? null : { node: adapted.source[i]!, ...at })}
        onFps={setFps}
        onError={setEngineError}
      />
    );
  } else {
    map = <Graph2D graph={adapted.map} selected={selected} onSelect={pick} />;
  }

  return (
    <>
      {hover && !overlayOpen && hover.node.id !== node?.id && <HoverPreview target={hover} />}
      <section className={`stage${reading && panelOpen && !overlayOpen ? ' reading' : ''}`} aria-label="Universo de conocimiento">{map}</section>

      {reading && !overlayOpen && (
        <div className="crumb">
          <button onClick={leave}><ArrowLeft />Universo</button>
          <button className="here" onClick={() => { setSelectedId(null); setPanel(true); }}>{region ?? node?.label}</button>
        </div>
      )}

      {hasNodes && !overlayOpen && (
        <div className="map-controls" role="toolbar" aria-label="Controles del mapa">
          <button aria-label="Alejar" title="Alejar" disabled={!use3D} onClick={() => engine.current?.zoomBy(0.8)}><Minus /></button>
          <button aria-label="Acercar" title="Acercar" disabled={!use3D} onClick={() => engine.current?.zoomBy(1.25)}><Plus /></button>
          <button aria-label="Restablecer vista" title="Restablecer vista" onClick={leave}><RotateCcw /></button>
          <button aria-label={paused ? 'Reanudar movimiento' : 'Pausar movimiento'} title={paused ? 'Reanudar movimiento' : 'Pausar movimiento'} aria-pressed={paused} disabled={!use3D} onClick={() => setPaused(p => !p)}>{paused ? <Play /> : <Pause />}</button>
          <span className="sep" aria-hidden="true" />
          <button aria-label={use3D ? 'Vista 2D' : 'Vista 3D'} title={use3D ? 'Vista 2D' : 'Vista 3D'} disabled={!webgl2} onClick={() => settings.set('graphMode', settings.graphMode === '2d' ? 'auto' : '2d')}>{use3D ? <Layers /> : <Box />}</button>
          <button aria-label="Pantalla completa" title="Pantalla completa" onClick={() => (fullscreen ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>{fullscreen ? <Minimize2 /> : <Maximize2 />}</button>
        </div>
      )}

      {days.length > 1 && !overlayOpen && (
        <div className="timeline" role="group" aria-label="Línea de tiempo">
          <button aria-label={playing ? 'Pausar línea de tiempo' : 'Reproducir cómo creció el universo'} title={playing ? 'Pausar' : 'Reproducir cómo creció el universo'}
            onClick={() => { if (!playing && until === null) setUntil(0); setPlaying(p => !p); }}>{playing ? <Pause /> : <History />}</button>
          <input type="range" min={0} max={days.length - 1} value={until ?? days.length - 1} aria-label="Fecha"
            onChange={e => { setPlaying(false); const v = Number(e.target.value); setUntil(v >= days.length - 1 ? null : v); }} />
          <span className="timeline-date">{until === null ? 'Hoy' : new Date(days[until]! + 'T12:00:00').toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
        </div>
      )}

      {hasNodes && panelOpen && !overlayOpen && (
        <aside className={`side${reading ? ' reading' : ''}`} aria-label="Nodos">
          <div className="panel-top">
            <span className="title">Nodos</span>
            <button className="close" aria-label="Cerrar nodos" title="Cerrar (Esc)" onClick={() => { setPanel(false); if (reading) leave(); }}><X /></button>
          </div>
          <input
            ref={search}
            className="search-field"
            type="search"
            placeholder="Buscar nodos (pulsa /)"
            aria-label="Buscar nodos"
            value={query}
            onChange={e => { setQuery(e.target.value); setCursor(0); }}
            onKeyDown={e => {
              if (e.key === 'ArrowDown') { setCursor(c => Math.min(matches.length - 1, c + 1)); e.preventDefault(); }
              else if (e.key === 'ArrowUp') { setCursor(c => Math.max(0, c - 1)); e.preventDefault(); }
              else if (e.key === 'Enter' && matches[cursor]) { pick(matches[cursor].i); setQuery(''); }
              else if (e.key === 'Escape') setQuery('');
            }}
          />
          {query.trim() && (
            <div className="results" role="listbox" aria-label="Resultados">
              {matches.length ? matches.map(({ n, i }, k) => (
                <button key={n.id} className="result" role="option" aria-selected={k === cursor} data-active={k === cursor} onClick={() => { pick(i); setQuery(''); }}>
                  <span className="kind-dot" style={{ color: FAMILY_COLORS[familyOf(n.kind)] }} />
                  <span className="grow"><span style={{ display: 'block' }}>{n.label}</span><small>{n.kind} · {projectName(n.project_id)}</small></span>
                </button>
              )) : <p className="notice">Ningún nodo coincide.</p>}
            </div>
          )}

          {node ? (
            <div style={{ marginTop: 18 }}>
              <span className="chip" style={{ color: FAMILY_COLORS[familyOf(node.kind)] }}>{node.kind.toUpperCase()}</span>
              <h2 className="reading-title">{node.label}</h2>
              <p className="reading-meta">{projectName(node.project_id)} · {links.length} {links.length === 1 ? 'conexión' : 'conexiones'} · peso {node.weight}</p>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button className="link-btn" onClick={() => engine.current?.select(selected)}><Crosshair />Centrar</button>
                {(familyOf(node.kind) === 'memory' || node.kind === 'solution' || node.kind === 'error') && (
                  <button className="link-btn" onClick={() => go('memory', node.id)}><ExternalLink />Abrir memoria</button>
                )}
                <button className="link-btn" title="Copia una petición para pegarla en Claude (usa el MCP de LuauBrain)" onClick={() => {
                  const what = familyOf(node.kind) === 'memory' ? 'la memoria' : node.kind === 'function' ? 'la función' : 'el script';
                  void navigator.clipboard.writeText(`Usa LuauBrain para explicarme ${what} «${node.label}» del proyecto «${projectName(node.project_id)}»: qué hace, de qué depende, qué otros scripts lo usan y qué errores o mejoras ves. No ejecutes nada.`)
                    .then(() => { setCopied(true); setTimeout(() => setCopied(false), 2200); });
                }}><Copy />{copied ? 'Copiado: pégalo en Claude' : 'Explicar con Claude'}</button>
                {region !== null && <button className="link-btn" onClick={() => setSelectedId(null)}><Layers />Ver {region}</button>}
                <button className="link-btn" onClick={leave}><ArrowLeft />Volver al universo</button>
              </div>
              {(node.errors ?? 0) > 0 && <p className="node-flag error">{node.errors} {node.errors === 1 ? 'error' : 'errores'} de sintaxis en este script.</p>}
              {(node.duplicates ?? 0) > 0 && <p className="node-flag dup">Esta función está repetida en {node.duplicates} {node.duplicates === 1 ? 'otro sitio' : 'otros sitios'} (mira sus conexiones «duplicate»).</p>}
              <h3>Conexiones</h3>
              <ul className="neighbors">
                {links.length === 0 && <li className="notice">Sin conexiones en este subgrafo.</li>}
                {links.map(({ node: other, edge }) => (
                  <li key={other.id + edge.kind}>
                    <button onClick={() => pick(adapted.indexById.get(other.id) ?? null)}>
                      <span className="kind-dot" style={{ color: FAMILY_COLORS[familyOf(other.kind)], width: 6, height: 6 }} />
                      {other.label}
                      <small>{edge.kind} · {edge.provenance}{edge.confidence < 1 ? ` ${Math.round(edge.confidence * 100)}%` : ''}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : inside.length > 0 ? (
            <div style={{ marginTop: 18 }} key={region}>
              <h2 className="reading-title">{region}</h2>
              <p className="reading-meta">{inside.length} {inside.length === 1 ? 'nodo' : 'nodos'} · pulsa uno para ver su detalle</p>
              <button className="link-btn" onClick={leave}><ArrowLeft />Volver al universo</button>
              {FAMILIES.map(f => ({ f, items: inside.filter(({ n }) => familyOf(n.kind) === f) })).filter(g => g.items.length > 0).map(({ f, items }) => (
                <div key={f}>
                  <h3>{FAMILY_LABELS[f]} · {items.length}</h3>
                  <ul className="neighbors">
                    {items.map(({ n, i }) => (
                      <li key={n.id}><button onClick={() => pick(i)}>
                        <span className="kind-dot" style={{ color: FAMILY_COLORS[f], width: 6, height: 6 }} />{n.label}
                      </button></li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <>
              <h3>Agrupar por</h3>
              <Segmented label="Agrupar por" value={groupBy} onChange={setGroupBy}
                options={[{ value: 'project', label: 'Proyecto' }, { value: 'family', label: 'Tipo' }]} />
              <h3>Tipos</h3>
              <div className="legend" role="group" aria-label="Filtrar por tipo">
                {FAMILIES.map(f => (
                  <button key={f} aria-pressed={families.has(f)} onClick={() => toggleFamily(f)}>
                    <span className="kind-dot" style={{ color: FAMILY_COLORS[f] }} />{FAMILY_LABELS[f]}
                    <span className="count">{counts[f]}</span>
                  </button>
                ))}
              </div>
              {(adapted.hidden > 0 || !webgl2 || engineError != null) && (
                <p className="notice">
                  {!webgl2 ? 'WebGL2 no disponible: vista 2D.' : engineError != null ? 'El motor 3D falló: vista 2D.'
                    : `Mostrando ${adapted.source.length} nodos más conectados; ${adapted.hidden} ocultos (límite en Ajustes).`}
                </p>
              )}
            </>
          )}
        </aside>
      )}
    </>
  );
}
