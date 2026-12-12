# Propuesta técnica frontend (F0/F1 UI) — Claude

Estado: implementada en `feat/claude-frontend`. Pendiente de revisión por Codex.

## 1. Inspección del renderer Black Hole 0.1.3 (MIT, williamwasen)

| Archivo | Qué hace | Decisión |
|---|---|---|
| `blackhole.js` | API `createBlackHole(container, graph, options)`: órbitas de páginas en un disco alrededor del agujero central, beads de luz por enlaces, cometas, hubs de región, cámara con vuelo animado, picking por puntero, `update/destroy`. Canvas 2D para estrellas/enlaces sobre dos superficies WebGL2. | Se reutiliza tal cual con cambios mínimos documentados en `NOTICE.md`. |
| `lensing.js` | Lente gravitacional por instancias en WebGL2 (imágenes primaria/secundaria, arcos de Einstein, sombra). | Se conserva; solo se parametriza el límite de DPR. |
| `accretion.js` | Disco de acreción procedural con integración de rayos nulos (aprox. Schwarzschild), HDR si hay `EXT_color_buffer_float`. | Sin cambios. |
| `sky.js` | Cielo estelar procedural 4096×2048 + meteoros en WebGL2; libera el canvas fuente tras subir la textura. | Sin cambios; se omite en calidad media/baja. |
| `graph.js` | `buildRegions` (máximo 6 regiones), `degrees`, clustering de notas. | Solo se usa `buildRegions`. |
| `blackhole.css` | Estilos con ámbito `.sbbh`. | Sin cambios (solo cabecera de atribución). |
| `app.mjs`, `dashboard.js`, `obsidian/*`, `scripts/*` | Página standalone, plugin Obsidian e importador Markdown. | **No se usan.** LuauBrain no depende de Obsidian. |

Restricciones encontradas: el shader de lente declara `uLenses[LENS_COUNT]` con `LENS_COUNT = nº de regiones`, así que **no se puede crear con 0 regiones** → la UI muestra un estado vacío en vez de instanciar el motor. Máximo 6 regiones (`buildRegions` agrupa el resto en "Other"). Rendimiento pensado para cientos de estrellas, no decenas de miles → subgrafo acotado (`maxNodes`, por defecto 400, nodos más conectados).

## 2. Arquitectura

```
apps/desktop/
  src/api/          contracts.ts (DTO de CONTRACTS.md), backend.ts (interfaz + errores tipados),
                    tauri.ts (invoke/listen), fixtures.ts (solo `vite --mode fixtures`), index.ts (selección)
  src/engine/blackhole/  renderer MIT adaptado + LICENSE + NOTICE.md + .d.ts
  src/graph/        adapter.ts (Graph DTO → MapGraph, puro y testeado), palette.ts,
                    BlackHoleCanvas.tsx (ciclo de vida WebGL), Graph2D.tsx (respaldo 2D)
  src/shell/        Shell (sidebar, topbar, status bar, atajos), CommandPalette (Ctrl+K), nav
  src/views/        Dashboard, BlackHoleView, Projects, MemoryView, SearchView, Mcp, SettingsView, Planned
  src/state/        zustand: app (vista, proyecto, foco, eventos) y settings (solo preferencias de UI)
```

- **Una sola puerta al núcleo**: las vistas usan `Backend`; nadie llama `invoke` directamente. Sin lógica de negocio, DB ni MCP en TS.
- **Selección de backend**: dentro de Tauri → comandos reales. Fuera de Tauri en `--mode fixtures` → fixtures etiquetadas `[FIXTURE]` con banner permanente. Cualquier otro caso → backend `none` que rechaza con `backend_unavailable`. El build de producción define `__LB_FIXTURES__ = false` y el módulo de fixtures no entra al bundle (verificado con `grep` sobre `dist/`).
- **Comandos que aún no existen** (`command X not found`) se muestran como "Pendiente en el backend" con el nombre del comando, nunca como datos vacíos o inventados.
- **MCP**: la UI solo muestra el estado que reporta Rust; un estado no reconocido se muestra como "Desconocido", nunca como "Activo" (test unitario).

## 3. Rendimiento (objetivo GTX 1050)

- Calidad `high` (original), `medium` (sin cielo WebGL, lente a 1× DPR) y `low` (lente a 0,7× DPR, 60 beads). Límite de FPS 30/60/sin límite dentro del bucle del motor.
- El motor ya suspende el avance cuando la pestaña está oculta (`document.hidden`) o el canvas no es visible (`IntersectionObserver`); al desmontar la vista se llama `destroy()` (pierde contextos WebGL con `WEBGL_lose_context` y vacía canvases).
- Vistas pesadas cargadas con `lazy()`; listas largas virtualizadas (`@tanstack/react-virtual`).
- **No medido todavía en hardware real**: queda para F4 con el núcleo conectado.

## 4. Pendiente (siguientes fases)

F3: editor Monaco con gramática Luau, cliente Luau LSP vía Rust, Notes, salto a archivo desde el grafo, aviso de cambios externos por hash. F4: Code Vault, Snippets, Sessions, Tasks sobre contratos nuevos. Tauri `src-tauri` y la integración del núcleo son de Codex.
