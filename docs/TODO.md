# LuauBrain — qué falta

Estado al 2026-12-12 (v0.2.6). Revisado sobre `main` (núcleo Rust, app Tauri, MCP, docs y CI).

## Hecho

- Núcleo Rust: SQLite WAL + FTS5, memorias con revisiones, archivo/borrado, copias de seguridad, exportación JSON.
- Indexador Luau incremental con vigilancia opcional de carpetas.
- MCP STDIO con 22 herramientas dentro de `LuauBrain.exe --mcp`. Probado conectado a Claude Desktop (versión Microsoft Store).
- Gestor de clientes MCP: Claude Desktop (`%LOCALAPPDATA%\Claude-Data\claude_*` o `%APPDATA%\Claude`) y Claude Code (`~/.claude.json`).
- Universo 3D Black Hole con scripts y funciones como nodos; vista 2D de respaldo; movimiento independiente de la configuración de Windows.
- Projects: añadir, reindexar y eliminar (borra proyecto, índice y memorias de LuauBrain; nunca los archivos).
- Scripts: explorador, editor Monaco con colores Lua/Luau, guardado con Ctrl+S que rechaza cambios externos, lista de funciones y errores de sintaxis.
- `require` entre scripts: por ruta y, si no, por nombre de módulo único (confianza 0,7, marcado `inferred`).
- Proyectos gestionados sin rutas (`Documents\LuauBrain\proyectos`), crear, subir y arrastrar scripts (hasta 50 MB), con motivo claro de cada rechazo.
- Universo: un brazo compacto por proyecto, líneas con luz viajando, vista previa del código al pasar el ratón, movimiento continuo y resolución dinámica (50–60 fps con zoom).
- Release v0.2.6 con instalador NSIS (solo se mantiene la última versión publicada).

## Falta

### Prioridad alta

- [ ] **Verificar la sección Scripts en la app** (abrir, editar, guardar, conflicto) y la eliminación de proyectos en la GUI. Solo hay tests del núcleo.
- [ ] **Luau LSP real**: hoy solo hay errores de sintaxis (full_moon). Tipos, autocompletado e ir a definición necesitan `luau-lsp` como proceso aparte y un puente LSP ↔ Monaco.
- [ ] **Instalador firmado**: SmartScreen avisa. Requiere certificado de firma de código.
- [ ] **Probar en otro PC / Windows 11** e instalación limpia (WebView2, rutas por defecto).
- [x] **Datos compartidos con Claude Desktop de Store**: en Windows los datos van por defecto a `Documents\LuauBrain\data` (se migran una vez desde `AppData`) y «Conectar LuauBrain» fija `LUAUBRAIN_DATA_DIR` en la configuración de Claude.
- [ ] **Estado MCP en vivo**: la app solo sabe si está «registrado», no si Claude está conectado ahora.
- [ ] **Avisar al reconectar**: si el `.exe` se mueve (por ejemplo al instalarlo), hay que pulsar «Actualizar LuauBrain» a mano.

### Prioridad media

- [ ] Secciones vacías (`Planned`): **Notes** (Markdown del proyecto), **Snippets**, **Sessions** (`session_summary`), **Tasks**.
- [ ] Borrar y renombrar archivos desde Scripts (crear y subir ya funcionan).
- [ ] Resolución de `require` con `default.project.json` de Rojo en lugar de por nombre.
- [ ] Gramática Luau propia para Monaco (tipos, `continue`, interpolación con acentos graves).
- [ ] Tests de interfaz para Scripts, Projects (eliminar) y el gestor MCP.
- [ ] Contratos: los comandos nuevos ya están en `docs/CONTRACTS.md`; falta regenerar `packages/contracts` (tipos TS) desde Rust.
- [ ] Revisión de Codex de los cambios de Claude en `main` (se integraron sin PR).

### Prioridad baja

- [ ] Publicar el instalador desde CI al crear un tag (hoy la release se sube a mano).
- [ ] Virtualizar la lista de archivos para proyectos con miles de scripts.
- [ ] Detección de secretos más completa en el indexador.
- [ ] Actualizaciones automáticas de la app.
- [ ] Traducción de la interfaz (hoy mezcla español e inglés en la navegación).

## Ideas

- Sincronización en vivo con Roblox Studio (vía `roblox-mcp`): ver en el universo los scripts del juego abierto.
- Línea de tiempo: reproducir cómo creció el universo (scripts y memorias por fecha).
- Mapa de calor de errores: estrellas que más aparecen en `error_recall` brillan en rojo.
- Detección de código duplicado entre scripts (misma función en varios archivos).
- Exportar una captura o un vídeo corto del universo de un proyecto.
- «Explicar este script» con Claude desde la vista previa (usando el MCP, sin ejecutar nada).
