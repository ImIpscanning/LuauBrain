import {invoke} from '@tauri-apps/api/core';
import {listen,type UnlistenFn} from '@tauri-apps/api/event';
import {BackendError,normalizeError,type Backend,type BackendEvent,type LuauDiagnostic} from './backend';
import type {FileContent,Graph,McpClient,McpStatus,Memory,Page,Project,SearchHit,Stats} from './contracts';
import type {Contracts,MemoryKind,MemoryViewRequest,SearchViewRequest,StoreMemory} from '../../../../packages/contracts/src/generated';

async function call<T>(command:string,args?:Record<string,unknown>):Promise<T>{
  try{return await invoke<T>(command,args);}catch(e){throw commandError(e,command);}
}
export function commandError(e:unknown,command?:string):BackendError{const error=normalizeError(e,command);return error.code==='revision_conflict'?new BackendError('conflict',error.message,command):error;}
const aliases:Record<string,string>={bug:'error',todo:'task',note:'documentation'};
const kinds=new Set(['code','snippet','function','module','architecture','decision','error','solution','preference','documentation','task','session','concept','procedure']);
function memoryKind(value:string):MemoryKind{const kind=aliases[value]??value;if(!kinds.has(kind))throw new BackendError('invalid_input','Tipo de memoria desconocido.');return kind as MemoryKind;}
const bounded=(n:number)=>Math.max(1,Math.min(100,Math.trunc(n)));
type WireGraph={nodes:{id:string;project_id:string;kind:string;label:string}[];edges:Graph['edges'];truncated:boolean};

/** Explicit translation from Claude's UI model into generated Rust v1 DTOs. */
export function createTauriBackend():Backend{
  const local=new Set<(event:BackendEvent)=>void>();
  const emit=(event:BackendEvent)=>local.forEach(fn=>fn(event));
  return {
    kind:'tauri',
    listProjects:async()=> (await call<Contracts['project'][]>('list_projects')).map(p=>({...p,index_state:'unknown'})),
    addProject:async(name,root)=>{const p=await call<Contracts['project']>('add_project',{name,root});emit({type:'project_changed',payload:{project_id:p.id}});return {...p,index_state:'unknown'} as Project;},
    createManagedProject:async name=>{const p=await call<Contracts['project']>('create_managed_project',{name});emit({type:'project_changed',payload:{project_id:p.id}});return {...p,index_state:'unknown'} as Project;},
    createProjectFile:(projectId,relativePath,content)=>call<FileContent>('create_project_file',{projectId,relativePath,content}),
    deleteProjectFile:(projectId,relativePath)=>call<string>('delete_project_file',{projectId,relativePath}),
    removeProject:async projectId=>{await call('remove_project',{projectId});emit({type:'project_changed',payload:{project_id:projectId}});},
    indexProject:async projectId=>{
      const progress=(done:number)=>emit({type:'index_progress',payload:{project_id:projectId,done,total:1,current_path:null}});
      progress(0);try{await call('index_project',{projectId});}finally{progress(1);}
    },
    search:async({query,projectId=null,kinds:filter,limit=20,cursor=null})=>{
      const request:SearchViewRequest={project_id:projectId,query,kinds:filter?.length?[...new Set(filter.map(memoryKind))]:null,limit:bounded(limit),cursor};
      const page=await call<Contracts['search_page']>('search',{request});
      return {items:page.items.map(({memory:m,score}):SearchHit=>({entity_id:m.id,kind:m.kind,title:m.title,excerpt:m.body.slice(0,1024),source_ref:m.source_refs[0]??'',score,updated_at:m.updated_at})),next_cursor:page.next_cursor??null};
    },
    getMemory:(projectId,id)=>call<Memory>('get_memory',{projectId:projectId||null,id}),
    listMemories:({projectId=null,kind=null,state=null,limit=50,cursor=null})=>{
      if(state!==null&&state!=='active'&&state!=='archived')throw new BackendError('invalid_input','Estado desconocido.');
      const request:MemoryViewRequest={project_id:projectId,kind:kind?memoryKind(kind):null,state,limit:bounded(limit),cursor};
      return call<Page<Memory>>('list_memories',{request});
    },
    saveMemory:input=>{
      if(input.id&&input.state!==undefined){
        if(!['active','archived'].includes(input.state))throw new BackendError('invalid_input','Estado desconocido.');
        return call<Memory>('archive_memory',{projectId:input.projectId,id:input.id,expectedRevision:input.expectedRevision,archived:input.state==='archived'});
      }
      const memory:StoreMemory={project_id:input.projectId,kind:memoryKind(input.kind),title:input.title,body:input.body,tags:input.tags,source_refs:input.sourceRefs};
      return call<Memory>(input.id?'update_memory':'save_memory',{request:input.id?{id:input.id,expected_revision:input.expectedRevision,memory}:memory});
    },
    deleteMemory:(projectId,id,confirm)=>call<void>('delete_memory',{projectId,id,confirm}),
    getGraph:async({projectId=null,focusId=null,depth=2,limit=100})=>{
      const graph=await call<WireGraph>('get_graph',{projectId,focusId,depth,limit:bounded(limit)});
      const degree=new Map<string,number>();for(const e of graph.edges){degree.set(e.source,(degree.get(e.source)??0)+1);degree.set(e.target,(degree.get(e.target)??0)+1);}
      return {...graph,nodes:graph.nodes.map(n=>({...n,weight:1+(degree.get(n.id)??0)}))};
    },
    listProjectFiles:projectId=>call<string[]>('list_project_files',{projectId}),
    readProjectFile:(projectId,relativePath)=>call<FileContent>('read_project_file',{projectId,relativePath}),
    saveProjectFile:(projectId,relativePath,content,expectedHash)=>call<FileContent>('save_project_file',{projectId,relativePath,content,expectedHash}),
    checkLuau:code=>call<LuauDiagnostic[]>('luau_diagnostics',{code}),
    getMcpStatus:()=>call<McpStatus>('get_mcp_status'),
    listMcpClients:()=>call<McpClient[]>('list_mcp_clients'),
    setMcpServer:(client,name,server)=>call('set_mcp_server',{client,name,server}),
    removeMcpServer:(client,name)=>call('remove_mcp_server',{client,name}),
    connectLuauBrain:client=>call('connect_luaubrain',{client}),
    getStats:()=>call<Stats>('get_stats'),
    exportBackup:()=>call<{path:string}>('export_backup',{target:null}),
    subscribe(handler){
      local.add(handler);
      const events:BackendEvent['type'][]=['index_progress','project_changed','memory_changed'];
      const pending:Promise<UnlistenFn>[]=events.map(type=>listen(type,event=>handler({type,payload:event.payload} as BackendEvent)));
      let alive=true,last:string|undefined,polling=false;
      const poll=async()=>{if(polling)return;polling=true;try{const token=await call<string>('get_change_token');if(alive&&last!==undefined&&token!==last)handler({type:'memory_changed',payload:{project_id:'',id:''}});if(alive)last=token;}catch{/* Next poll may recover; normal queries surface storage errors. */}finally{polling=false;}};
      void poll();const timer=setInterval(()=>void poll(),5000);
      return()=>{alive=false;clearInterval(timer);local.delete(handler);pending.forEach(p=>p.then(fn=>fn()).catch(()=>undefined));};
    },
  };
}
