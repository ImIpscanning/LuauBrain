import { describe, expect, it } from 'vitest';
import { BackendError, isNotImplemented, normalizeError } from './backend';
import { createUnavailableBackend } from './index';
import { mcpLabel } from '../views/Mcp';

describe('normalizeError', () => {
  it('keeps typed Rust errors', () => {
    const e = normalizeError({ code: 'conflict', message: 'revision 3 != 2' }, 'save_memory');
    expect(e).toBeInstanceOf(BackendError);
    expect(e.code).toBe('conflict');
  });
  it('detects missing Tauri commands', () => {
    expect(normalizeError('command get_stats not found', 'get_stats').code).toBe('not_implemented');
  });
});

describe('unavailable backend', () => {
  it('rejects honestly instead of returning empty data', async () => {
    const b = createUnavailableBackend();
    expect(b.kind).toBe('none');
    await expect(b.listProjects()).rejects.toSatisfy(isNotImplemented);
    await expect(b.getMcpStatus()).rejects.toMatchObject({ code: 'backend_unavailable' });
  });
});

describe('MCP status labels', () => {
  it('never shows an unrecognised state as active', () => {
    expect(mcpLabel('active').label).toBe('Activo');
    expect(mcpLabel('connected').label).toBe('Desconocido');
    expect(mcpLabel(null).label).toBe('Desconocido');
    expect(mcpLabel('registered').label).toBe('Registrado');
  });
});
