import { Link2, Plug, Plus, RefreshCw, Trash2, Wrench } from 'lucide-react';
import { useState } from 'react';
import type { McpClient } from '../api/contracts';
import { useApp } from '../state/app';
import type { McpState, McpStatus } from '../api/contracts';
import { Badge, EmptyState, ErrorState, Skeleton } from '../components/ui';
import { relativeTime, useQuery } from '../lib/useQuery';

export const MCP_LABELS: Record<McpState, { label: string; tone?: 'ok' | 'info' | 'danger'; help: string }> = {
  active: { label: 'Activo', tone: 'ok', help: 'Hay actividad MCP verificada reciente (handshake o llamada a herramienta).' },
  registered: { label: 'Registrado', tone: 'info', help: 'LuauBrain figura en la configuración de Claude Code, pero no hay actividad verificada reciente.' },
  disconnected: { label: 'Desconectado', tone: 'danger', help: 'Registrado, pero la última comprobación falló o el ejecutable no responde.' },
  not_installed: { label: 'No instalado', tone: 'danger', help: 'No se encontró el ejecutable luaubrain-mcp.' },
  unknown: { label: 'Desconocido', help: 'No hay evidencia suficiente para afirmar ningún estado.' },
};

/** Maps a reported status to a label. Unknown/unsupported values never become "active". */
export function mcpLabel(state: string | null | undefined) {
  return MCP_LABELS[(state && state in MCP_LABELS ? state : 'unknown') as McpState];
}

export function McpBadge({ state }: { state: McpStatus['state'] }) {
  const l = mcpLabel(state);
  return <Badge tone={l.tone} dot>{l.label}</Badge>;
}

/** Claude Desktop / Claude Code configs on this PC: connect LuauBrain and manage other MCP servers. */
function McpClients({ onChange }: { onChange(): void }) {
  const backend = useApp(st => st.backend);
  const q = useQuery(b => b.listMcpClients(), []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [draft, setDraft] = useState({ client: 'claude_desktop' as McpClient['id'], name: '', command: '', args: '' });
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); q.reload(); onChange(); } catch (e) { setError(e); } finally { setBusy(false); }
  };
  if (q.status === 'error' && !q.data) return <div className="card"><ErrorState error={q.error} onRetry={q.reload} what="los clientes MCP" /></div>;
  if (!q.data) return <div className="card"><Skeleton /></div>;
  const add = () => run(() => backend!.setMcpServer(draft.client, draft.name.trim(), {
    command: draft.command.trim(), args: draft.args.split('\n').map(a => a.trim()).filter(Boolean),
  }).then(() => setDraft(d => ({ ...d, name: '', command: '', args: '' }))));
  return (
    <>
      {q.data.map(c => {
        const names = Object.keys(c.servers);
        const connected = names.includes('luaubrain');
        return (
          <div key={c.id} className="card">
            <div className="card-head">
              <h3>{c.label}</h3><div style={{ flex: 1 }} />
              {connected ? <Badge tone="info" dot>LuauBrain registrado</Badge> : <Badge dot>No registrado</Badge>}
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p className="muted mono" style={{ margin: 0, fontSize: 12 }}>{c.config_path}{c.exists ? '' : ' (se creará)'}</p>
              {c.error ? <p style={{ margin: 0, color: 'var(--danger)' }}>{c.error}</p> : (
                <div><button className="btn btn-primary btn-sm" disabled={busy} onClick={() => run(() => backend!.connectLuauBrain(c.id))}>
                  <Link2 />{connected ? 'Actualizar LuauBrain' : 'Conectar LuauBrain'}</button></div>
              )}
              {names.length > 0 && (
                <div className="list">{Object.entries(c.servers).map(([n, srv]) => (
                  <div key={n} className="row">
                    <span className="mono" style={{ minWidth: 120 }}>{n}</span>
                    <span className="muted mono grow" style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {srv.command ?? srv.url} {(srv.args ?? []).join(' ')}</span>
                    <button className="btn btn-ghost btn-sm" aria-label={`Quitar ${n}`} title="Quitar" disabled={busy}
                      onClick={() => window.confirm(`¿Quitar el servidor MCP «${n}» de ${c.label}?`) && run(() => backend!.removeMcpServer(c.id, n))}><Trash2 /></button>
                  </div>
                ))}</div>
              )}
            </div>
          </div>
        );
      })}
      <div className="card">
        <div className="card-head"><Plus size={15} /><h3>Añadir otro servidor MCP</h3></div>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label className="field">Cliente
            <select className="select" value={draft.client} onChange={e => setDraft(d => ({ ...d, client: e.target.value as McpClient['id'] }))}>
              {q.data.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select></label>
          <label className="field">Nombre<input className="input" value={draft.name} placeholder="p. ej. filesystem" onChange={e => setDraft(d => ({ ...d, name: e.target.value }))} /></label>
          <label className="field">Comando<input className="input mono" value={draft.command} placeholder="p. ej. npx" onChange={e => setDraft(d => ({ ...d, command: e.target.value }))} /></label>
          <label className="field">Argumentos (uno por línea)<textarea className="textarea mono" rows={3} value={draft.args} onChange={e => setDraft(d => ({ ...d, args: e.target.value }))} /></label>
          <div><button className="btn btn-primary btn-sm" disabled={busy || !draft.name.trim() || !draft.command.trim()} onClick={add}><Plus />Añadir</button></div>
          <p className="muted" style={{ margin: 0 }}>Reinicia Claude Desktop o Claude Code para que cargue los cambios. Antes del primer cambio se guarda una copia <code className="mono">.luaubrain.bak</code> del archivo.</p>
          {error != null && <ErrorState error={error} what="la configuración MCP" />}
        </div>
      </div>
    </>
  );
}

export function McpView() {
  const q = useQuery(b => b.getMcpStatus(), []);
  const s = q.data;
  const exe = s?.executable_path;

  return (
    <div className="page">
      <div className="page-narrow">
        <div className="page-head">
          <div><h2>Conexión MCP</h2><p>Servidor MCP local dentro de LuauBrain.exe (STDIO, sin red), para Claude Desktop y Claude Code.</p></div>
          <div className="spacer" />
          <button className="btn" onClick={q.reload} disabled={q.status === 'loading'}><RefreshCw />Comprobar</button>
        </div>
        {q.status === 'loading' && !s ? <div className="card"><Skeleton /></div>
          : q.status === 'error' && !s ? <div className="card"><ErrorState error={q.error} onRetry={q.reload} what="el estado MCP" /></div>
            : s && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="card">
                  <div className="mcp-state">
                    <div className="mcp-orb" data-state={s.state in MCP_LABELS ? s.state : 'unknown'}><Plug size={18} /></div>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><strong style={{ fontSize: 15 }}>{mcpLabel(s.state).label}</strong><McpBadge state={s.state} /></div>
                      <div className="muted" style={{ marginTop: 3 }}>{mcpLabel(s.state).help}</div>
                    </div>
                  </div>
                  <div className="card-body" style={{ borderTop: '1px solid var(--line)' }}>
                    <dl className="kv">
                      <dt>Registro</dt><dd>{s.registered === null ? 'No comprobado' : s.registered ? 'Registrado en Claude Desktop o Claude Code' : 'No registrado'}</dd>
                      <dt>Última actividad</dt><dd>{s.last_activity_at ? `${relativeTime(s.last_activity_at)} (${new Date(s.last_activity_at).toLocaleString()})` : 'Sin actividad verificada'}</dd>
                      <dt>Ejecutable</dt><dd className="mono">{exe ?? 'No encontrado'}</dd>
                      <dt>Evidencia</dt><dd>{s.evidence ?? '—'}</dd>
                      {s.error && <><dt>Error</dt><dd style={{ color: 'var(--danger)' }}>{s.error}</dd></>}
                    </dl>
                  </div>
                </div>
                <McpClients onChange={q.reload} />
                <div className="card">
                  <div className="card-head"><Wrench size={15} /><h3>Herramientas expuestas</h3><div style={{ flex: 1 }} /><span className="muted">{s.tools.length}</span></div>
                  {s.tools.length ? (
                    <div className="list">{s.tools.map(t => <div key={t} className="row"><span className="mono">{t}</span></div>)}</div>
                  ) : <EmptyState icon={<Wrench />} title="Sin herramientas reportadas">El núcleo no ha informado de herramientas MCP disponibles.</EmptyState>}
                </div>
              </div>
            )}
      </div>
    </div>
  );
}
