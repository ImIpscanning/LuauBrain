import { Search as SearchIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { EmptyState, ErrorState, Segmented, Skeleton } from '../components/ui';
import { colorOf, familyOf } from '../graph/palette';
import { relativeTime, useQuery } from '../lib/useQuery';
import { useApp } from '../state/app';

const SCOPES = [
  { value: 'all', label: 'Todo' },
  { value: 'memory', label: 'Memoria' },
  { value: 'code', label: 'Código guardado' },
  { value: 'doc', label: 'Docs' },
] as const;
type Scope = (typeof SCOPES)[number]['value'];
const SCOPE_KINDS: Record<Scope, string[] | undefined> = {
  all: undefined,
  memory: ['decision', 'architecture', 'solution', 'error', 'snippet', 'preference', 'session', 'task', 'concept', 'procedure'],
  code: ['code', 'module', 'function', 'snippet'],
  doc: ['documentation', 'architecture', 'concept'],
};

export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export function openHit(go: ReturnType<typeof useApp.getState>['go'], kind: string, id: string) {
  if (familyOf(kind) === 'memory' || kind === 'solution' || kind === 'bug' || kind === 'error') go('memory', id);
  else go('blackhole', id);
}

export function SearchView() {
  const projectId = useApp(s => s.projectId);
  const go = useApp(s => s.go);
  const [text, setText] = useState('');
  const [scope, setScope] = useState<Scope>('all');
  const query = useDebounced(text.trim(), 200);
  const q = useQuery(b => (query ? b.search({ query, projectId, kinds: SCOPE_KINDS[scope], limit: 50 }) : Promise.resolve(null)), [query, projectId, scope]);

  return (
    <div className="page">
      <div className="page-narrow">
        <div className="page-head"><div><h2>Búsqueda</h2><p>Búsqueda léxica (FTS5) y por símbolos en el núcleo Rust.</p></div></div>
        <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <SearchIcon size={15} style={{ position: 'absolute', left: 10, top: 8, color: 'var(--text-2)' }} />
            <input className="input" style={{ width: '100%', paddingLeft: 32, height: 32 }} autoFocus placeholder="require, RemoteEvent, decisión sobre DataStore…"
              aria-label="Consulta" value={text} onChange={e => setText(e.target.value)} />
          </div>
          <Segmented label="Ámbito" value={scope} onChange={setScope} options={SCOPES.map(s => ({ value: s.value, label: s.label }))} />
        </div>
        <div className="card">
          {!query ? <EmptyState icon={<SearchIcon />} title="Escribe para buscar">Los resultados incluyen memorias, símbolos y documentación de los proyectos indexados.</EmptyState>
            : q.status === 'loading' && !q.data ? <Skeleton rows={6} />
              : q.status === 'error' ? <ErrorState error={q.error} onRetry={q.reload} what="la búsqueda" />
                : q.data && q.data.items.length ? (
                  <div className="list" role="list">
                    {q.data.items.map(hit => (
                      <div key={hit.entity_id} role="listitem" className="row interactive" onClick={() => openHit(go, hit.kind, hit.entity_id)}>
                        <span className="kind-dot" style={{ color: colorOf(hit.kind) }} />
                        <div className="grow">
                          <span className="title">{hit.title}</span>
                          {hit.excerpt && <span className="sub selectable">{hit.excerpt}</span>}
                          <span className="sub mono">{hit.source_ref}</span>
                        </div>
                        <span className="muted" style={{ fontSize: 11 }}>{hit.kind}</span>
                        <span className="muted" style={{ fontSize: 11, width: 90, textAlign: 'right' }}>{relativeTime(hit.updated_at)}</span>
                      </div>
                    ))}
                  </div>
                ) : <EmptyState icon={<SearchIcon />} title="Sin resultados">No hay coincidencias para «{query}».</EmptyState>}
        </div>
      </div>
    </div>
  );
}
