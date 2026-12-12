import { isTauri } from '@tauri-apps/api/core';
import { BackendError, type Backend } from './backend';
import { createTauriBackend } from './tauri';

declare const __LB_FIXTURES__: boolean;

/** Used outside Tauri without fixtures (e.g. `vite preview`): every call fails honestly. */
export function createUnavailableBackend(): Backend {
  const fail = (name: string) => () =>
    Promise.reject(new BackendError('backend_unavailable', 'El núcleo Rust no está disponible fuera de la app de escritorio.', name));
  return {
    kind: 'none',
    listProjects: fail('list_projects'),
    addProject: fail('add_project'),
    createManagedProject: fail('create_managed_project'),
    createProjectFile: fail('create_project_file'),
    deleteProjectFile: fail('delete_project_file'),
    removeProject: fail('remove_project'),
    indexProject: fail('index_project'),
    search: fail('search'),
    getMemory: fail('get_memory'),
    listMemories: fail('list_memories'),
    saveMemory: fail('save_memory'),
    deleteMemory: fail('delete_memory'),
    getGraph: fail('get_graph'),
    listProjectFiles: fail('list_project_files'),
    readProjectFile: fail('read_project_file'),
    checkLuau: fail('luau_diagnostics'),
    saveProjectFile: fail('save_project_file'),
    getMcpStatus: fail('get_mcp_status'),
    listMcpClients: fail('list_mcp_clients'),
    setMcpServer: fail('set_mcp_server'),
    removeMcpServer: fail('remove_mcp_server'),
    connectLuauBrain: fail('connect_luaubrain'),
    getStats: fail('get_stats'),
    exportBackup: fail('export_backup'),
    subscribe: () => () => undefined,
  };
}

export async function createBackend(): Promise<Backend> {
  if (isTauri()) return createTauriBackend();
  if (__LB_FIXTURES__) {
    const { createFixtureBackend } = await import('./fixtures');
    return createFixtureBackend();
  }
  return createUnavailableBackend();
}

export * from './backend';
export type * from './contracts';
