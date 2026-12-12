import { create } from 'zustand';
import type { Backend } from '../api/backend';
import type { IndexProgress } from '../api/contracts';

/** 'blackhole' = map only; every other view opens as a glass sheet over the map. */
export type ViewId =
  | 'dashboard' | 'blackhole' | 'projects' | 'vault' | 'notes' | 'memory' | 'snippets'
  | 'sessions' | 'tasks' | 'search' | 'mcp' | 'settings';

interface AppState {
  backend: Backend | null;
  view: ViewId;
  projectId: string | null;
  focusId: string | null;
  paletteOpen: boolean;
  /** Right-hand "Nodos" panel (prototype "Pages" aside). */
  inspectorOpen: boolean;
  fps: number | null;
  indexProgress: Record<string, IndexProgress>;
  revision: number;
  setBackend(b: Backend): void;
  go(view: ViewId, focusId?: string | null): void;
  setProject(id: string | null): void;
  setPalette(open: boolean): void;
  toggleInspector(): void;
  setInspector(open: boolean): void;
  setFps(fps: number): void;
  setIndexProgress(p: IndexProgress): void;
  bump(): void;
}

export const useApp = create<AppState>()(set => ({
  backend: null,
  view: 'dashboard',
  projectId: null,
  focusId: null,
  paletteOpen: false,
  inspectorOpen: false,
  fps: null,
  indexProgress: {},
  revision: 0,
  setBackend: backend => set({ backend }),
  // Focusing a node always shows the map with the node panel open.
  go: (view, focusId = null) => set(view === 'blackhole' && focusId ? { view, focusId, inspectorOpen: true } : { view, focusId }),
  setProject: projectId => set({ projectId }),
  setPalette: paletteOpen => set({ paletteOpen }),
  toggleInspector: () => set(s => ({ inspectorOpen: !s.inspectorOpen })),
  setInspector: inspectorOpen => set({ inspectorOpen }),
  setFps: fps => set({ fps }),
  setIndexProgress: p => set(s => ({ indexProgress: { ...s.indexProgress, [p.project_id]: p } })),
  bump: () => set(s => ({ revision: s.revision + 1 })),
}));
