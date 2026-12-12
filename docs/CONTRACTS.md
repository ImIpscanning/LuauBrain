# LuauBrain contracts v1

Proposal published in issue #1; implementation is on `feat/codex-core`. Claude has not yet reviewed or accepted it. Coordinate changes through that issue and a PR. No frontend branch existed at initial inspection. Later, 6ed5bdc appeared on feat/claude-frontend and was integrated; see issue #3.

## Authoritative DTOs

`brain-core` Rust → `packages/contracts/schema.json` (schemars) → `packages/contracts/src/generated.ts` (json-schema-to-typescript). Run `npm run contracts` in `apps/desktop`. CI checks drift. UUID IDs, UTC RFC3339 dates, snake_case JSON. Tauri top-level invoke arguments use camelCase; nested DTOs retain snake_case.

Memory: `id,project_id,kind,title,body,tags,source_refs,created_at,updated_at,revision,state`. State is `active|archived`; kind enum is generated. Updates replace fields with `{id,expected_revision,memory:StoreMemory}`. Stale writes return `revision_conflict`. Archive/restore also increments revision. History stores previous snapshots. Dedupe includes project/kind/content/sorted tags/provenance. An identical archived memory stays archived; restore explicitly.

Limits: title 1..256 bytes; body <=65536 bytes; <=32 tags each <=64 bytes; <=32 source references each <=512 bytes. Page default 20, range 1..100. List uses an opaque last-UUID cursor, ordered by UUID, not time. Search uses opaque `v1:offset` cursor, offset <=100000, BM25 then ID ordering. Concurrent mutations can move search results between pages. Search returns active memories; query 1..512 bytes, first 32 terms joined with literal AND. No SQL/FTS operators from client text. Lists return full bodies; prefer small pages.

## Implemented Tauri commands

| Command | Invoke arguments | Result |
| --- | --- | --- |
| `list_projects` | `{}` | `Project[]`, first 100 |
| `add_project` | `{name,root}` | Project; explicit authorization in UI |
| `list_memories` | `{request:MemoryViewRequest}` | `Page<Memory>` |
| `search` | `{request:SearchViewRequest}` | `Page<SearchHit>` |
| `get_memory` | `{projectId?:string|null,id}` | Memory |
| `save_memory` | `{request:StoreMemory}` | Memory |
| `update_memory` | `{request:MemoryUpdate}` | Memory |
| `archive_memory` | `{projectId,id,expectedRevision,archived}` | Memory |
| `delete_memory` | `{projectId,id,confirm}` | unit; confirm=true required |
| `index_project` | `{projectId}` | IndexReport |
| `code_search` | `{projectId,query,limit}` | CodeHit[] |
| `get_graph` | `{projectId?:string|null,focusId?:string|null,depth,limit}` | Graph |
| `get_mcp_status` | `{}` | transport=stdio, connection=unknown |
| `export_backup` | `{target?:string|null}` | `{path}`; omitted target creates a new UUID backup under data/backups |
| `get_stats` | `{}` | measured DB counts and DB/WAL bytes |
| `get_change_token` | `{}` | audit/project/code-count token for cross-process refresh |
| `remove_project` | `{projectId}` | unit; deletes LuauBrain rows (memories, index, edges, audit), never files |
| `create_managed_project` | `{name}` | Project; folder `Documents\LuauBrain\proyectos\<name>` created and indexed |
| `list_project_files` | `{projectId}` | `string[]` indexed relative paths |
| `read_project_file` | `{projectId,relativePath}` | FileContent `{relative_path,content,hash,symbols}`; .luau/.lua/.md, <=50 MiB |
| `save_project_file` | `{projectId,relativePath,content,expectedHash}` | FileContent; `conflict` if the file changed on disk; atomic write + reindex |
| `delete_project_file` | `{projectId,relativePath}` | string (new location); moves the file to `<project>/.papelera/` (recoverable, never indexed) and reindexes |
| `create_project_file` | `{projectId,relativePath,content}` | FileContent; never overwrites (`conflict`); names with token/secret/credential or a leading dot are refused |
| `luau_diagnostics` | `{code}` | `LuauDiagnostic[]` syntax errors (full_moon) |
| `list_mcp_clients` / `set_mcp_server` / `remove_mcp_server` / `connect_luaubrain` | see `mcp_clients.rs` | edit Claude Desktop / Claude Code `mcpServers` with a `.luaubrain.bak` copy |

GUI view requests have optional project_id (null means all authorized projects); MemoryViewRequest accepts optional kind/state and SearchViewRequest accepts optional kinds (1..16). MCP requests still require a project. Tauri get_graph without focus returns a bounded overview; optional project filters it. The TS adapter adds graph weight from degree and translates nested search results into display hits. Canonical memory kinds are used, with bug/todo/note aliases only in the adapter.

Errors are `{code,message}`; the adapter translates revision_conflict into UI conflict. GUI mutations emit `memory_changed` with `{project_id,id}`. MCP memory changes are observed through a 5-second change-token poll; no cross-process event bus exists. Open draft revisions are retained across updates; stale saves conflict. Lists paginate at 100. The GUI overview may explicitly span authorized projects; MCP never implicitly widens its project scope. The MCP status object uses the documented frontend shape with state=unknown and no invented handshake evidence. No project-file-save, LSP, diagnostics, index_progress or project_changed API is promised yet.

## Implemented MCP tools (19)

Official rmcp SDK generates tool schemas. Unknown input fields are rejected. Success tool text is JSON `{schema_version:1,untrusted_data:true,data:...}`. Application errors use `isError:true` and `{schema_version:1,error:{code,message}}`. Protocol/schema errors may be JSON-RPC errors from the SDK.

| Tool | Arguments |
| --- | --- |
| memory_store, session_summary | StoreMemory; summary forces kind=session |
| memory_update | MemoryUpdate |
| memory_get, memory_history | `{project_id,id}` |
| memory_search, error_recall, snippet_search, architecture_recall | SearchRequest; recall variants force kind |
| memory_list | ListRequest |
| memory_archive | `{project_id,id,expected_revision,archived}` |
| memory_delete | `{project_id,id,confirm}` |
| code_search | SearchRequest; cursor/kind unsupported and rejected |
| code_index | `{project_id}` |
| code_dependencies | `{project_id,relative_path}`; AST calls, unresolved targets |
| project_list | `{}`; first 100 names/IDs, no root paths |
| project_context | `{project_id,query,budget_chars}`; 256..32768 chars |
| graph_query | `{project_id,focus_id,depth,limit}`; depth 0..3, <=100 nodes/300 edges |
| graph_link | `{project_id,source,target,kind}`; explicit user relation |

MCP process `--project UUID` denies every other project. Without it, all previously registered projects are available. MCP can register a project only through `project_add` when the user asks (absolute folder, or no root = folder owned by LuauBrain) and only when the server is not scoped with `--project`; `code_file_create` writes new files and `code_file_import` copies local files or folders (absolute paths, .luau/.lua/.md only, byte for byte) under the same name rules, never overwriting; `code_file_edit` (unique old_text→new_text replacements, all-or-nothing, hash-checked) and `code_file_write` (atomic replace) change existing files; `code_file_delete` needs `confirm=true` and moves the file to `<project>/.papelera/` (recoverable, never indexed); `project_remove` needs `confirm=true`. MCP cannot execute shell commands, run scripts or choose another DB per call. STDIO only, stderr logs, no listener. Two DB workers maximum; additional calls return `busy`. Long scans are not yet connected to MCP cancellation. CLI watcher supports cancellation and a bounded queue.

## Graph and code

Graph node: `{id,project_id,kind,label}`. Edge: `{source,target,kind,provenance,confidence}`. Current edges are explicit memory relations (`explicit_user`, confidence=1), not inferred script graphs. `truncated` signals limits. The renderer maps IDs to temporary indices and omits unloaded endpoints.

CodeHit: `{relative_path,body,analysis}`; body prefix <=4096 SQLite characters. Analysis includes functions, local functions/variables and type aliases with line ranges. Require refs: `{expression,start_line,provenance:"ast_call_unresolved",resolved_path:null}`. Calls are syntactically observed; runtime targets, shadowed require, Roblox/Rojo resolution remain unresolved. `references_are_inferred` is true when requires exist. No unsupported Script/LocalScript classification is claimed.

Indexer: SHA256, `.gitignore`, hidden/secret/path exclusions, no symlink following, 50 MiB files (memories stay 64KiB), 100000 eligible-file cap. Scans publish a transactional snapshot; cancellation/enumeration errors keep old data. Parse failures or newly sensitive files remove stale entries. No script execution. Code search currently scans project rows with literal substring matching; code FTS/symbol filters remain pending. Optional CLI watcher debounces/coalesces filesystem notifications, queue capacity 32, one scan at a time.
