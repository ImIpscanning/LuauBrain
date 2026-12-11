# LuauBrain — bootstrap de colaboración

Segundo cerebro local para Luau y Claude Code. Este repositorio inicial solo contiene especificación, prompts y fuente visual de referencia, no una aplicación terminada.

- `CLAUDE.md`: Claude lidera frontend y UX.
- `AGENTS.md`: Codex lidera Rust/MCP y supervisa, revisa y programa.
- `PROMPT.md`: prompts iniciales de ambos agentes.
- `docs/`: especificación, contratos preliminares y estado.
- `vendor/second-brain-black-hole-0.1.3.zip`: fuente visual suministrada por el propietario, MIT, copyright williamwasen. Conservar avisos originales al extraer/adaptar. No usar versiones comerciales sin permiso.

## Arranque
Clona/abre el repositorio con cada agente, usa ramas o worktrees separados y envía el prompt correspondiente. Acuerda contratos antes de integrar y revisa PR antes de fusionar. Los agentes no se comunican automáticamente: el repositorio y sus revisiones son el canal de coordinación.

## Integración MCP objetivo (aún no implementada)
Cuando exista el binario Windows real, verificar la sintaxis con `claude mcp add --help`, registrar por STDIO con `claude mcp add --scope user luaubrain -- "C:\\ruta\\luaubrain-mcp.exe"` (adaptar ruta), verificar `claude mcp list` y probar una llamada de memoria. El MCP debe compartir el directorio canónico de datos de la aplicación. No se requiere que la interfaz gráfica esté abierta; Claude puede requerir su propia conexión de red.
