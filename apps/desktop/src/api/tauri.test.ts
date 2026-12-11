import {beforeEach,describe,expect,it,vi} from 'vitest';
import {invoke} from '@tauri-apps/api/core';
import {commandError,createTauriBackend} from './tauri';
vi.mock('@tauri-apps/api/core',()=>({invoke:vi.fn()}));
vi.mock('@tauri-apps/api/event',()=>({listen:vi.fn(async()=>()=>undefined)}));
const mocked=vi.mocked(invoke);
beforeEach(()=>mocked.mockReset());
const input={projectId:'project',kind:'decision',title:'A',body:'B',tags:[],sourceRefs:[]};
describe('Rust v1 adapter regressions',()=>{
  it('sends nested request, canonical filters and bounded pages',async()=>{
    mocked.mockResolvedValue({items:[],next_cursor:null});
    await createTauriBackend().listMemories({projectId:'p',kind:'bug',state:'active',limit:200});
    expect(mocked).toHaveBeenCalledWith('list_memories',{request:{project_id:'p',kind:'error',state:'active',limit:100,cursor:null}});
  });
  it('separates creation, CAS replacement, and archive',async()=>{
    mocked.mockResolvedValue({});const backend=createTauriBackend();
    await backend.saveMemory(input);expect(mocked.mock.calls[0]?.[0]).toBe('save_memory');
    await backend.saveMemory({...input,id:'id',expectedRevision:7});
    expect(mocked.mock.calls[1]).toEqual(['update_memory',{request:{id:'id',expected_revision:7,memory:{project_id:'project',kind:'decision',title:'A',body:'B',tags:[],source_refs:[]}}}]);
    await backend.saveMemory({...input,id:'id',expectedRevision:8,state:'archived'});
    expect(mocked.mock.calls[2]).toEqual(['archive_memory',{projectId:'project',id:'id',expectedRevision:8,archived:true}]);
  });
  it('maps core search records to UI hits and preserves pagination',async()=>{
    mocked.mockResolvedValue({items:[{memory:{id:'id',kind:'error',title:'A',body:'B',source_refs:['file:1'],updated_at:'date'},score:4}],next_cursor:'next'});
    const page=await createTauriBackend().search({query:'B',kinds:['error','solution']});
    expect(page.items[0]).toMatchObject({entity_id:'id',excerpt:'B',source_ref:'file:1',score:4});expect(page.next_cursor).toBe('next');
    expect(mocked.mock.calls[0]?.[1]).toMatchObject({request:{kinds:['error','solution']}});
  });
  it('exposes revision conflict without hiding it',()=>{
    expect(commandError({code:'revision_conflict',message:'re-read'},'update_memory')).toMatchObject({code:'conflict',message:'re-read',command:'update_memory'});
  });
});
