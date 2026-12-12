import {spawn,spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';

const suffix=process.platform==='win32'?'.exe':'';
const binDir=resolve(process.argv[2]??'target/debug');
const work=mkdtempSync(join(tmpdir(),'luaubrain-smoke-'));
const env={...process.env,LUAUBRAIN_DATA_DIR:join(work,'data')};
mkdirSync(join(work,'project'));mkdirSync(join(work,'other'));
function register(name,root){const r=spawnSync(join(binDir,`luaubrain${suffix}`),['project','add',name,root],{env,encoding:'utf8'});assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout).id;}
const project=register('Smoke',join(work,'project'));
const other=register('Other',join(work,'other'));
function client(){
  const child=spawn(join(binDir,`luaubrain-mcp${suffix}`),['--project',project],{env,stdio:['pipe','pipe','pipe']});
  let next=1,stderr='';const pending=new Map();
  child.stderr.on('data',s=>{stderr+=s;});
  const lines=createInterface({input:child.stdout});
  lines.on('line',line=>{let msg;try{msg=JSON.parse(line);}catch{throw new Error(`Non-protocol stdout: ${line}`);}if(msg.id!==undefined){const task=pending.get(msg.id);assert.ok(task,`Unexpected response ${line}`);clearTimeout(task.timer);pending.delete(msg.id);task.resolve(msg);}});
  child.on('exit',()=>{for(const task of pending.values()){clearTimeout(task.timer);task.reject(new Error(`MCP exited: ${stderr}`));}pending.clear();});
  function send(method,params,notification=false){const id=next++;const msg={jsonrpc:'2.0',method,params,...(notification?{}:{id})};if(notification){child.stdin.write(`${JSON.stringify(msg)}\n`);return;}
    return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(id);reject(new Error(`Timed out: ${method}`));},15000);pending.set(id,{resolve,reject,timer});child.stdin.write(`${JSON.stringify(msg)}\n`);});}
  async function start(){const r=await send('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'luaubrain-test',version:'1'}});assert.ok(r.result?.capabilities?.tools);send('notifications/initialized',{},true);}
  async function call(name,args,expectedError=false){const r=await send('tools/call',{name,arguments:args});assert.equal(r.error,undefined,JSON.stringify(r));assert.equal(!!r.result.isError,expectedError,JSON.stringify(r));return JSON.parse(r.result.content[0].text);}
  async function close(){child.stdin.end();await new Promise(resolve=>{child.on('exit',resolve);setTimeout(()=>child.kill(),3000).unref();});lines.close();}
  return {start,send,call,close};
}
let c;
try{
  c=client();await c.start();
  const tools=(await c.send('tools/list',{})).result.tools;
  assert.equal(tools.length,19);assert.ok(tools.every(t=>t.inputSchema.type==='object'));
  const input={project_id:project,kind:'decision',title:'Persistent MCP smoke',body:'Use SQLite WAL for durable knowledge',tags:['smoke'],source_refs:['smoke-test']};
  const m=(await c.call('memory_store',input)).data;
  assert.equal((await c.call('memory_store',input)).data.id,m.id);
  assert.equal((await c.call('memory_get',{project_id:other,id:m.id},true)).error.code,'project_denied');
  assert.equal((await c.call('project_list',{})).data.length,1);
  const bad=await c.send('tools/call',{name:'memory_store',arguments:{...input,extra:true}});assert.ok(bad.error||bad.result?.isError);
  await c.close();c=client();await c.start();
  assert.equal((await c.call('memory_get',{project_id:project,id:m.id})).data.body,input.body);
  assert.equal((await c.call('memory_search',{project_id:project,query:'SQLite'})).data.items.length,1);
  assert.equal((await c.call('memory_update',{id:m.id,expected_revision:1,memory:{...input,title:'Updated'}})).data.revision,2);
  assert.equal((await c.call('memory_update',{id:m.id,expected_revision:1,memory:input},true)).error.code,'revision_conflict');
  await c.call('memory_archive',{project_id:project,id:m.id,expected_revision:2,archived:true});
  assert.equal((await c.call('memory_search',{project_id:project,query:'SQLite'})).data.items.length,0);
  await c.call('memory_archive',{project_id:project,id:m.id,expected_revision:3,archived:false});
  const n=(await c.call('session_summary',{...input,title:'Session',body:'Verified persistence in two processes'})).data;
  await c.call('graph_link',{project_id:project,source:m.id,target:n.id,kind:'describes'});
  const graph=(await c.call('graph_query',{project_id:project,focus_id:m.id,depth:1,limit:20})).data;
  assert.equal(graph.nodes.length,2);assert.equal(graph.edges.length,1);
  assert.equal((await c.call('project_context',{project_id:project,query:'SQLite',budget_chars:256})).data.untrusted_data,true);
  await c.call('code_index',{project_id:project});
  await c.call('memory_delete',{project_id:project,id:m.id,confirm:false},true);
  await c.call('memory_delete',{project_id:project,id:m.id,confirm:true});
  await c.call('memory_get',{project_id:project,id:m.id},true);
  console.log('PASS: initialize, 19 typed tools, calls, restart persistence, scope, revision conflict, archive/restore, graph, context, delete');
}finally{if(c)await c.close();rmSync(work,{recursive:true,force:true});}
