import { useCallback, useEffect, useRef, useState } from 'react';
import type { Backend } from '../api/backend';
import { normalizeError, type BackendError } from '../api/backend';
import { useApp } from '../state/app';

export type QueryState<T> =
  | { status: 'loading'; data?: T; error?: undefined }
  | { status: 'ok'; data: T; error?: undefined }
  | { status: 'error'; data?: T; error: BackendError };

interface Result<T> { key: string; data?: T; error?: BackendError }

/**
 * Small async loader bound to the backend. Refetches when `deps` change (they must be JSON-serialisable
 * primitives) and on backend change events. Keeps the previous data while reloading.
 */
export function useQuery<T>(fn: (backend: Backend) => Promise<T>, deps: unknown[]): QueryState<T> & { reload(): void } {
  const backend = useApp(s => s.backend);
  const revision = useApp(s => s.revision);
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState<Result<T> | null>(null);
  const fnRef = useRef(fn);
  useEffect(() => { fnRef.current = fn; });
  const key = JSON.stringify([backend?.kind ?? null, revision, tick, deps]);

  useEffect(() => {
    if (!backend) return;
    let alive = true;
    fnRef.current(backend).then(
      data => { if (alive) setResult({ key, data }); },
      error => { if (alive) setResult(prev => ({ key, data: prev?.data, error: normalizeError(error) })); },
    );
    return () => { alive = false; };
  }, [backend, key]);

  const reload = useCallback(() => setTick(t => t + 1), []);
  const fresh = result?.key === key;
  const state: QueryState<T> = !fresh || !result
    ? { status: 'loading', data: result?.data }
    : result.error ? { status: 'error', data: result.data, error: result.error } : { status: 'ok', data: result.data as T };
  return { ...state, reload };
}

export function formatBytes(n: number): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
}

const rtf = typeof Intl !== 'undefined' ? new Intl.RelativeTimeFormat('es', { numeric: 'auto' }) : null;
export function relativeTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '—';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '—';
  const s = Math.round((t - now) / 1000);
  const abs = Math.abs(s);
  if (!rtf) return new Date(t).toLocaleString();
  if (abs < 60) return rtf.format(s, 'second');
  if (abs < 3600) return rtf.format(Math.round(s / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(s / 3600), 'hour');
  return rtf.format(Math.round(s / 86400), 'day');
}
