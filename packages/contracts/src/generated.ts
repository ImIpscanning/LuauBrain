/* Generated from brain-core; run npm run contracts. Do not edit. */

export type MemoryKind =
  | "code"
  | "snippet"
  | "function"
  | "module"
  | "architecture"
  | "decision"
  | "error"
  | "solution"
  | "preference"
  | "documentation"
  | "task"
  | "session"
  | "concept"
  | "procedure";
export type MemoryState = "active" | "archived";

export interface Contracts {
  list_request: ListRequest;
  memory: Memory;
  memory_key: MemoryKey;
  memory_page: Page;
  memory_update: MemoryUpdate;
  project: Project;
  search_page: Page2;
  search_request: SearchRequest;
  store_memory: StoreMemory;
}
export interface ListRequest {
  cursor?: string | null;
  include_archived?: boolean;
  limit?: number;
  project_id: string;
}
export interface Memory {
  body: string;
  created_at: string;
  id: string;
  kind: MemoryKind;
  project_id: string;
  revision: number;
  source_refs: string[];
  state: MemoryState;
  tags: string[];
  title: string;
  updated_at: string;
}
export interface MemoryKey {
  id: string;
  project_id: string;
}
export interface Page {
  items: Memory[];
  next_cursor?: string | null;
  schema_version: number;
}
export interface MemoryUpdate {
  expected_revision: number;
  id: string;
  memory: StoreMemory;
}
export interface StoreMemory {
  body: string;
  kind: MemoryKind;
  project_id: string;
  source_refs?: string[];
  tags?: string[];
  title: string;
}
export interface Project {
  created_at: string;
  id: string;
  name: string;
  root: string;
}
export interface Page2 {
  items: SearchHit[];
  next_cursor?: string | null;
  schema_version: number;
}
export interface SearchHit {
  memory: Memory;
  score: number;
}
export interface SearchRequest {
  cursor?: string | null;
  kind?: MemoryKind | null;
  limit?: number;
  project_id: string;
  query: string;
}
