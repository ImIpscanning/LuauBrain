import { FolderGit2, FolderPlus, Orbit, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { normalizeError } from '../api/backend';
import type { Project } from '../api/contracts';
import { EmptyState, ErrorState, Segmented, Skeleton } from '../components/ui';
import { relativeTime, useQuery } from '../lib/useQuery';
import { useApp } from '../state/app';
import { IndexBadge } from './Dashboard';

function AddProjectDialog({ onClose }: { onClose(): void }) {
  const backend = useApp(s => s.backend);
  const bump = useApp(s => s.bump);
  const [name, setName] = useState('');
  const [root, setRoot] = useState('');
  const [where, setWhere] = useState<'managed' | 'folder'>('managed');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const setProject = useApp(s => s.setProject);
  const go = useApp(s => s.go);
  const submit = async () => {
    if (!backend) return;
    setBusy(true); setError(null);
    try {
      const p = where === 'managed' ? await backend.createManagedProject(name.trim()) : await backend.addProject(name.trim(), root.trim());
      bump(); onClose();
      // A new managed project is empty: open Scripts so the user can create or upload files right away.
      if (where === 'managed') { setProject(p.id); go('vault'); }
    } catch (e) { setError(normalizeError(e)); } finally { setBusy(false); }
  };
  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <form className="dialog" role="dialog" aria-modal="true" aria-labelledby="add-project-title" onSubmit={e => { e.preventDefault(); void submit(); }}>
        <h3 id="add-project-title">Añadir proyecto</h3>
        <div className="field">
          <label htmlFor="p-name">Nombre</label>
          <input id="p-name" className="input" autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="Combat System" />
        </div>
        <Segmented label="Dónde guardar" value={where} onChange={setWhere} options={[{ value: 'managed', label: 'Guardar en LuauBrain' }, { value: 'folder', label: 'Usar una carpeta mía' }]} />
        {where === 'managed' ? (
          <span className="hint">LuauBrain crea la carpeta junto a tus datos (Documents\LuauBrain\proyectos). Después subes o creas los scripts desde Scripts, sin escribir rutas.</span>
        ) : (
          <div className="field">
            <label htmlFor="p-root">Carpeta raíz</label>
            <input id="p-root" className="input mono" value={root} onChange={e => setRoot(e.target.value)} placeholder="C:\Users\…\MiJuego" />
            <span className="hint">El núcleo Rust valida y canonicaliza la ruta; solo se indexan archivos dentro de esta raíz autorizada. LuauBrain no ejecuta tus scripts.</span>
          </div>
        )}
        {error != null && <ErrorState error={error} what="el proyecto" />}
        <div className="actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !name.trim() || (where === 'folder' && !root.trim())}>{busy ? <span className="spinner" /> : <FolderPlus />}Añadir</button>
        </div>
      </form>
    </div>
  );
}

function RemoveDialog({ project, onClose }: { project: Project; onClose(): void }) {
  const backend = useApp(s => s.backend);
  const bump = useApp(s => s.bump);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="rm-title">
        <h3 id="rm-title">Quitar «{project.name}» de LuauBrain</h3>
        <p className="muted" style={{ margin: 0 }}>
          Se borran de LuauBrain el proyecto, su índice y sus memorias (no se puede deshacer; usa una copia de seguridad si las quieres conservar). <strong style={{ color: 'var(--text-0)' }}>Tus archivos en
          <span className="mono"> {project.root} </span>no se borran.</strong>
        </p>
        {error != null && <ErrorState error={error} what="el proyecto" />}
        <div className="actions">
          <button className="btn btn-ghost" onClick={onClose} autoFocus>Cancelar</button>
          <button className="btn btn-danger" disabled={busy} onClick={async () => {
            if (!backend) return;
            setBusy(true);
            try { await backend.removeProject(project.id); bump(); onClose(); } catch (e) { setError(normalizeError(e)); setBusy(false); }
          }}><Trash2 />Quitar del registro</button>
        </div>
      </div>
    </div>
  );
}

export function ProjectsView() {
  const backend = useApp(s => s.backend);
  const go = useApp(s => s.go);
  const setProject = useApp(s => s.setProject);
  const progress = useApp(s => s.indexProgress);
  const q = useQuery(b => b.listProjects(), []);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Project | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);

  const reindex = async (p: Project) => {
    if (!backend) return;
    setActionError(null);
    try { await backend.indexProject(p.id); q.reload(); } catch (e) { setActionError(normalizeError(e)); }
  };

  return (
    <div className="page">
      <div className="page-narrow">
        <div className="page-head">
          <div><h2>Proyectos</h2><p>Carpetas autorizadas con scripts <span className="mono">.luau</span>, <span className="mono">.lua</span> y notas Markdown.</p></div>
          <div className="spacer" />
          <button className="btn btn-primary" onClick={() => setAdding(true)} disabled={!backend || backend.kind === 'none'}><FolderPlus />Añadir proyecto</button>
        </div>
        {actionError != null && <div className="card" style={{ marginBottom: 14 }}><ErrorState error={actionError} /></div>}
        <div className="card">
          {q.status === 'loading' && !q.data ? <Skeleton rows={5} />
            : q.status === 'error' && !q.data ? <ErrorState error={q.error} onRetry={q.reload} what="los proyectos" />
              : q.data?.length ? (
                <div className="list">
                  {q.data.map(p => {
                    const pr = progress[p.id];
                    return (
                      <div key={p.id} className="row">
                        <FolderGit2 size={16} style={{ color: 'var(--violet)', flexShrink: 0 }} />
                        <div className="grow">
                          <span className="title">{p.name}</span>
                          <span className="sub mono">{p.root}</span>
                          {pr && pr.done < pr.total && (
                            <div className="progress" style={{ marginTop: 6 }} role="progressbar" aria-valuenow={pr.done} aria-valuemax={pr.total}>
                              <div style={{ width: `${(100 * pr.done) / Math.max(1, pr.total)}%` }} />
                            </div>
                          )}
                        </div>
                        <span className="muted" style={{ fontSize: 11.5 }}>creado {relativeTime(p.created_at)}</span>
                        <IndexBadge project={p} />
                        <button className="btn btn-sm btn-ghost" title="Ver en Black Hole" onClick={() => { setProject(p.id); go('blackhole'); }}><Orbit />Universo</button>
                        <button className="btn btn-sm btn-ghost icon-btn" title="Reindexar" aria-label={`Reindexar ${p.name}`} onClick={() => void reindex(p)}><RefreshCw /></button>
                        <button className="btn btn-sm btn-ghost icon-btn" title="Quitar del registro" aria-label={`Quitar ${p.name}`} onClick={() => setRemoving(p)}><Trash2 /></button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <EmptyState icon={<FolderGit2 />} title="Aún no hay proyectos"
                  actions={<button className="btn btn-primary btn-sm" onClick={() => setAdding(true)}><FolderPlus />Añadir proyecto</button>}>
                  Añade una carpeta de tu juego de Roblox para indexar módulos, funciones y requires.
                </EmptyState>
              )}
        </div>
      </div>
      {adding && <AddProjectDialog onClose={() => setAdding(false)} />}
      {removing && <RemoveDialog project={removing} onClose={() => setRemoving(null)} />}
    </div>
  );
}
