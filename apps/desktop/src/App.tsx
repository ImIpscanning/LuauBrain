import { useEffect } from 'react';
import { createBackend } from './api';
import { Shell } from './shell/Shell';
import { useApp } from './state/app';

export function App() {
  const backend = useApp(s => s.backend);
  const setBackend = useApp(s => s.setBackend);
  const bump = useApp(s => s.bump);
  const setIndexProgress = useApp(s => s.setIndexProgress);
  const unsaved=useApp(s=>s.hasUnsavedChanges);
  useEffect(()=>{if(!unsaved)return;const guard=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard);},[unsaved]);

  useEffect(() => { void createBackend().then(setBackend); }, [setBackend]);

  useEffect(() => {
    if (!backend) return;
    return backend.subscribe(event => {
      if (event.type === 'index_progress') {
        setIndexProgress(event.payload);
        if (event.payload.done >= event.payload.total) bump();
      } else {
        bump();
      }
    });
  }, [backend, bump, setIndexProgress]);

  if (!backend) return <div className="state" style={{ height: '100%' }}><div className="spinner" /></div>;
  return <Shell />;
}
