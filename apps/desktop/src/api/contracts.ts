// DTOs mirrored from docs/CONTRACTS.md (preliminary, F0). Rust owns validation; once Codex publishes
// generated bindings (ts-rs / specta) this file is replaced by them and CI checks they match.
// Fields marked "PROPOSED" are not in CONTRACTS.md yet: see docs/frontend/CONTRACT-PROPOSALS.md.

export const SCHEMA_VERSION = 1;

/** RFC 3339 UTC timestamp string, as sent by Rust. */
export type Timestamp = string;
export type Id = string;

export type IndexState = 'pending' | 'indexing' | 'ready' | 'error' | (string & {});

export interface Project {
  id: Id;
  name: string;
  /** Absolute root, only for authorised UI display. */
  root: string;
  created_at: Timestamp;
  index_state: IndexState;
}

export type MemoryKind =
  | 'decision' | 'architecture' | 'snippet' | 'bug' | 'solution' | 'preference' | 'session' | 'todo' | 'note'
  | (string & {});
export type MemoryState = 'active' | 'archived' | (string & {});

export interface Memory {
  id: Id;
  project_id: Id;
  kind: MemoryKind;
  title: string;
  body: string;
  tags: string[];
  source_refs: string[];
  created_at: Timestamp;
  updated_at: Timestamp;
  revision: number;
  state: MemoryState;
}

export interface CodeSymbol {
  id: Id;
  project_id: Id;
  relative_path: string;
  symbol: string;
  kind: string;
  start_line: number;
  end_line: number;
  hash: string;
}

export type GraphNodeKind =
  | 'script' | 'module' | 'function' | 'symbol' | 'note' | 'doc' | 'memory' | 'decision' | 'solution' | 'error'
  | (string & {});

export interface GraphNode {
  id: Id;
  project_id: Id;
  kind: GraphNodeKind;
  label: string;
  weight: number;
  /** RFC3339: memory creation or the script's last modification. */
  created_at?: string;
  /** Syntax errors in the script. */
  errors?: number;
  /** Other functions with the same body. */
  duplicates?: number;
}

export interface GraphEdge {
  source: Id;
  target: Id;
  kind: string;
  /** e.g. "ast", "require", "heuristic", "user". */
  provenance: string;
  /** 0..1. Heuristic links are drawn fainter. */
  confidence: number;
}

export interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** PROPOSED: true when the backend capped the subgraph. */
  truncated?: boolean;
}

export interface SearchHit {
  entity_id: Id;
  kind: string;
  title: string;
  excerpt: string;
  source_ref: string;
  score: number;
  updated_at: Timestamp;
}

export interface Page<T> {
  items: T[];
  /** Opaque cursor; null when there are no more pages. */
  next_cursor: string | null;
}

/**
 * MCP status. CONTRACTS.md: "No reportar conectado sin handshake/actividad verificable; distinguir registrado,
 * activo y estado desconocido." The UI never derives "active" itself: it shows what Rust reports.
 * PROPOSED shape.
 */
export type McpState = 'unknown' | 'not_installed' | 'registered' | 'active' | 'disconnected';
/** An MCP client config on this PC (Claude Desktop / Claude Code) and its `mcpServers` entries. */
export interface McpServerEntry { command?: string; args?: string[]; url?: string; type?: string; env?: Record<string, string> }
export interface McpClient {
  id: 'claude_desktop' | 'claude_code';
  label: string;
  config_path: string;
  exists: boolean;
  servers: Record<string, McpServerEntry>;
  /** Set when the file exists but is not valid JSON; it is never overwritten then. */
  error: string | null;
}

export interface McpStatus {
  state: McpState;
  executable_path: string | null;
  /** Whether `claude mcp list` (or the user config file) shows a luaubrain entry. null = not checked. */
  registered: boolean | null;
  /** Last verified handshake or tool call seen by the MCP process, UTC. */
  last_activity_at: Timestamp | null;
  tools: string[];
  /** Human-readable evidence for the state, e.g. "tool call memory_search at …". */
  evidence: string | null;
  error: string | null;
}

export interface FileContent {
  relative_path: string;
  content: string;
  /** Content hash used for optimistic concurrency on save (external-change detection). */
  hash: string;
  symbols?: { name: string; kind: string; start_line: number; end_line: number }[];
}

/** PROPOSED: aggregated counters for the dashboard, computed by Rust from the DB. */
export interface Stats {
  projects: number;
  luau_files: number;
  memories: number;
  symbols: number;
  solutions: number;
  storage_bytes: number;
}

export interface IndexProgress {
  project_id: Id;
  done: number;
  total: number;
  current_path: string | null;
}

/** Typed error from Rust commands. */
export interface BackendErrorPayload {
  code: string;
  message: string;
}
