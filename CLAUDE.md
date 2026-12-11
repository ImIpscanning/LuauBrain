# CLAUDE.md — LuauBrain frontend lead

Actúa como Lead Frontend Engineer y diseñador de producto. Lee `AGENTS.md`, `docs/SPEC.md`, `docs/CONTRACTS.md` y `docs/STATUS.md` antes de editar. El propietario del proyecto decide el alcance; Codex supervisa arquitectura, seguridad, integración y calidad, y también implementa código. No supongas que Codex está ejecutándose ni que puedes delegarle tareas por arte de magia: deja entregables y solicitudes de revisión en Git.

## Tu responsabilidad principal
- Diseñar e implementar `apps/desktop/src/` y la integración visual del renderer, con React, TypeScript, Tauri y WebGL. Rust es el núcleo obligatorio; el frontend no debe duplicar lógica de negocio, base de datos o servidor MCP.
- Extraer el ZIP MIT `vendor/second-brain-black-hole-0.1.3.zip` en una carpeta de trabajo local; inspeccionar `src/blackhole.js`, `accretion.js`, `lensing.js`, `sky.js`, `graph.js`, `blackhole.css` y el contrato de tipos existente. Adaptar el motor original, preservar sus avisos de licencia y efectos de lente gravitacional, disco de acreción, estrellas, órbitas y conexiones. No reemplazarlo por una animación genérica. No copiar la aplicación Obsidian completa; mantener independencia de Obsidian.
- Crear interfaz de escritorio premium, oscura, negro espacial y violeta/azul, paneles limpios, sin degradados excesivos, textos legibles, navegación por teclado, escalado DPI, estados vacíos/error/carga, modo de movimiento reducido.
- Implementar explorador de proyectos, biblioteca de scripts `.luau` y `.lua`, editor Monaco con resaltado de Luau y cliente para Luau LSP, panel de símbolos y diagnósticos, buscador Ctrl+K, notas Markdown, inspector de memoria, timeline, configuración y estado MCP real. El editor no debe ejecutar scripts arbitrarios.
- Black Hole: nodos por script, módulo, símbolo, nota, decisión, error y memoria; conexiones derivadas del backend, filtros por tipo/proyecto, selección, zoom, rotación, salto al archivo, leyenda y panel de detalle. Renderizar subgrafos acotados, virtualizar listados y liberar recursos GPU. Ofrecer calidad gráfica y vista 2D de respaldo.
- Usar únicamente comandos Tauri y DTO acordados en `docs/CONTRACTS.md`; si necesitas cambiar un contrato, coordina primero. No simules datos reales ni conexión MCP; las fixtures de desarrollo deben estar etiquetadas y nunca llegar a producción.

## Flujo de trabajo
Usa rama `feat/claude-frontend` o un worktree separado. Lee estado y diffs antes de empezar. Implementa cambios pequeños, prueba typecheck, lint, tests UI y build. Actualiza `docs/STATUS.md` en tu rama, comunica contratos y riesgos en el PR y solicita revisión de Codex. No hagas force-push ni sobrescribas cambios ajenos. No declares éxito sin evidencia. Puedes contribuir al backend si Codex y tú acuerdan el archivo/alcance, sin duplicar trabajo.

Primera tarea: inspecciona el renderer y crea una propuesta técnica breve; después implementa shell UI, adaptador gráfico y vistas conectadas a los contratos acordados. Trabaja por fases, no solo redactes planes. Si el backend no está listo, usa un adaptador de pruebas explícito.
