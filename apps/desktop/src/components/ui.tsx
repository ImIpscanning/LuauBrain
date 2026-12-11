import { AlertTriangle, Plug, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { BackendError } from '../api/backend';

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}

export function Badge({ tone, children, dot }: { tone?: 'ok' | 'warn' | 'danger' | 'info' | 'violet'; children: ReactNode; dot?: boolean }) {
  return <span className="badge" data-tone={tone}>{dot && <span className="dot" />}{children}</span>;
}

export function EmptyState({ icon, title, children, actions }: { icon: ReactNode; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="state">
      <div className="state-icon">{icon}</div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

/** Explains *why* data is missing. Distinguishes "backend not there yet" from real failures. */
export function ErrorState({ error, onRetry, what }: { error: unknown; onRetry?: () => void; what?: string }) {
  const e = error instanceof BackendError ? error : null;
  if (e?.code === 'backend_unavailable') {
    return (
      <EmptyState icon={<Plug />} title="Núcleo Rust no conectado">
        Esta vista lee datos reales del núcleo de LuauBrain. Ábrela desde la aplicación de escritorio (Tauri).
      </EmptyState>
    );
  }
  if (e?.code === 'not_implemented') {
    return (
      <EmptyState icon={<Plug />} title="Pendiente en el backend"
        actions={onRetry && <button className="btn btn-sm" onClick={onRetry}><RefreshCw />Reintentar</button>}>
        El comando <code>{e.command ?? '?'}</code> aún no existe en el núcleo Rust{what ? ` (${what})` : ''}. La vista se activará cuando esté disponible.
      </EmptyState>
    );
  }
  return (
    <div className="state" data-tone="error" role="alert">
      <div className="state-icon"><AlertTriangle /></div>
      <h3>No se pudo cargar{what ? ` ${what}` : ''}</h3>
      <p className="selectable">{e ? `${e.code}: ${e.message}` : String((error as Error)?.message ?? error)}</p>
      {onRetry && <div className="actions"><button className="btn btn-sm" onClick={onRetry}><RefreshCw />Reintentar</button></div>}
    </div>
  );
}

export function Skeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14 }} aria-busy="true" aria-label="Cargando">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton" style={{ height: 14, width: `${90 - i * 12}%` }} />)}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange(v: boolean): void; label: string }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" onClick={() => onChange(!checked)} />;
}

export function Segmented<T extends string | number>({ value, options, onChange, label }: {
  value: T; options: { value: NoInfer<T>; label: string }[]; onChange(v: NoInfer<T>): void; label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(o => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}
