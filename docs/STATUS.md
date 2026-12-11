# Estado y coordinación — 2026-12-11

Rama de trabajo: `feat/codex-core`, basada en main `08a29a8`. Revisión/contratos: issue #1. Al inspeccionar no había otras ramas, issues ni PR de Claude. No se asume comunicación automática. El commit de entrega se identifica en el historial/PR; main no se fusiona automáticamente.

| Fase | Estado real |
| --- | --- |
| F0 | Workspace de 8 crates, contratos Rust→schema→TS y CI creados. Contrato v1 propuesto, pendiente revisión de Claude. |
| F1 | Memoria SQLite/WAL/FTS5 y MCP STDIO implementados; pruebas Linux y cliente JSON-RPC ejecutados. Integración con Claude Code local pendiente. |
| F2 | Hash incremental, exclusiones, parser Luau, funciones/variables/tipos, requires no resueltos y watcher CLI implementados. Explorador/editor de archivos, LSP/Rojo pendientes. |
| F3 | Puente Tauri, React y adaptador del renderer original con datos reales escritos. Build frontend pasa. Validación GUI nativa y UX final pendientes. |
| F4 | Backup/restauración, auditoría, tests y benchmarks sintéticos 1k/10k/100k. Compilación de instalador Windows configurada en CI, sin resultado confirmado todavía. |
| F5 | Embeddings, búsqueda híbrida, hooks opt-in y memoria global/tier promotion pendientes. |

## Evidencia local

- `cargo check --workspace`: pasó.
- `cargo clippy --workspace --all-targets -- -D warnings`: pasó tras correcciones.
- `cargo test --workspace`: pasó para persistencia, dedupe, CAS/concurrencia, FTS, aislamiento, paginación, backup/restauración, parser Luau e indexado. El watcher y el último incremento se vuelven a comprobar antes del commit.
- `cargo build --release`: pasó para la primera implementación de core/MCP; se reconstruye el incremento final antes de entregar.
- `node scripts/mcp-smoke.mjs`: pasó handshake initialize, herramientas tipadas, llamadas reales y recuperación entre dos procesos. La prueba se actualizó de 18 a 19 herramientas para incluir code_dependencies y se vuelve a ejecutar.
- Frontend typecheck, lint, test de adaptador y build: pasaron. Monaco está cargado de forma diferida; su chunk (~2.55MB sin gzip) sigue siendo grande.
- Benchmarks reales: [BENCHMARKS.md](BENCHMARKS.md). p95 ~2.05/18.47/196.84ms a 1k/10k/100k memorias sintéticas. No son mediciones de GUI/Windows.
- Check nativo Tauri en Linux: **bloqueado** al compilar glib-sys/gobject-sys por ausencia de GTK/WebKit y archivos pkg-config. No se afirma build nativo ni ejecución GUI. Windows/Linux core y Windows desktop se verifican mediante CI.

## Alcance de cambios

Nuevas rutas: Cargo.toml/lock/toolchain, crates/brain-{core,memory,search,mcp,cli,luau,indexer,graph}, apps/desktop, packages/contracts, scripts, .github/workflows y documentación de arquitectura/contratos/mediciones/handoff. Fuente vendor y su licencia permanecen intactas. Ninguna DB, credencial, conversación ni dato privado se incluye en Git.

## Limitaciones y próxima revisión

MCP funciona independientemente de GUI; el estado de conexión de Claude en GUI es desconocido. El listado se actualiza por polling cada 5s, sin sobreescribir borradores. El grafo contiene relaciones explícitas de memoria, no todas las relaciones de código. La búsqueda de código es substring sobre filas del proyecto; falta índice especializado. Requiere resolver destinos require/Rojo y más sintaxis/símbolos antes de hablar de inteligencia completa. Scans grandes mantienen un write transaction y pueden causar busy en otro proceso.

No instalador publicado, release creada, hooks instalados ni cambios en Claude local. No afirmar aplicación final terminada. Claude debe revisar contratos y continuar frontend siguiendo [CLAUDE_HANDOFF.md](CLAUDE_HANDOFF.md); Codex revisará su PR cuando exista. Pendiente validar Windows 11, instalación, GUI↔MCP, rendimiento gráfico y acceso a archivos con guardado seguro antes de producción.
