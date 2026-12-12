// The only door between the UI and the Rust core. Views never call `invoke` directly.
import type {
  FileContent, Graph, Id, IndexProgress, McpStatus, Memory, MemoryKind, Page, Project, SearchHit, Stats, McpClient, McpServerEntry } from './contracts';

export type BackendErrorCode =
  | 'backend_unavailable' // not running inside Tauri and no dev fixtures
  | 'not_implemented' // the Rust command does not exist yet
  | 'conflict' // expected_revision / hash mismatch
  | 'not_found'
  | 'invalid_path'
  | 'internal'
  | (string & {});

export class BackendError extends Error {
  constructor(readonly code: BackendErrorCode, message: string, readonly command?: string) {
    super(message);
    this.name = 'BackendError';
  }
}

export interface SearchParams { query: string; projectId?: Id | null; kinds?: string[]; limit?: number; cursor?: string | null }
export interface GraphParams { projectId?: Id | null; focusId?: Id | null; depth?: number; limit?: number }
export interface MemoryListParams { projectId?: Id | null; kind?: MemoryKind | null; state?: string | null; limit?: number; cursor?: string | null }
export interface SaveMemoryInput {
  id?: Id; projectId: Id; kind: MemoryKind; title: string; body: string; tags: string[]; sourceRefs: string[];
  /** Required when updating: optimistic concurrency. */
  expectedRevision?: number;
  /** PROPOSED: 'archived' / 'active' for archive and restore. Omitted = unchanged. */
  state?: string;
}

export type BackendEvent =
  | { type: 'index_progress'; payload: IndexProgress }
  | { type: 'project_changed'; payload: { project_id: Id } }
  | { type: 'memory_changed'; payload: { project_id: Id; id: Id } };

export interface Backend {
  /** 'tauri' = real Rust core; 'fixtures' = labelled dev data; 'none' = nothing connected. */
  readonly kind: 'tauri' | 'fixtures' | 'none';
  listProjects(): Promise<Project[]>;
  addProject(name: string, root: string): Promise<Project>;
  /** Project whose folder LuauBrain creates and owns (Documents\\LuauBrain\\proyectos). */
  createManagedProject(name: string): Promise<Project>;
  /** New .luau/.lua/.md file inside the project; never overwrites. */
  createProjectFile(projectId: Id, relativePath: string, content: string): Promise<FileContent>;
  /** Moves the file to <project>/.papelera/ (recoverable); returns where it went. */
  deleteProjectFile(projectId: Id, relativePath: string): Promise<string>;
  /** Removes the project and its memories, history and index from LuauBrain. Never deletes user files. */
  removeProject(projectId: Id): Promise<void>;
  indexProject(projectId: Id): Promise<void>;
  search(params: SearchParams): Promise<Page<SearchHit>>;
  getMemory(projectId: Id, id: Id): Promise<Memory>;
  /** PROPOSED */
  listMemories(params: MemoryListParams): Promise<Page<Memory>>;
  saveMemory(input: SaveMemoryInput): Promise<Memory>;
  deleteMemory(projectId: Id, id: Id, confirm: boolean): Promise<void>;
  getGraph(params: GraphParams): Promise<Graph>;
  /** Indexed .luau/.lua/.md files of a project, relative paths. */
  listProjectFiles(projectId: Id): Promise<string[]>;
  readProjectFile(projectId: Id, relativePath: string): Promise<FileContent>;
  /** Syntax diagnostics from the Rust parser (1-based). */
  checkLuau(code: string): Promise<LuauDiagnostic[]>;
  saveProjectFile(projectId: Id, relativePath: string, content: string, expectedHash: string): Promise<FileContent>;
  getMcpStatus(): Promise<McpStatus>;
  listMcpClients(): Promise<McpClient[]>;
  setMcpServer(client: McpClient['id'], name: string, server: McpServerEntry): Promise<void>;
  removeMcpServer(client: McpClient['id'], name: string): Promise<void>;
  /** Registers this LuauBrain.exe (--mcp) in the client's config. */
  connectLuauBrain(client: McpClient['id']): Promise<void>;
  /** PROPOSED */
  getStats(): Promise<Stats>;
  exportBackup(): Promise<{ path: string }>;
  subscribe(handler: (event: BackendEvent) => void): () => void;
}

export function normalizeError(error: unknown, command?: string): BackendError {
  if (error instanceof BackendError) return error;
  if (error && typeof error === 'object' && 'code' in error && 'message' in error) {
    const e = error as { code: unknown; message: unknown };
    return new BackendError(String(e.code), String(e.message), command);
  }
  const message = typeof error === 'string' ? error : error instanceof Error ? error.message : 'Error desconocido';
  // Tauri rejects unknown commands with "command <name> not found".
  if (/command .* not found/i.test(message)) return new BackendError('not_implemented', message, command);
  return new BackendError('internal', message, command);
}

export function isNotImplemented(error: unknown): boolean {
  return error instanceof BackendError && (error.code === 'not_implemented' || error.code === 'backend_unavailable');
}

export interface LuauDiagnostic { message: string; start_line: number; start_column: number; end_line: number; end_column: number }
