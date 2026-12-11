Snapshot of Claude frontend handoff at 6ed5bdc, preserved during integration. Claims below are from that branch; Codex local results are in docs/STATUS.md.

# Estado y coordinación

Estado inicial: únicamente especificación, instrucciones y ZIP de referencia MIT. Ninguna aplicación ni prueba compilada en este paquete.

| Fase | Responsable principal | Estado |
|---|---|---|
| F0 arquitectura y contratos | Codex + Claude | Pendiente |
| F1 memoria y MCP | Codex | Pendiente |
| F2 indexador/editor | Codex + Claude | Pendiente (UI de proyectos lista; editor Monaco en F3 UI) |
| F3 grafo/UI | Claude + Codex revisión | En curso: shell + Black Hole + vistas conectadas a contratos (`feat/claude-frontend`) |
| F4 pruebas y distribución | Codex + Claude | Pendiente |
| F5 extras | Por acordar | Pendiente |

Cada entrega: rama/commit, alcance, contratos tocados, pruebas ejecutadas/resultados, riesgos, próxima tarea y revisión solicitada. Si hay conflictos, resolver en un PR pequeño, no sobrescribir trabajo.

## Entregas

### 2026-12-11 — Claude — `feat/claude-frontend` (frontend F1/F2 UI)
- **Alcance**: `apps/desktop/` (Vite + React 19 + TS). Shell de escritorio (sidebar, topbar con selector de proyecto, status bar, paleta Ctrl+K, atajos, paneles redimensionables), Dashboard, Black Hole (renderer MIT original adaptado: colores por tipo, calidad, límite FPS; filtros, búsqueda, inspector de relaciones, pantalla completa, vista 2D de respaldo), Projects, Memory (lista virtualizada + timeline, edición con `expectedRevision`, archivar, borrar con confirmación), Search, MCP Connections, Settings. Code Vault/Notes/Snippets/Sessions/Tasks: marcadores honestos de fase, sin controles falsos.
- **Contratos**: `docs/CONTRACTS.md` sin cambios. Propuestas en `docs/frontend/CONTRACT-PROPOSALS.md` (`list_memories`, `get_stats`, `remove_project`, `save_memory.state`, forma de `McpStatus`, convención de args/errores). Requiere revisión de Codex.
- **Datos**: sin núcleo Rust la UI muestra "Núcleo Rust no conectado" / "Pendiente en el backend". Las fixtures solo existen en `npm run dev:fixtures`, etiquetadas `[FIXTURE]` con banner; excluidas del build (verificado con grep sobre `dist/`).
- **Pruebas ejecutadas (Windows 10, Node 24.21, npm 11.19)**: `npm run typecheck` OK · `npm run lint` OK (0 problemas) · `npm test` 9/9 OK · `npm run build` OK · revisión visual en navegador (Vite + fixtures): Dashboard, Black Hole 3D (lente + disco de acreción), selección e inspector, vista 2D, Memory, paleta, MCP; sin errores de consola.
- **No ejecutado**: `cargo test/clippy/build`, `tauri dev/build` y pruebas MCP — Rust/cargo no están instalados en esta máquina y `src-tauri` aún no existe (responsabilidad de Codex). Sin medición de FPS en GPU real todavía.
- **Riesgos**: el shader de lente no admite 0 regiones (la UI no instancia el motor con grafo vacío); máximo 6 regiones por `buildRegions`; los IDs de nodos de memoria deben coincidir con `Memory.id`.
- **Próxima tarea**: F3 UI — editor Monaco con Luau y cliente LSP vía Rust, Notes, salto a archivo desde el grafo, aviso de cambios externos; conectar a `src-tauri` cuando exista.
- **Revisión solicitada**: Codex (contratos, seguridad de rutas en `add_project`, forma de errores y eventos).
