import {useEffect,useRef} from 'react';
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api.js';
import 'monaco-editor/esm/vs/basic-languages/lua/lua.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/markdown/markdown.contribution.js';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import type {LuauDiagnostic} from './api/backend';
(globalThis as typeof globalThis & {MonacoEnvironment: {getWorker:()=>Worker}}).MonacoEnvironment={getWorker:()=>new EditorWorker()};

/** Monaco has no Luau grammar; its Lua tokenizer covers Luau syntax except type annotations, which stay readable. */
export type EditorLanguage='plaintext'|'lua'|'markdown';

export function Editor({value,onChange,readOnly=false,language='plaintext',diagnostics,onSave,label='Contenido de la memoria'}:{value:string;onChange:(text:string)=>void;readOnly?:boolean;language?:EditorLanguage;diagnostics?:LuauDiagnostic[];onSave?:()=>void;label?:string}){
  const host=useRef<HTMLDivElement>(null);const editor=useRef<monaco.editor.IStandaloneCodeEditor|undefined>(undefined);const change=useRef(onChange);const save=useRef(onSave);const syncing=useRef(false);
  useEffect(()=>{change.current=onChange;save.current=onSave;},[onChange,onSave]);
  useEffect(()=>{
    if(!host.current)return;
    const model=monaco.editor.createModel('',language);
    const instance=monaco.editor.create(host.current,{model,theme:'vs-dark',automaticLayout:true,minimap:{enabled:false},fontSize:14,wordWrap:language==='lua'?'off':'on',readOnly:false,ariaLabel:label,scrollBeyondLastLine:false});
    instance.addCommand(monaco.KeyMod.CtrlCmd|monaco.KeyCode.KeyS,()=>save.current?.());
    editor.current=instance;
    const listener=instance.onDidChangeModelContent(()=>{if(!syncing.current)change.current(instance.getValue());});
    return ()=>{listener.dispose();instance.dispose();model.dispose();editor.current=undefined;};
    // Model lifetime follows this mounted editor; value/language/markers are synchronized below.
  },[]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{if(editor.current&&editor.current.getValue()!==value){syncing.current=true;editor.current.setValue(value);syncing.current=false;}},[value]);
  useEffect(()=>{editor.current?.updateOptions({readOnly});},[readOnly]);
  useEffect(()=>{const m=editor.current?.getModel();if(m)monaco.editor.setModelLanguage(m,language);},[language]);
  useEffect(()=>{
    const m=editor.current?.getModel();if(!m)return;
    monaco.editor.setModelMarkers(m,'luau',(diagnostics??[]).map(d=>({severity:monaco.MarkerSeverity.Error,message:d.message,startLineNumber:d.start_line,startColumn:d.start_column,endLineNumber:d.end_line,endColumn:d.end_column})));
  },[diagnostics]);
  return <div ref={host} className="editor"/>;
}

/** Moves the cursor of the mounted editor to a line (symbol panel). */
export function revealLine(line:number){const e=monaco.editor.getEditors()[0];if(e){e.revealLineInCenter(line);e.setPosition({lineNumber:line,column:1});e.focus();}}
