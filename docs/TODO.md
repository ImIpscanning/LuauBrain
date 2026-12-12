# LuauBrain — qué falta

Estado al 2026-12-11. Revisado sobre `main` (núcleo Rust, app Tauri, MCP, docs y CI).

## Hecho

- Núcleo Rust: SQLite WAL + FTS5, memorias con revisiones, archivo/borrado, copias de seguridad, exportación JSON.
- Indexador Luau incremental con vigilancia opcional de carpetas.
- MCP STDIO con 19 herramientas dentro de `LuauBrain.exe --mcp`. Probado conectado a Claude Desktop (versión Microsoft Store).
- Gestor de clientes MCP: Claude Desktop (`%LOCALAPPDATA%\Claude-Data\claude_*` o `%APPDATA%\Claude`) y Claude Code (`~/.claude.json`).
- Universo 3D Black Hole con scripts y funciones como nodos; vista 2D de respaldo; movimiento independiente de la configuración de Windows.
- Projects: añadir, reindexar y eliminar (borra proyecto, índice y memorias de LuauBrain; nunca los archivos).
- Scripts: explorador, editor Monaco con colores Lua/Luau, guardado con Ctrl+S que rechaza cambios externos, lista de funciones y errores de sintaxis.
- `require` entre scripts: por ruta y, si no, por nombre de módulo único (confianza 0,7, marcado `inferred`).
- Release v0.1.0 con instalador NSIS.

## Falta

### Prioridad alta

- [ ] **Verificar la sección Scripts en la app** (abrir, editar, guardar, conflicto) y la eliminación de proyectos en la GUI. Solo hay tests del núcleo.
- [ ] **Luau LSP real**: hoy solo hay errores de sintaxis (full_moon). Tipos, autocompletado e ir a definición necesitan `luau-lsp` como proceso aparte y un puente LSP ↔ Monaco.
- [ ] **Instalador firmado**: SmartScreen avisa. Requiere certificado de firma de código.
- [ ] **Probar en otro PC / Windows 11** e instalación limpia (WebView2, rutas por defecto).
- [ ] **Datos compartidos con Claude Desktop de Store automáticos**: hoy hay que mover el `.exe` y los datos fuera de `AppData` y fijar `LUAUBRAIN_DATA_DIR` a mano (ver README). «Conectar LuauBrain» debería hacerlo solo: escribir `env.LUAUBRAIN_DATA_DIR`, usar una ruta no virtualizada y avisar si la app y el MCP ven bases de datos distintas.
- [ ] **Estado MCP en vivo**: la app solo sabe si está «registrado», no si Claude está conectado ahora.
- [ ] **Avisar al reconectar**: si el `.exe` se mueve (por ejemplo al instalarlo), hay que pulsar «Actualizar LuauBrain» a mano.

### Prioridad media

- [ ] Secciones vacías (`Planned`): **Notes** (Markdown del proyecto), **Snippets**, **Sessions** (`session_summary`), **Tasks**.
- [ ] Crear y borrar archivos desde Scripts (hoy solo se editan los ya indexados).
- [ ] Resolución de `require` con `default.project.json` de Rojo en lugar de por nombre.
- [ ] Gramática Luau propia para Monaco (tipos, `continue`, interpolación con acentos graves).
- [ ] Tests de interfaz para Scripts, Projects (eliminar) y el gestor MCP.
- [ ] Contratos: añadir `list_project_files`, `read/save_project_file`, `remove_project` y `luau_diagnostics` a `docs/CONTRACTS.md` y a los tipos generados.
- [ ] Revisión de Codex de los cambios de Claude en `main` (se integraron sin PR).

### Prioridad baja

- [ ] Publicar el instalador desde CI al crear un tag (hoy la release se sube a mano).
- [ ] Virtualizar la lista de archivos para proyectos con miles de scripts.
- [ ] Detección de secretos más completa en el indexador.
- [ ] Actualizaciones automáticas de la app.
- [ ] Traducción de la interfaz (hoy mezcla español e inglés en la navegación).
