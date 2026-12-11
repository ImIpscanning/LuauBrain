# LuauBrain desktop (frontend)

React 19 + TypeScript + Vite, servido por Tauri 2. El núcleo Rust (`src-tauri`, crates `brain-*`) lo integra Codex.

```powershell
npm install          # dependencias locales del proyecto (nada global)
npm run dev          # Vite en :1420 (sin Tauri: las vistas muestran "Núcleo Rust no conectado")
npm run dev:fixtures # Vite con fixtures de desarrollo ETIQUETADAS, solo para maquetar
npm run typecheck
npm run lint
npm test
npm run build        # dist/ para Tauri; las fixtures no se incluyen
```

Con el núcleo listo: `npm run tauri dev` (requiere Rust y `src-tauri`).

- Renderer Black Hole: `src/engine/blackhole/` (MIT, williamwasen; cambios en `NOTICE.md`).
- Contratos: `src/api/contracts.ts` refleja `docs/CONTRACTS.md`; propuestas en `docs/frontend/CONTRACT-PROPOSALS.md`.
- Atajos: `Ctrl+K` paleta, `Ctrl+1…7` secciones, `Ctrl+B` barra lateral, `Ctrl+I` inspector.
