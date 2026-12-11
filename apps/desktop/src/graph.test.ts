import {expect,it} from 'vitest';
import {toRendererGraph} from './graph';
it('maps stable IDs to renderer indices, counts degree and drops unloaded endpoints',()=>{
  const a=toRendererGraph({nodes:[{id:'a',project_id:'p',kind:'decision',label:'A'},{id:'b',project_id:'p',kind:'solution',label:'B'}],edges:[{source:'a',target:'b',kind:'solves',provenance:'user',confidence:1},{source:'b',target:'unloaded',kind:'ref',provenance:'user',confidence:1}],truncated:true});
  expect(a.edges).toEqual([[0,1]]);expect(a.nodes.map(n=>n.degree)).toEqual([1,1]);expect(a.nodes.map(n=>n.path)).toEqual(['a','b']);
});
