import { useVirtualizer } from '@tanstack/react-virtual';
import { Archive, ArchiveRestore, Brain, CalendarClock, List, Orbit, Pencil, Save, Trash2, X } from 'lucide-react';
import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import { normalizeError } from '../api/backend';
import type { Memory } from '../api/contracts';
import { Badge, EmptyState, ErrorState, Segmented, Skeleton } from '../components/ui';
import { Split } from '../components/Split';
import { colorOf } from '../graph/palette';
import { relativeTime, useQuery } from '../lib/useQuery';
import { useApp } from '../state/app';

const Editor=lazy(()=>import('../Editor').then(m=>({default:m.Editor})));
const KINDS = ['decision', 'architecture', 'snippet', 'error', 'solution', 'preference', 'session', 'task', 'documentation'];
const KIND_LABELS: Record<string, string> = {
  decision: 'Decisiones', architecture: 'Arquitectura', snippet: 'Snippets', error: 'Errores', solution: 'Soluciones',
  preference: 'Preferencias', session: 'Sesiones', task: 'Pendientes', documentation: 'Documentación',
};

function MemoryDetail({ memory, onChanged,onDraft }: { memory: Memory; onChanged(): void;onDraft(memory:Memory|null):void }) {
  const backend = useApp(s => s.backend);
  const go = useApp(s => s.go);
  const [editing, setLocalEditing] = useState(false);
  const setEditing=(value:boolean)=>{setLocalEditing(value);useApp.getState().setUnsavedChanges(value);onDraft(value?memory:null);};
  const [draft, setDraft] = useState({ title: memory.title, body: memory.body, tags: memory.tags.join(', '),revision:memory.revision });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError(null);
    try { await fn(); onChanged(); setEditing(false); } catch (e) { setError(normalizeError(e)); } finally { setBusy(false); }
  };
  const save = () => backend && run(() => backend.saveMemory({
    id: memory.id, projectId: memory.project_id, kind: memory.kind, title: draft.title.trim(), body: draft.body,
    tags: draft.tags.split(',').map(t => t.trim()).filter(Boolean), sourceRefs: memory.source_refs, expectedRevision: draft.revision,
  }));
  const archived = memory.state === 'archived';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div className="toolbar">
        <span className="kind-dot" style={{ color: colorOf(memory.kind, memory.state) }} />
        <Badge>{memory.kind}</Badge>
        {archived && <Badge>Archivada</Badge>}
        <span className="muted" style={{ fontSize: 11.5 }}>rev {memory.revision}</span>
        <div className="spacer" />
        <button className="btn btn-sm btn-ghost" onClick={() => go('blackhole', memory.id)}><Orbit />Ver en universo</button>
        {editing ? <>
          <button className="btn btn-sm btn-ghost" onClick={() => setEditing(false)}><X />Cancelar</button>
          <button className="btn btn-sm btn-primary" disabled={busy || !draft.title.trim()} onClick={() => void save()}><Save />Guardar</button>
        </> : <>
          <button className="btn btn-sm btn-ghost" onClick={() => {setDraft({title:memory.title,body:memory.body,tags:memory.tags.join(', '),revision:memory.revision});setEditing(true);}}><Pencil />Editar</button>
          <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => backend && void run(() => backend.saveMemory({
            id: memory.id, projectId: memory.project_id, kind: memory.kind, title: memory.title, body: memory.body, tags: memory.tags,
            sourceRefs: memory.source_refs, expectedRevision: memory.revision, state: archived ? 'active' : 'archived',
          }))}>
            {archived ? <ArchiveRestore /> : <Archive />}{archived ? 'Restaurar' : 'Archivar'}
          </button>
          <button className="btn btn-sm btn-ghost icon-btn" aria-label="Eliminar" title="Eliminar" onClick={() => setConfirmDelete(true)}><Trash2 /></button>
        </>}
      </div>
      <div style={{ padding: '18px 22px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 16 }}>
        {error != null && <ErrorState error={error} what="la memoria" />}
        {editing&&memory.revision!==draft.revision&&<p role="alert">Esta memoria cambió en otro proceso. Tu borrador se conserva; cancela y vuelve a editar para partir de la nueva revisión.</p>}
        {confirmDelete && (
          <div className="card" role="alert" style={{ padding: 14, borderColor: 'rgba(248,113,113,.3)' }}>
            <strong>¿Eliminar definitivamente esta memoria?</strong>
            <p className="muted" style={{ margin: '4px 0 10px' }}>Claude Code dejará de recuperarla. Esta acción no se puede deshacer; considera archivarla.</p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-sm btn-ghost" onClick={() => setConfirmDelete(false)}>Cancelar</button>
              <button className="btn btn-sm btn-danger" disabled={busy} onClick={() => backend && void run(() => backend.deleteMemory(memory.project_id, memory.id, true))}><Trash2 />Eliminar</button>
            </div>
          </div>
        )}
        {editing ? <>
          <div className="field"><label htmlFor="m-title">Título</label><input id="m-title" className="input" value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></div>
          <div className="field"><label htmlFor="m-body">Contenido</label><Suspense fallback={<p>Cargando editor…</p>}><Editor value={draft.body} onChange={body=>setDraft(prev=>({...prev,body}))} readOnly={busy}/></Suspense></div>
          <div className="field"><label htmlFor="m-tags">Etiquetas</label><input id="m-tags" className="input" value={draft.tags} onChange={e => setDraft({ ...draft, tags: e.target.value })} /><span className="hint">Separadas por comas.</span></div>
        </> : <>
          <h2 className="selectable" style={{ margin: 0, fontSize: 18, letterSpacing: '-.015em' }}>{memory.title}</h2>
          <div className="memory-body">{memory.body}</div>
          {memory.tags.length > 0 && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{memory.tags.map(t => <Badge key={t} tone="violet">#{t}</Badge>)}</div>}
        </>}
        <div>
          <p className="section-title">Procedencia</p>
          {memory.source_refs.length ? (
            <div className="card list">{memory.source_refs.map(r => <div key={r} className="row mono selectable">{r}</div>)}</div>
          ) : <p className="muted" style={{ margin: 0 }}>Sin referencias de origen.</p>}
        </div>
        <dl className="kv">
          <dt>Creada</dt><dd>{new Date(memory.created_at).toLocaleString()}</dd>
          <dt>Actualizada</dt><dd>{new Date(memory.updated_at).toLocaleString()}</dd>
          <dt>Proyecto</dt><dd className="mono">{memory.project_id}</dd>
          <dt>ID</dt><dd className="mono">{memory.id}</dd>
        </dl>
      </div>
    </div>
  );
}


function NewMemoryDialog({projectId,onClose,onCreated}:{projectId:string|null;onClose():void;onCreated(m:Memory):void}){
  const backend=useApp(s=>s.backend);const projects=useQuery(b=>b.listProjects(),[]);
  const [project,setProject]=useState(projectId??''),[title,setTitle]=useState(''),[body,setBody]=useState(''),[kind,setKind]=useState('decision'),[tags,setTags]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
  const close=()=>{if(!(title||body)||window.confirm('¿Descartar la memoria sin guardar?'))onClose();};
  return <div className="overlay"><form className="dialog" role="dialog" aria-modal="true" aria-labelledby="new-memory-title" onSubmit={async e=>{e.preventDefault();if(!backend)return;setBusy(true);setError(null);try{const m=await backend.saveMemory({projectId:project,kind,title,body,tags:tags.split(',').map(t=>t.trim()).filter(Boolean),sourceRefs:['manual:desktop']});onCreated(m);}catch(e){setError(normalizeError(e));}finally{setBusy(false);}}}>
    <h3 id="new-memory-title">Nueva memoria</h3>
    <label className="field">Proyecto<select className="select" required value={project} onChange={e=>setProject(e.target.value)}><option value="">Selecciona un proyecto</option>{projects.data?.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <label className="field">Tipo<select className="select" value={kind} onChange={e=>setKind(e.target.value)}>{KINDS.map(k=><option key={k} value={k}>{KIND_LABELS[k]}</option>)}</select></label>
    <label className="field">Título<input className="input" required maxLength={256} value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <Suspense fallback={<p>Cargando editor…</p>}><Editor value={body} onChange={setBody} readOnly={busy}/></Suspense>
    <label className="field">Etiquetas<input className="input" value={tags} onChange={e=>setTags(e.target.value)} placeholder="luau, arquitectura"/></label>
    {error!=null&&<ErrorState error={error} what="la memoria"/>}
    <div className="actions"><button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>Cancelar</button><button type="submit" className="btn btn-primary" disabled={busy||!project||!title.trim()}>Guardar</button></div>
  </form></div>;
}

export function MemoryView() {
  const projectId = useApp(s => s.projectId);
  const unsaved=useApp(s=>s.hasUnsavedChanges);
  const focusId = useApp(s => s.focusId);
  const [kind, setKind] = useState<string | null>(null);
  const [state, setState] = useState<'active' | 'archived'>('active');
  const [mode, setMode] = useState<'list' | 'timeline'>('list');
  const [draftSnapshot,setDraftSnapshot]=useState<Memory|null>(null);
  const [creating,setCreating]=useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(focusId);
  const scope=JSON.stringify([projectId,kind,state]);
  const [paging,setPaging]=useState<{scope:string;cursor:string|null;history:(string|null)[]}>({scope:'',cursor:null,history:[]});
  const cursor=paging.scope===scope?paging.cursor:null;
  const history=paging.scope===scope?paging.history:[];
  const q = useQuery(b => b.listMemories({ projectId, kind, state, limit:100,cursor }), [projectId, kind, state,cursor]);
  const focused = useQuery(b => (focusId ? b.getMemory(projectId ?? '', focusId) : Promise.resolve(null)), [focusId]);

  const items = useMemo(() => {
    const list = q.data?.items ?? [];
    return mode === 'timeline' ? [...list].sort((a, b) => b.updated_at.localeCompare(a.updated_at)) : list;
  }, [q.data, mode]);
  const rows = useMemo(() => {
    if (mode !== 'timeline') return items.map(m => ({ type: 'item' as const, m }));
    const out: ({ type: 'day'; day: string } | { type: 'item'; m: Memory })[] = [];
    let last = '';
    for (const m of items) {
      const day = new Date(m.updated_at).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
      if (day !== last) { out.push({ type: 'day', day }); last = day; }
      out.push({ type: 'item', m });
    }
    return out;
  }, [items, mode]);

  const selected = items.find(m => m.id === selectedId) ?? (focused.data && focused.data.id === selectedId ? focused.data : null)??(draftSnapshot?.id===selectedId?draftSnapshot:null);
  const scroller = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual is the list virtualiser of record here.
  const virtual = useVirtualizer({ count: rows.length, getScrollElement: () => scroller.current, estimateSize: i => (rows[i]?.type === 'day' ? 34 : 58), overscan: 8 });

  const left = (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, borderRight: '1px solid var(--line)' }}>
      <div className="toolbar" style={{ flexWrap: 'wrap' }}>
        <Segmented label="Estado" value={state} onChange={setState} options={[{ value: 'active', label: 'Activas' }, { value: 'archived', label: 'Archivadas' }]} />
        <div className="spacer" />
        <button className="btn btn-sm btn-primary" disabled={unsaved} onClick={()=>setCreating(true)}>Nueva memoria</button>
        <Segmented label="Modo" value={mode} onChange={setMode} options={[{ value: 'list', label: 'Lista' }, { value: 'timeline', label: 'Timeline' }]} />
      </div>
      <div style={{ display: 'flex', gap: 4, padding: '8px 12px', flexWrap: 'wrap', borderBottom: '1px solid var(--line)' }}>
        <button className="filter-btn" aria-pressed={kind === null} onClick={() => setKind(null)}>Todas</button>
        {KINDS.map(k => (
          <button key={k} className="filter-btn" aria-pressed={kind === k} onClick={() => setKind(k)}>
            <span className="kind-dot" style={{ color: colorOf(k), width: 6, height: 6 }} />{KIND_LABELS[k]}
          </button>
        ))}
      </div>
      {q.status === 'loading' && !q.data ? <Skeleton rows={6} />
        : q.status === 'error' && !q.data ? <ErrorState error={q.error} onRetry={q.reload} what="las memorias" />
          : !rows.length ? <EmptyState icon={<Brain />} title="Sin memorias">Las memorias que guarde Claude Code vía MCP aparecerán aquí.</EmptyState>
            : (
              <div className="vlist" ref={scroller} role="listbox" aria-label="Memorias">
                <div style={{ height: virtual.getTotalSize(), position: 'relative' }}>
                  {virtual.getVirtualItems().map(v => {
                    const r = rows[v.index]!;
                    return (
                      <div key={v.key} style={{ position: 'absolute', top: 0, left: 0, right: 0, transform: `translateY(${v.start}px)`, height: v.size }}>
                        {r.type === 'day' ? (
                          <div className="section-title" style={{ padding: '14px 14px 4px', display: 'flex', gap: 6, alignItems: 'center' }}><CalendarClock size={12} />{r.day}</div>
                        ) : (
                          <div className="row interactive" role="option" aria-selected={r.m.id === selectedId} onClick={() => {if(!useApp.getState().hasUnsavedChanges||window.confirm('Hay cambios sin guardar. ¿Descartarlos?')){useApp.getState().setUnsavedChanges(false);setDraftSnapshot(null);setSelectedId(r.m.id);}}} style={{ height: '100%' }}>
                            <span className="kind-dot" style={{ color: colorOf(r.m.kind, r.m.state) }} />
                            <div className="grow"><span className="title">{r.m.title}</span><span className="sub">{r.m.kind}{r.m.tags.length ? ` · ${r.m.tags.slice(0, 3).map(t => `#${t}`).join(' ')}` : ''}</span></div>
                            <span className="muted" style={{ fontSize: 11 }}>{relativeTime(r.m.updated_at)}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
      <div className="toolbar"><button className="btn btn-sm" disabled={!history.length||q.status==='loading'} onClick={()=>setPaging({scope,cursor:history.at(-1)??null,history:history.slice(0,-1)})}>Anterior</button><span className="muted">Página {history.length+1} · hasta 100 memorias</span><button className="btn btn-sm" disabled={!q.data?.next_cursor||q.status==='loading'} onClick={()=>setPaging({scope,cursor:q.data?.next_cursor??null,history:[...history,cursor]})}>Siguiente</button></div>
    </div>
  );

  return (<>
    {creating&&<NewMemoryDialog projectId={projectId} onClose={()=>setCreating(false)} onCreated={m=>{setCreating(false);setSelectedId(m.id);setDraftSnapshot(m);q.reload();}}/>}
    <Split id="memory" initial={400} min={300} max={620}
      left={left}
      right={selected ? <MemoryDetail key={selected.id} memory={selected} onChanged={q.reload} onDraft={setDraftSnapshot} />
        : <EmptyState icon={<List />} title="Selecciona una memoria">Revisa su contenido, procedencia e historial de revisiones.</EmptyState>}
    />
  </>);
}
