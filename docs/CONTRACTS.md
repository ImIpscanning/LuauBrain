# Contratos preliminares (acordar en F0)

DTO compartidos y versionados, IDs estables, timestamps UTC, errores tipados y `schema_version`. Rust mantiene validación; la GUI usa tipos generados o verificados por CI. Los paths enviados son relativos a un root autorizado y nunca permiten escape. Lista paginada con cursor opaco, límite por defecto 20, máximo configurable y presupuesto de texto/token aproximado. Ningún resultado incluye secretos excluidos.

- Project: id, name, root (solo UI autorizada), created_at, index_state.
- Memory: id, project_id, kind, title, body, tags, source_refs, created_at, updated_at, revision, state.
- CodeSymbol: id, project_id, relative_path, symbol, kind, start_line, end_line, hash.
- GraphNode: id, project_id, kind, label, weight; GraphEdge: source, target, kind, provenance, confidence.
- SearchHit: entity_id, kind, title, excerpt, source_ref, score, updated_at.

Comandos Tauri propuestos: `list_projects`, `add_project`, `index_project`, `search`, `get_memory`, `save_memory`, `delete_memory`, `get_graph`, `read_project_file`, `save_project_file`, `get_mcp_status`, `export_backup`. Eventos: `index_progress`, `project_changed`, `memory_changed`. No reportar conectado sin handshake/actividad verificable; distinguir registrado, activo y estado desconocido.

MCP STDIO: `memory_store(project_id, kind, title, body, tags, source_refs)`, `memory_search(project_id, query, limit, cursor)`, `memory_get(project_id, id)`, `memory_update(project_id, id, expected_revision, patch)`, `memory_delete(project_id, id, confirm)`, `code_search(project_id, query, limit)`, `code_index(project_id)`, `code_dependencies(project_id, symbol_id)`, `project_context(project_id, query, budget)`, `session_summary(project_id, summary, source_refs)`, `graph_query(project_id, focus_id, depth, limit)`, `error_recall(project_id, query, limit)`. No herramientas de shell. Nombres y campos preliminares: revisar con ambos agentes antes de generar bindings.
