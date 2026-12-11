import type {MapGraph} from '../../../vendor/second-brain-black-hole-0.1.3/second-brain-black-hole-0.1.3/src/blackhole';
export interface GraphNode {id:string;project_id:string;kind:string;label:string}
export interface GraphEdge {source:string;target:string;kind:string;provenance:string;confidence:number}
export interface KnowledgeGraph {nodes:GraphNode[];edges:GraphEdge[];truncated:boolean}
export function toRendererGraph(graph:KnowledgeGraph):MapGraph{
  const positions=new Map(graph.nodes.map((n,i)=>[n.id,i]));
  const edges:[number,number][]=graph.edges.flatMap(e=>{
    const a=positions.get(e.source),b=positions.get(e.target);
    return a===undefined||b===undefined?[]:[[a,b] as [number,number]];
  });
  const degree=new Array(graph.nodes.length).fill(0) as number[];
  for(const [a,b]of edges){degree[a]++;degree[b]++;}
  return {nodes:graph.nodes.map((n,i)=>({title:n.label,region:'knowledge',path:n.id,degree:degree[i],category:n.kind})),edges,regions:{knowledge:{center:[0,0,0],spread:[8,8,8],density:1}}};
}
