# Propuestas de contrato desde el frontend (para revisión de Codex)

No se ha modificado `docs/CONTRACTS.md`. Estas son las necesidades de la UI implementada en `feat/claude-frontend`.
La UI ya funciona sin ellas (muestra "Pendiente en el backend" con el nombre del comando) y se activa sola cuando existan.
Tipos TS de referencia: `apps/desktop/src/api/contracts.ts` y `backend.ts`.

## Convenciones asumidas (confirmar)
- Argumentos de comandos Tauri en camelCase desde JS (`projectId`), parámetros snake_case en Rust (comportamiento por defecto de Tauri 2).
- Errores: `Err` serializado como `{ code: string, message: string }`. Códigos que la UI distingue: `not_found`, `conflict` (revisión/hash), `invalid_path`, `internal`.
- Timestamps RFC 3339 UTC en string.
- Paginación `{ items, next_cursor }`.
- **Los `GraphNode.id` de memorias deben ser iguales a `Memory.id`** para poder saltar entre Memory y Black Hole.

## Firmas de comandos existentes (propuesta de argumentos)
| Comando | Args | Retorno |
|---|---|---|
| `list_projects` | — | `Project[]` |
| `add_project` | `name, root` | `Project` |
| `index_project` | `projectId` | `()` (progreso por evento `index_progress`) |
| `search` | `query, projectId?, kinds?, limit, cursor?` | `Page<SearchHit>` |
| `get_memory` | `projectId, id` | `Memory` |
| `save_memory` | `input: { id?, projectId, kind, title, body, tags, sourceRefs, expectedRevision?, state? }` | `Memory` |
| `delete_memory` | `projectId, id, confirm` | `()` |
| `get_graph` | `projectId?, focusId?, depth, limit` | `{ nodes, edges, truncated? }` |
| `read_project_file` | `projectId, relativePath` | `{ relative_path, content, hash }` |
| `save_project_file` | `projectId, relativePath, content, expectedHash` | `{ relative_path, content, hash }` / `conflict` |
| `get_mcp_status` | — | `McpStatus` (abajo) |
| `export_backup` | — | `{ path }` |

## Nuevos (propuestos)
1. `list_memories(projectId?, kind?, state?, limit, cursor?) -> Page<Memory>` — Memory Center y actividad reciente, ordenado por `updated_at desc`.
2. `get_stats() -> { projects, luau_files, memories, symbols, solutions, storage_bytes }` — dashboard; contadores calculados en SQLite.
3. `remove_project(projectId)` — borra registro e índice; **nunca** toca archivos del usuario.
4. `save_memory.input.state` — `'active' | 'archived'` para archivar/restaurar con `expectedRevision`.
5. `get_graph.truncated` — indica que el núcleo recortó el subgrafo.
6. `McpStatus`:
   ```ts
   { state: 'unknown'|'not_installed'|'registered'|'active'|'disconnected',
     executable_path: string|null, registered: boolean|null, last_activity_at: string|null,
     tools: string[], evidence: string|null, error: string|null }
   ```
   `active` solo con handshake/llamada verificada (p. ej. registro de actividad escrito por `luaubrain-mcp` en la DB compartida).

## Eventos
`index_progress { project_id, done, total, current_path }`, `project_changed { project_id }`, `memory_changed { project_id, id }`.
