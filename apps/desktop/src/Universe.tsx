import {useEffect,useRef,useState} from 'react';
import {createBlackHole,supportsWebGL2} from '../../../vendor/second-brain-black-hole-0.1.3/second-brain-black-hole-0.1.3/src/blackhole.js';
import {toRendererGraph,type KnowledgeGraph} from './graph';
import '../../../vendor/second-brain-black-hole-0.1.3/second-brain-black-hole-0.1.3/src/blackhole.css';
export function Universe({graph,onSelect}:{graph:KnowledgeGraph;onSelect:(id:string)=>void}){
  const host=useRef<HTMLDivElement>(null);const [fallback,setFallback]=useState(false);
  const select=useRef(onSelect);useEffect(()=>{select.current=onSelect;},[onSelect]);
  useEffect(()=>{
    if(fallback||!host.current)return;
    if(!supportsWebGL2(document)){setFallback(true);return;}
    let engine:ReturnType<typeof createBlackHole>|undefined;
    try{
      engine=createBlackHole(host.current,toRendererGraph(graph),{readingPanel:false,label:'LuauBrain',onSelect:n=>{if(n)select.current(n.path);}});
      const media=matchMedia('(prefers-reduced-motion: reduce)');
      const motion=()=>engine?.setMotion(!media.matches);motion();media.addEventListener('change',motion);
      const observer=new ResizeObserver(()=>engine?.resize());observer.observe(host.current);
      return ()=>{observer.disconnect();media.removeEventListener('change',motion);engine?.destroy();};
    }catch{engine?.destroy();setFallback(true);}
  },[graph,fallback]);
  return <section className="universe" aria-label="Grafo de conocimiento">
    <button className="view-switch" onClick={()=>setFallback(!fallback)}>{fallback?'Vista 3D':'Vista de lista'}</button>
    {fallback?<ul className="graph-list">{graph.nodes.map(n=><li key={n.id}><button onClick={()=>onSelect(n.id)}>{n.label} · {n.kind}</button></li>)}</ul>:<div ref={host} className="universe-canvas"/>}
    {graph.truncated&&<p className="graph-note">Subgrafo limitado. Selecciona otro nodo para explorar sus conexiones.</p>}
  </section>;
}
