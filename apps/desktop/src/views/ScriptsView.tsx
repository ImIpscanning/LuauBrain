import { Check, Copy, FileCode2, Trash2, FilePlus2, FileText, Save, Search as SearchIcon, Upload } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { onDrop, takeDrop } from '../lib/drop';
import { normalizeError, type LuauDiagnostic } from '../api/backend';
import type { FileContent } from '../api/contracts';
import { EmptyState, ErrorState, Skeleton } from '../components/ui';
import { useQuery } from '../lib/useQuery';
import { useApp } from '../state/app';
import { useDebounced } from './SearchView';

/** Project file explorer + Monaco editor. Saves only when the file on disk is unchanged; never runs code. */
// Monaco is by far the heaviest part of the app: it loads with the first opened script, never at start-up.
const loadEditor = () => import('../Editor');
const Editor = lazy(() => loadEditor().then(m => ({ default: m.Editor })));
const revealLine = (line: number) => void loadEditor().then(m => m.revealLine(line));

const folderOf = (path: string) => path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';

export function ScriptsView() {
  const backend = useApp(s => s.backend);
  const activeProject = useApp(s => s.projectId);
  const setProject = useApp(s => s.setProject);
  const projects = useQuery(b => b.listProjects(), []);
  const projectId = activeProject ?? projects.data?.[0]?.id ?? null;
  const [report, setReport] = useState<{ ok: string[]; failed: { name: string; why: string }[] } | null>(null);
  const files = useQuery(b => (projectId ? b.listProjectFiles(projectId) : Promise.resolve([])), [projectId]);
  // Default view: the scripts of every project, grouped; choosing one project narrows the list.
  const [all, setAll] = useState(true);
  const allFiles = useQuery(b => Promise.all((projects.data ?? []).map(async p => {
    return (await b.listProjectFiles(p.id)).map(path => ({ pid: p.id, project: p.name, path }))
      .sort((a, b) => folderOf(a.path).localeCompare(folderOf(b.path)) || a.path.localeCompare(b.path));
  })).then(x => x.flat()), [projects.data]);
  // Once per visit, re-scan every project (incremental: unchanged files cost a hash) so files copied into a
  // project folder by hand show up without pressing Reindexar. Not inside the query: indexing emits change
  // events that refetch queries, which would loop.
  const scanned = useRef(false);
  useEffect(() => {
    if (!backend || scanned.current || !projects.data?.length) return;
    scanned.current = true;
    void Promise.all(projects.data.map(p => backend.indexProject(p.id).catch(() => undefined)));
  }, [backend, projects.data]);
  const [filter, setFilter] = useState('');
  const [path, setPath] = useState<string | null>(null);
  const [file, setFile] = useState<FileContent | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [diagnostics, setDiagnostics] = useState<LuauDiagnostic[]>([]);
  const dirty = file != null && text !== file.content;
  const isLuau = path != null && !path.endsWith('.md');
  const checked = useDebounced(text, 400);

  useEffect(() => { useApp.getState().setUnsavedChanges(dirty); }, [dirty]);
  useEffect(() => () => useApp.getState().setUnsavedChanges(false), []);
  useEffect(() => {
    // Live checks re-parse the whole file; above 2 MB they would make typing sluggish.
    if (!backend || !isLuau || !file || checked.length > 2_000_000) return;
    let alive = true;
    backend.checkLuau(checked).then(d => { if (alive) setDiagnostics(d); }, () => { if (alive) setDiagnostics([]); });
    return () => { alive = false; };
  }, [backend, checked, isLuau, file]);

  const [newName, setNewName] = useState<string | null>(null);
  const upload = useRef<HTMLInputElement>(null);
  /** `.txt` (how scripts are often shared) becomes `.luau`; anything without an extension too. */
  const asScriptPath = (name: string) => {
    const clean = name.trim().replace(/\\/g, '/');
    if (/\.(luau|lua|md)$/i.test(clean)) return clean;
    return clean.replace(/\.txt$/i, '') + '.luau';
  };
  const createFiles = async (entries: { path: string; content: string }[]) => {
    if (!backend || !projectId || entries.length === 0) return;
    setError(null);
    let last: string | null = null;
    const ok: string[] = [], failed: { name: string; why: string }[] = [];
    for (const entry of entries) {
      try { last = (await backend.createProjectFile(projectId, entry.path, entry.content)).relative_path; ok.push(last); }
      catch (e) { failed.push({ name: entry.path, why: normalizeError(e).message }); }
    }
    setReport({ ok, failed });
    files.reload(); allFiles.reload();
    if (last) await open(last, true);
  };

  const open = async (next: string, force = false, pid = projectId) => {
    if (!backend || !pid || (next === path && pid === projectId && !force)) return;
    if (dirty && !window.confirm('Hay cambios sin guardar. ¿Descartarlos?')) return;
    setError(null);
    try { const f = await backend.readProjectFile(pid, next); if (pid !== projectId) setProject(pid); setPath(next); setFile(f); setText(f.content); setDiagnostics([]); }
    catch (e) { setError(normalizeError(e)); }
  };
  const uploadFiles = async (picked: File[]) =>
    createFiles(await Promise.all(picked.map(async f => ({ path: asScriptPath(f.name), content: await f.text() }))));
  // Files dropped on the window (possibly before this view mounted).
  const uploadRef = useRef(uploadFiles);
  useEffect(() => { uploadRef.current = uploadFiles; });
  useEffect(() => {
    if (!projectId) return;
    const flush = () => { const f = takeDrop(); if (f.length) void uploadRef.current(f); };
    flush();
    return onDrop(flush);
  }, [projectId]);

  // Choosing a project shows its script right away (first .luau/.lua, else the first file).
  useEffect(() => {
    if (path) return;
    if (all) {
      const list = allFiles.data ?? [];
      const first = list.find(f => f.pid === projectId && /\.luau?$/i.test(f.path)) ?? list.find(f => /\.luau?$/i.test(f.path)) ?? list[0];
      if (first) void open(first.path, true, first.pid);
      return;
    }
    const list = files.data;
    if (!list?.length) return;
    const first = list.find(f => /\.luau?$/i.test(f)) ?? list[0];
    if (first) void open(first, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files.data, allFiles.data, all, path]);

  const remove = async () => {
    if (!backend || !projectId || !file) return;
    if (!window.confirm(`¿Eliminar ${file.relative_path}?${dirty ? ' Tiene cambios sin guardar.' : ''}\nSe moverá a la carpeta .papelera del proyecto (puedes recuperarlo).`)) return;
    setError(null);
    try {
      await backend.deleteProjectFile(projectId, file.relative_path);
      setPath(null); setFile(null); setText('');
      files.reload(); allFiles.reload();
    } catch (e) { setError(normalizeError(e)); }
  };

  const save = async () => {
    if (!backend || !projectId || !file || !dirty || saving) return;
    setSaving(true); setError(null);
    try { const f = await backend.saveProjectFile(projectId, file.relative_path, text, file.hash); setFile(f); setText(f.content); }
    catch (e) { setError(normalizeError(e)); }
    finally { setSaving(false); }
  };

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (files.data ?? []).filter(f => !q || f.toLowerCase().includes(q));
  }, [files.data, filter]);
  const functions = (file?.symbols ?? []).filter(s => s.kind.includes('function'));

  return (
    <div className="page">
      <div className="page-head"><div><h2>Scripts</h2><p>Archivos del proyecto. Arrastra scripts a la ventana para subirlos. Ctrl+S guarda; LuauBrain nunca ejecuta tus scripts.</p></div></div>
      {projects.status === 'ok' && !projectId ? (
        <div className="card"><EmptyState icon={<FileCode2 />} title="Sin proyectos">Añade un proyecto en Projects para ver sus scripts.</EmptyState></div>
      ) : (
        <div className="scripts">
          <aside className="card scripts-files" aria-label="Archivos">
            {(projects.data?.length ?? 0) > 1 && (
              <select className="select scripts-project" aria-label="Proyecto de los scripts" value={all ? '' : projectId ?? ''} onChange={e => { const v = e.target.value; setAll(!v); if (v) setProject(v); setPath(null); setFile(null); setReport(null); }}>
                <option value="">Todos los proyectos</option>
                {projects.data!.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            )}
            <div className="scripts-actions">
              <button className="btn btn-sm" onClick={() => setNewName('')} disabled={!projectId}><FilePlus2 />Nuevo</button>
              <button className="btn btn-sm" onClick={() => upload.current?.click()} disabled={!projectId}><Upload />Subir</button>
              <input ref={upload} type="file" multiple hidden accept=".luau,.lua,.md,.txt" onChange={async e => {
                const picked = [...(e.target.files ?? [])]; e.target.value = '';
                await uploadFiles(picked);
              }} />
            </div>
            {report && (
              <div className={`scripts-report ${report.failed.length ? 'has-fail' : ''}`} role="status">
                {report.ok.length > 0 && <p>{report.ok.length === 1 ? '1 script subido' : `${report.ok.length} scripts subidos`}</p>}
                {report.failed.map(f => <p key={f.name} className="fail"><b>{f.name}</b>: {f.why}</p>)}
                <button className="btn btn-ghost btn-sm" onClick={() => setReport(null)}>Cerrar</button>
              </div>
            )}
            {newName !== null && (
              <form className="scripts-new" onSubmit={e => { e.preventDefault(); const name = newName; setNewName(null); if (name.trim()) void createFiles([{ path: asScriptPath(name), content: '' }]); }}>
                <input className="input mono" autoFocus value={newName} onChange={e => setNewName(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setNewName(null); }} placeholder="src/Combate.luau" aria-label="Nombre del nuevo script" />
              </form>
            )}
            <label className="field-search"><SearchIcon /><input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Filtrar archivos" aria-label="Filtrar archivos" /></label>
            {files.status === 'error' && <ErrorState error={files.error} onRetry={files.reload} what="los archivos" />}
            {(all ? allFiles : files).status === 'loading' && !(all ? allFiles : files).data && <Skeleton rows={6} />}
            {!all && files.data && shown.length === 0 && <p className="muted">{files.data.length ? 'Ningún archivo coincide.' : 'Sin scripts todavía. Usa «Nuevo» o «Subir».'}</p>}
            {all ? (
              <ul role="listbox" aria-label="Scripts de todos los proyectos">
                {(allFiles.data ?? []).filter(f => !filter.trim() || `${f.project}/${f.path}`.toLowerCase().includes(filter.trim().toLowerCase())).map((f, i, list) => (
                  [list[i - 1]?.pid !== f.pid || folderOf(list[i - 1]!.path) !== folderOf(f.path) ? (
                    <li key={'h' + f.pid + folderOf(f.path)} className="scripts-group" aria-hidden="true">{f.project}{folderOf(f.path) ? ` / ${folderOf(f.path)}` : ''}</li>
                  ) : null,
                  <li key={f.pid + f.path} role="option" aria-selected={f.pid === projectId && f.path === path} className={`row interactive${f.pid === projectId && f.path === path ? ' active' : ''}`} onClick={() => void open(f.path, false, f.pid)} onKeyDown={e => { if (e.key === 'Enter') void open(f.path, false, f.pid); }} tabIndex={0} title={`${f.project} / ${f.path}`}>
                    {f.path.endsWith('.md') ? <FileText /> : <FileCode2 />}<span className="mono">{f.path.split('/').pop()}</span>
                  </li>,
                ]))}
                {allFiles.data?.length === 0 && <p className="muted">Sin scripts todavía. Usa «Nuevo» o «Subir».</p>}
              </ul>
            ) : <ul role="listbox" aria-label="Archivos del proyecto">
              {shown.map(f => (
                <li key={f} role="option" aria-selected={f === path} className={`row interactive${f === path ? ' active' : ''}`} onClick={() => void open(f)} onKeyDown={e => { if (e.key === 'Enter') void open(f); }} tabIndex={0} title={f}>
                  {f.endsWith('.md') ? <FileText /> : <FileCode2 />}<span className="mono">{f}</span>
                </li>
              ))}
            </ul>}
          </aside>
          <section className="card scripts-editor">
            {error != null && <ErrorState error={error} what="el archivo" />}
            {!file ? <EmptyState icon={<FileCode2 />} title="Elige un archivo">Se abrirá aquí con resaltado y diagnósticos de sintaxis.</EmptyState> : (
              <>
                <div className="scripts-bar">
                  <span className="mono">{file.relative_path}{dirty ? ' •' : ''}</span>
                  <span className="muted">{isLuau ? (text.length > 2_000_000 ? 'Archivo grande: sin revisión en directo' : diagnostics.length ? `${diagnostics.length} error(es) de sintaxis` : 'Sintaxis correcta') : 'Markdown'}</span>
                  <button className="btn btn-sm" onClick={() => { void navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); }}>{copied ? <Check className="pop" /> : <Copy />}{copied ? 'Copiado' : 'Copiar código'}</button>
                  <button className="btn btn-sm btn-danger" onClick={() => void remove()} title="Mueve el archivo a la carpeta .papelera del proyecto"><Trash2 />Eliminar</button>
                  <button className="btn btn-sm" disabled={!dirty || saving} onClick={() => void save()}><Save />{saving ? 'Guardando…' : 'Guardar'}</button>
                </div>
                <Suspense fallback={<div className="editor editor-loading"><Skeleton rows={12} /></div>}><Editor value={text} onChange={setText} language={isLuau ? 'lua' : 'markdown'} diagnostics={isLuau && text.length <= 2_000_000 ? diagnostics : undefined} onSave={() => void save()} label={`Editor de ${file.relative_path}`} /></Suspense>
              </>
            )}
          </section>
          {file && isLuau && (
            <aside className="card scripts-symbols" aria-label="Funciones">
              <h4>Funciones</h4>
              {functions.length === 0 ? <p className="muted">Ninguna.</p> : (
                <ul>{functions.map(s => <li key={`${s.name}:${s.start_line}`}><button className="btn btn-sm btn-ghost" onClick={() => revealLine(s.start_line)}>{s.name}<span className="muted"> :{s.start_line}</span></button></li>)}</ul>
              )}
              {diagnostics.length > 0 && text.length <= 2_000_000 && <><h4>Errores</h4><ul>{diagnostics.map((d, i) => <li key={i}><button className="btn btn-sm btn-ghost" onClick={() => revealLine(d.start_line)}>L{d.start_line}: {d.message}</button></li>)}</ul></>}
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
