import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { normalizeError, type Backend, type BackendEvent } from './backend';
import type {
  FileContent, Graph, McpStatus, Memory, Page, Project, SearchHit, Stats,
} from './contracts';

// Tauri 2 maps camelCase argument keys to the Rust snake_case parameters.
async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    throw normalizeError(error, command);
  }
}

const EVENTS: BackendEvent['type'][] = ['index_progress', 'project_changed', 'memory_changed'];

export function createTauriBackend(): Backend {
  return {
    kind: 'tauri',
    listProjects: () => call<Project[]>('list_projects'),
    addProject: (name, root) => call<Project>('add_project', { name, root }),
    removeProject: projectId => call<void>('remove_project', { projectId }),
    indexProject: projectId => call<void>('index_project', { projectId }),
    search: ({ query, projectId = null, kinds, limit = 20, cursor = null }) =>
      call<Page<SearchHit>>('search', { query, projectId, kinds, limit, cursor }),
    getMemory: (projectId, id) => call<Memory>('get_memory', { projectId, id }),
    listMemories: ({ projectId = null, kind = null, state = null, limit = 50, cursor = null }) =>
      call<Page<Memory>>('list_memories', { projectId, kind, state, limit, cursor }),
    saveMemory: input => call<Memory>('save_memory', { input }),
    deleteMemory: (projectId, id, confirm) => call<void>('delete_memory', { projectId, id, confirm }),
    getGraph: ({ projectId = null, focusId = null, depth = 2, limit = 400 }) =>
      call<Graph>('get_graph', { projectId, focusId, depth, limit }),
    readProjectFile: (projectId, relativePath) => call<FileContent>('read_project_file', { projectId, relativePath }),
    saveProjectFile: (projectId, relativePath, content, expectedHash) =>
      call<FileContent>('save_project_file', { projectId, relativePath, content, expectedHash }),
    getMcpStatus: () => call<McpStatus>('get_mcp_status'),
    getStats: () => call<Stats>('get_stats'),
    exportBackup: () => call<{ path: string }>('export_backup'),
    subscribe(handler) {
      const pending: Promise<UnlistenFn>[] = EVENTS.map(type =>
        listen(type, event => handler({ type, payload: event.payload } as BackendEvent)));
      return () => { pending.forEach(p => p.then(unlisten => unlisten()).catch(() => undefined)); };
    },
  };
}
