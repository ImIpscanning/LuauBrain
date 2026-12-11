import {lazy,Suspense,useCallback,useEffect,useRef,useState} from 'react';
import {invoke,isTauri} from '@tauri-apps/api/core';
import type {Contracts,Memory,MemoryKind,Project} from '../../../packages/contracts/src/generated';
import {Universe} from './Universe';
import type {KnowledgeGraph} from './graph';
const Editor=lazy(()=>import('./Editor').then(m=>({default:m.Editor})));
const emptyGraph:KnowledgeGraph={nodes:[],edges:[],truncated:false};
const kinds:MemoryKind[]=['decision','snippet','error','solution','architecture','documentation','task','session','preference','concept','procedure','code','function','module'];
type MemoryPage=Contracts['memory_page'];
function message(error:unknown):string{return typeof error==='object'&&error!==null&&'message'in error?String(error.message):String(error);}
export function App(){
  const [projects,setProjects]=useState<Project[]>([]),[project,setProject]=useState('');
  const [items,setItems]=useState<Memory[]>([]),[cursor,setCursor]=useState<string|null>(null),[query,setQuery]=useState(''),[searchText,setSearchText]=useState('');
  const [selected,setSelected]=useState<Memory|null>(null),[title,setTitle]=useState(''),[body,setBody]=useState(''),[kind,setKind]=useState<MemoryKind>('decision');
  const [graph,setGraph]=useState(emptyGraph),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[dirty,setDirty]=useState(false);
  const [name,setName]=useState(''),[root,setRoot]=useState('');
  const selectionEpoch=useRef(0),loadEpoch=useRef(0);
  const desktop=isTauri();
  const refresh=useCallback(async(append=false,next?:string)=>{
    if(!project)return;
    const epoch=++loadEpoch.current;
    const page=query?await invoke<Contracts['search_page']>('search',{request:{project_id:project,query,limit:20,cursor:next??null,kind:null}}).then(p=>({items:p.items.map(h=>h.memory),next_cursor:p.next_cursor})):await invoke<MemoryPage>('list_memories',{request:{project_id:project,limit:20,cursor:next??null,include_archived:true}});
    if(epoch!==loadEpoch.current)return;
    setItems(prev=>append?[...prev,...page.items.filter(m=>!prev.some(p=>p.id===m.id))]:page.items);setCursor(page.next_cursor??null);
  },[project,query]);
  useEffect(()=>{
    if(!desktop)return;
    let cancelled=false;
    invoke<Project[]>('list_projects').then(p=>{if(!cancelled){setProjects(p);setProject(prev=>prev||p[0]?.id||'');}}).catch(e=>{if(!cancelled)setStatus(message(e));});
    return ()=>{cancelled=true;};
  },[desktop]);
  useEffect(()=>{
    setItems([]);setCursor(null);loadEpoch.current++;
    if(!desktop||!project)return;
    refresh().catch(e=>setStatus(message(e)));
    // Cross-process changes are observed by polling. Never overwrite the open draft.
    const timer=setInterval(()=>{refresh().catch(e=>setStatus(message(e)));},5000);
    return ()=>{clearInterval(timer);loadEpoch.current++;};
  },[refresh,desktop,project]);
  const run=async(f:()=>Promise<void>)=>{setBusy(true);setStatus('');try{await f();}catch(e){setStatus(message(e));}finally{setBusy(false);}};
  const clear=()=>{selectionEpoch.current++;setSelected(null);setTitle('');setBody('');setKind('decision');setGraph(emptyGraph);setDirty(false);};
  const mayDiscard=()=>!dirty||window.confirm('Hay cambios sin guardar. ¿Descartarlos?');
  const choose=async(id:string)=>{
    if(!mayDiscard())return;
    const epoch=++selectionEpoch.current;
    await run(async()=>{
      const m=await invoke<Memory>('get_memory',{projectId:project,id});
      const g=await invoke<KnowledgeGraph>('get_graph',{projectId:project,focusId:id,depth:2,limit:100});
      if(epoch!==selectionEpoch.current)return;
      setSelected(m);setTitle(m.title);setBody(m.body);setKind(m.kind);setDirty(false);setGraph(g);
    });
  };
  const save=()=>run(async()=>{
    const memory={project_id:project,kind,title,body,tags:selected?.tags??[],source_refs:selected?.source_refs??[]};
    const m=await invoke<Memory>(selected?'update_memory':'save_memory',{request:selected?{id:selected.id,expected_revision:selected.revision,memory}:memory});
    setSelected(m);setDirty(false);setStatus('Memoria guardada en tu equipo.');await refresh();
    setGraph(await invoke<KnowledgeGraph>('get_graph',{projectId:project,focusId:m.id,depth:2,limit:100}));
  });
  return <div className="app">
    <aside className="sidebar">
      <header><span className="brand-dot"/><div><h1>LuauBrain</h1><small>Tu conocimiento, en tu equipo</small></div></header>
      <label>Proyecto<select value={project} disabled={busy} onChange={e=>{if(mayDiscard()){clear();setProject(e.target.value);}}}><option value="">Selecciona un proyecto</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <details><summary>Añadir carpeta</summary><form onSubmit={e=>{e.preventDefault();if(!mayDiscard())return;void run(async()=>{const p=await invoke<Project>('add_project',{name,root});setProjects(await invoke<Project[]>('list_projects'));clear();setProject(p.id);setName('');setRoot('');});}}>
        <label>Nombre<input required maxLength={128} value={name} onChange={e=>setName(e.target.value)}/></label>
        <label>Ruta de carpeta<input required value={root} placeholder="C:\\Proyectos\\MiJuego" onChange={e=>setRoot(e.target.value)}/></label>
        <p className="hint">Esta carpeta quedará autorizada para el indexador local y MCP.</p><button disabled={busy||!desktop}>Autorizar proyecto</button>
      </form></details>
      <form className="search" onSubmit={e=>{e.preventDefault();setQuery(searchText.trim());}}><label>Buscar recuerdos<input value={searchText} maxLength={512} onChange={e=>setSearchText(e.target.value)} placeholder="Errores, decisiones, soluciones…"/></label><button disabled={!project||busy}>Buscar</button></form>
      <div className="row"><h2>Memorias</h2><button disabled={!project||busy} onClick={()=>{if(mayDiscard())clear();}}>+ Nueva</button></div>
      <nav aria-label="Memorias" className="memory-list">{items.map(m=><button disabled={busy} className={selected?.id===m.id?'selected':''} key={m.id} onClick={()=>void choose(m.id)}><span>{m.title}</span><small>{m.kind}{m.state==='archived'?' · archivada':''}</small></button>)}{!items.length&&<p className="hint">{project?'Aún no hay resultados. Guarda tu primera memoria.':'Añade una carpeta para comenzar.'}</p>}</nav>
      {cursor&&<button disabled={busy} onClick={()=>void run(()=>refresh(true,cursor))}>Cargar más</button>}
      <footer><strong>MCP local · STDIO</strong><small>Conexión con Claude: desconocida</small><small>No requiere abrir esta ventana.</small></footer>
    </aside>
    <main>
      <div className="toolbar"><div><small>ESPACIO DE CONOCIMIENTO</small><h2>{projects.find(p=>p.id===project)?.name??'Bienvenido'}</h2></div><button disabled={!project||busy} onClick={()=>void run(async()=>{const report=await invoke<{indexed:number;unchanged:number;skipped:number;removed:number}>('index_project',{projectId:project});setStatus(`Índice: ${report.indexed} nuevos, ${report.unchanged} sin cambios, ${report.skipped} omitidos, ${report.removed} retirados.`);})}>Indexar archivos</button></div>
      {!desktop&&<p className="notice">Abre LuauBrain mediante Tauri para acceder a tu memoria local. Esta vista de navegador no tiene datos de prueba.</p>}
      <Universe graph={graph} onSelect={id=>void choose(id)}/>
      <section className="inspector">
        <div className="row"><h2>{selected?'Inspector de memoria':'Nueva memoria'}{dirty?' · sin guardar':''}</h2><small>{selected?`Revisión ${selected.revision} · ${selected.updated_at}`:'Almacenamiento SQLite local'}</small></div>
        <div className="fields"><label>Título<input value={title} maxLength={256} disabled={busy} onChange={e=>{setTitle(e.target.value);setDirty(true);}}/></label><label>Tipo<select value={kind} disabled={busy} onChange={e=>{setKind(e.target.value as MemoryKind);setDirty(true);}}>{kinds.map(k=><option key={k}>{k}</option>)}</select></label></div>
        <Suspense fallback={<p>Cargando editor…</p>}><Editor value={body} readOnly={busy||!project} onChange={s=>{setBody(s);setDirty(true);}}/></Suspense>
        <div className="actions"><button className="primary" disabled={!desktop||!project||busy||!title.trim()} onClick={()=>void save()}>Guardar memoria</button>
          {selected&&<><button disabled={busy||dirty} onClick={()=>void run(async()=>{setSelected(await invoke<Memory>('archive_memory',{projectId:project,id:selected.id,expectedRevision:selected.revision,archived:selected.state!=='archived'}));await refresh();})}>{selected.state==='archived'?'Restaurar':'Archivar'}</button><button className="danger" disabled={busy} onClick={()=>{if(window.confirm('¿Eliminar esta memoria y su historial definitivamente? Las copias de seguridad existentes se conservan.'))void run(async()=>{await invoke('delete_memory',{projectId:project,id:selected.id,confirm:true});clear();await refresh();});}}>Eliminar</button></>}
        </div>
        {status&&<p role="status" className="notice">{status}</p>}{busy&&<p role="status">Procesando…</p>}
      </section>
    </main>
  </div>;
}
