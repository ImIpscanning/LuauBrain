import {useEffect,useRef} from 'react';
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
(globalThis as typeof globalThis & {MonacoEnvironment: {getWorker:()=>Worker}}).MonacoEnvironment={getWorker:()=>new EditorWorker()};
export function Editor({value,onChange,readOnly=false}:{value:string;onChange:(text:string)=>void;readOnly?:boolean}){
  const host=useRef<HTMLDivElement>(null);const editor=useRef<monaco.editor.IStandaloneCodeEditor|undefined>(undefined);const change=useRef(onChange);const syncing=useRef(false);
  useEffect(()=>{change.current=onChange;},[onChange]);
  useEffect(()=>{
    if(!host.current)return;
    const model=monaco.editor.createModel('','plaintext');
    const instance=monaco.editor.create(host.current,{model,theme:'vs-dark',automaticLayout:true,minimap:{enabled:false},fontSize:14,wordWrap:'on',readOnly:false,ariaLabel:'Contenido de la memoria',scrollBeyondLastLine:false});
    editor.current=instance;
    const listener=instance.onDidChangeModelContent(()=>{if(!syncing.current)change.current(instance.getValue());});
    return ()=>{listener.dispose();instance.dispose();model.dispose();editor.current=undefined;};
    // Model lifetime follows this mounted editor; value updates are synchronized below.
  },[]);
  useEffect(()=>{if(editor.current&&editor.current.getValue()!==value){syncing.current=true;editor.current.setValue(value);syncing.current=false;}},[value]);
  useEffect(()=>{editor.current?.updateOptions({readOnly});},[readOnly]);
  return <div ref={host} className="editor"/>;
}
