# Estado y coordinación — 2026-12-11

Rama de trabajo: `feat/codex-core`, basada en main `08a29a8`. Revisión/contratos: issue #1. Al inspeccionar no había otras ramas, issues ni PR de Claude. Después apareció feat/claude-frontend en 6ed5bdc; se revisó y se integró conservando su shell/renderer. Su entrega original está en docs/frontend/STATUS-CLAUDE.md. Coordinación adicional: issue #3 y PR #2. No se asume comunicación automática. El commit de entrega se identifica en el historial/PR; main no se fusiona automáticamente.

| Fase | Estado real |
| --- | --- |
| F0 | Workspace de 8 crates, contratos Rust→schema→TS y CI creados. Contrato v1 propuesto, pendiente revisión de Claude. |
| F1 | Memoria SQLite/WAL/FTS5 y MCP STDIO implementados; pruebas Linux y cliente JSON-RPC ejecutados. Integración con Claude Code local pendiente. |
| F2 | Hash incremental, exclusiones, parser Luau, funciones/variables/tipos, requires no resueltos y watcher CLI implementados. Explorador/editor de archivos, LSP/Rojo pendientes. |
| F3 | Puente Tauri, React y adaptador del renderer original con datos reales escritos. Build frontend pasa. Validación GUI nativa y UX final pendientes. |
| F4 | Backup/restauración, auditoría, tests y benchmarks sintéticos 1k/10k/100k. Core Windows/Linux y frontend inicial aprobaron CI; el instalador falló por ausencia de icons/icon.ico. Se añadieron ICO/PNG y se prepara una nueva ejecución con la interfaz integrada. |
| F5 | Embeddings, búsqueda híbrida, hooks opt-in y memoria global/tier promotion pendientes. |

## Evidencia local

- `cargo check --workspace`: pasó.
- `cargo clippy --workspace --all-targets -- -D warnings`: pasó tras correcciones.
- `cargo test --workspace`: pasó para persistencia, dedupe, CAS/concurrencia, FTS, aislamiento, paginación, backup/restauración, parser Luau e indexado. El watcher también pasó. El incremento de integración añade filtros globales de GUI, estadísticas y token de cambio, conservando el scope obligatorio de MCP; 10 pruebas Rust pasaron.
- `cargo build --release`: pasó también para el incremento de integración; el smoke MCP release volvió a pasar con 19 herramientas.
- `node scripts/mcp-smoke.mjs`: pasó handshake initialize, herramientas tipadas, llamadas reales y recuperación entre dos procesos. La prueba actual incluye 19 herramientas y volvió a pasar después de integrar la GUI.
- Frontend integrado: typecheck, lint sin avisos, 16 pruebas y build pasaron después de corregir el adaptador y los borradores. Monaco está cargado de forma diferida; su chunk (~2.55MB sin gzip) sigue siendo grande.
- Benchmarks reales: [BENCHMARKS.md](BENCHMARKS.md). p95 ~2.05/18.47/196.84ms a 1k/10k/100k memorias sintéticas. No son mediciones de GUI/Windows.
- Check nativo Tauri en Linux: **bloqueado** al compilar glib-sys/gobject-sys por ausencia de GTK/WebKit y archivos pkg-config. No se afirma build nativo ni ejecución GUI. CI inicial confirmó core Windows/Linux y frontend. El primer check nativo Windows falló por icon.ico ausente; corregido en integración y pendiente de nueva ejecución.

## Alcance de cambios

Nuevas rutas: Cargo.toml/lock/toolchain, crates/brain-{core,memory,search,mcp,cli,luau,indexer,graph}, apps/desktop, packages/contracts, scripts, .github/workflows y documentación de arquitectura/contratos/mediciones/handoff. Fuente vendor y su licencia permanecen intactas. Ninguna DB, credencial, conversación ni dato privado se incluye en Git.

## Limitaciones y próxima revisión

MCP funciona independientemente de GUI; el estado de conexión de Claude en GUI es desconocido. La GUI consulta un token de cambio cada 5s; las revisiones originales de borradores se conservan y los guardados obsoletos fallan. Hay guardas de navegación/cambio de proyecto con cambios sin guardar. El grafo contiene relaciones explícitas de memoria, no todas las relaciones de código. La búsqueda de código es substring sobre filas del proyecto; falta índice especializado. Requiere resolver destinos require/Rojo y más sintaxis/símbolos antes de hablar de inteligencia completa. Scans grandes mantienen un write transaction y pueden causar busy en otro proceso.

No instalador publicado, release creada, hooks instalados ni cambios en Claude local. No afirmar aplicación final terminada. Claude debe revisar contratos y continuar frontend siguiendo [CLAUDE_HANDOFF.md](CLAUDE_HANDOFF.md); Codex revisará su PR cuando exista. Pendiente validar Windows 11, instalación, GUI↔MCP, rendimiento gráfico y acceso a archivos con guardado seguro antes de producción.

## Revisión de la entrega de Claude 6ed5bdc

Se conservaron shell, vistas, tests y motor adaptado MIT. Se corrigieron envelopes de argumentos, mapeo SearchHit/Graph/McpStatus, límites incompatibles 200–400 frente a 100, alias de kinds, paginación Memory, captura de revisión al editar y refresh entre procesos. Se agregó Monaco a la edición y creación manual de memorias, con una prueba de interacción del diálogo. El salto desde una memoria ahora pide su subgrafo de foco, incluso fuera de la página de overview. remove_project y guardado de archivos siguen mostrando no implementado; no se inventa disponibilidad. La rama de Claude no se modifica.

## Claude 2026-12-11 — app única y clientes MCP

- `LuauBrain.exe --mcp [--project UUID]` arranca el mismo servidor MCP STDIO que `luaubrain-mcp.exe` (lógica movida a `brain_mcp::run_stdio`). Smoke real en Windows: initialize + tools/list = 19 herramientas.
- Nuevos comandos Tauri `list_mcp_clients`, `set_mcp_server`, `remove_mcp_server`, `connect_luaubrain` (src-tauri/src/mcp_clients.rs): editan `mcpServers` de Claude Desktop (`%APPDATA%\Claude\claude_desktop_config.json`) y Claude Code (`~/.claude.json`), conservando otras claves, copia `.luaubrain.bak` antes del primer cambio, escritura atómica y sin tocar archivos JSON inválidos. 2 tests Rust.
- `get_mcp_status` informa el ejecutable real y si `luaubrain` está registrado; el handshake sigue sin observarse (no se muestra "Activo").
- Build nativo Windows 10 LTSC: `cargo build --release` del workspace y `npm run tauri -- build` pasaron; instalador NSIS `LuauBrain_0.1.0_x64-setup.exe` (5 MB). La ventana abre con el núcleo Rust. Pendiente: probar los botones de conexión contra la configuración real del usuario y Claude Desktop de Microsoft Store.

## Claude 2026-12-12 — v0.2.0 → v0.2.6

- Proyectos gestionados (`create_managed_project`), `create_project_file` y herramienta MCP `code_file_create` (22 herramientas); `project_add` acepta root opcional. Límite de scripts 50 MiB (memorias siguen en 64 KiB).
- Universo: brazos compactos por proyecto, centros de región fuera del núcleo, líneas de pertenencia para nodos sin relaciones (solo visuales, no se listan como relaciones), una luz por enlace, `onHover` y vista previa de código.
- Subida: selector de proyecto en Scripts, resumen y motivo de cada rechazo, arrastrar y soltar en toda la ventana (`dragDropEnabled: false`).
- Rendimiento: SQLite `synchronous=NORMAL` (seguro con WAL), `temp_store=MEMORY`, caché de 16 MB; sentencia preparada una vez en `overview`; animaciones CSS solo con opacity/transform.
- Pruebas: cargo test, smoke MCP 22 herramientas, typecheck, lint, vitest; verificación visual con Playwright (fixtures) y en la app real. Pendiente revisión de Codex: cambios integrados directamente en `main`.

## Claude 2026-12-12 — rendimiento (v0.2.8)

Medido por CDP en la app real (Intel UHD 630, 1280x800 @125%): comandos Rust 4–8 ms; pausado 60 fps. Causas: oscilación de `renderScale` (reasignación de canvas, tareas largas de 50–70 ms), stage 2×245 px más ancho que la ventana, ray-march de la lente con zoom y cielo WebGL. Cambios en blackhole.js/accretion.js/sky.js/app.css documentados en NOTICE.md.

## Claude 2026-12-12 — importación por rutas (v0.2.9)

`brain_indexer::import_paths` + herramienta MCP `code_file_import` (23): copia archivos/carpetas locales byte a byte con las reglas de `create_file` (refactorizadas en `new_file`). Test `import_copies_folders_byte_for_byte_and_never_overwrites`; probado vía `LuauBrain.exe --mcp`.

## Claude 2026-12-12 — edición de scripts por MCP (v0.2.11)

Por petición explícita del propietario: `code_file_edit` (`edit_file`, reemplazos únicos, todo-o-nada vía `save_file` con hash), `code_file_write` (`write_file`, reemplazo atómico) y `code_file_delete` (`trash_file`, confirm=true, mueve a `.papelera/`). También corregido en 0.2.10: el indexador usaba el límite de 64 KiB de memorias (`check_credentials` separado de `check_text`).

## Claude 2026-12-23 — arranque y animaciones (v0.2.15)

- Medido con el exe release por CDP (UHD 630), desde la navegación, 0.2.14 → 0.2.15: primera pintura 356 → 60 ms; congelación con caché 449 → 0 ms (ningún hueco > 120 ms); sin caché 1634 → 364 ms; universo creado 771 → 445 ms. Todas las pestañas a 60 fps.
- Monaco solo se carga al abrir un script (JS inicial de ~4 MB a 360 KB); nebulosa en un worker; `warmup.js` precompila los shaders con `KHR_parallel_shader_compile`.
- `index.html` no puede llevar `<style>` en línea: Tauri añade un nonce a `style-src` y Monaco pierde sus colores (prueba `index-html.test.ts`).
- 21 pruebas UI, typecheck y eslint pasan. No ejecutado en esta versión: pruebas Rust (sin cambios en Rust) ni `mcp-smoke.mjs`.

## Claude 2026-12-23 — clic en el universo (v0.2.16)

- Entrar en un grupo abre el panel con su contenido y una miga «Universo / proyecto» (`BlackHoleView`); `node.pin` rotula los scripts del grupo abierto.
- La vista previa se cierra al seleccionar; el clic usa la estrella resaltada. Vuelos de cámara de 0,75 s.
- La nebulosa se sube cuando llega del worker; el mapa arranca sin esperarla.
- Comprobado con clics reales por CDP en el exe release. Sin cambios en Rust.

## Claude 2026-12-23 — volver al núcleo y selector (v0.2.17)

- `BlackHoleView.leave()` es la única salida: cámara al núcleo y `focusId` a null (si no, el grafo se queda en el vecindario del nodo). La usan Esc, clic vacío, X, miga y botones; el motor sale solo al alejar con la rueda.
- `ProjectPicker` sustituye al `<select>` de la cabecera.
- CI: el código Rust no pasaba `cargo fmt` ni clippy; corregido sin cambios de comportamiento.
- Comprobado: 23 pruebas UI, 22 Rust, clippy, `mcp-smoke.mjs` (26 herramientas) y las salidas con clics reales en el exe release.
