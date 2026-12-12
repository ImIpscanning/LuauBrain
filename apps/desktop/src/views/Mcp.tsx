import { Check, Copy, Plug, RefreshCw, Wrench } from 'lucide-react';
import { useState } from 'react';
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

function CopyBlock({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="codeblock">
      <code>{text}</code>
      <button className="btn btn-ghost btn-sm icon-btn" aria-label="Copiar" title="Copiar"
        onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }}>
        {done ? <Check /> : <Copy />}
      </button>
    </div>
  );
}

export function McpView() {
  const q = useQuery(b => b.getMcpStatus(), []);
  const s = q.data;
  const exe = s?.executable_path;
  const command = exe ? `claude mcp add --scope user luaubrain -- "${exe}"` : null;

  return (
    <div className="page">
      <div className="page-narrow">
        <div className="page-head">
          <div><h2>Conexión MCP</h2><p>Integración local por STDIO con Claude Code. El estado lo verifica el núcleo Rust.</p></div>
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
                      <dt>Registro</dt><dd>{s.registered === null ? 'No comprobado' : s.registered ? 'Registrado en Claude Code' : 'No registrado'}</dd>
                      <dt>Última actividad</dt><dd>{s.last_activity_at ? `${relativeTime(s.last_activity_at)} (${new Date(s.last_activity_at).toLocaleString()})` : 'Sin actividad verificada'}</dd>
                      <dt>Ejecutable</dt><dd className="mono">{exe ?? 'No encontrado'}</dd>
                      <dt>Evidencia</dt><dd>{s.evidence ?? '—'}</dd>
                      {s.error && <><dt>Error</dt><dd style={{ color: 'var(--danger)' }}>{s.error}</dd></>}
                    </dl>
                  </div>
                </div>
                <div className="card">
                  <div className="card-head"><h3>Instalación en Claude Code</h3></div>
                  <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {command ? <>
                      <p className="muted" style={{ margin: 0 }}>Ejecuta en PowerShell. Verifica antes la sintaxis con <code className="mono">claude mcp add --help</code>.</p>
                      <CopyBlock text={command} />
                      <p className="muted" style={{ margin: 0 }}>Después comprueba con:</p>
                      <CopyBlock text="claude mcp list" />
                    </> : <p className="muted" style={{ margin: 0 }}>El comando de instalación aparecerá cuando el núcleo localice el ejecutable <code className="mono">luaubrain-mcp.exe</code>.</p>}
                  </div>
                </div>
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
