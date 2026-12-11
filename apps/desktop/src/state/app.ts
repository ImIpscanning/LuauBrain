import { create } from 'zustand';
import type { Backend } from '../api/backend';
import type { IndexProgress } from '../api/contracts';

export type ViewId =
  | 'dashboard' | 'blackhole' | 'projects' | 'vault' | 'notes' | 'memory' | 'snippets'
  | 'sessions' | 'tasks' | 'search' | 'mcp' | 'settings';

interface AppState {
  backend: Backend | null;
  view: ViewId;
  /** Global project scope; null = all projects. */
  projectId: string | null;
  /** Graph node / memory to focus when switching views. */
  focusId: string | null;
  paletteOpen: boolean;
  inspectorOpen: boolean;
  indexProgress: Record<string, IndexProgress>;
  /** Bumped on backend change events so views refetch. */
  revision: number;
  hasUnsavedChanges:boolean;
  setUnsavedChanges(value:boolean):void;
  setBackend(b: Backend): void;
  go(view: ViewId, focusId?: string | null): void;
  setProject(id: string | null): void;
  setPalette(open: boolean): void;
  toggleInspector(): void;
  setIndexProgress(p: IndexProgress): void;
  bump(): void;
}

export const useApp = create<AppState>()(set => ({
  backend: null,
  view: 'dashboard',
  projectId: null,
  focusId: null,
  paletteOpen: false,
  inspectorOpen: true,
  indexProgress: {},
  revision: 0,
  hasUnsavedChanges:false,
  setUnsavedChanges:hasUnsavedChanges=>set({hasUnsavedChanges}),
  setBackend: backend => set({ backend }),
  go: (view, focusId = null) => set(s=>s.hasUnsavedChanges&&!window.confirm('Hay cambios sin guardar. ¿Descartarlos?')?{}:{view,focusId,hasUnsavedChanges:false}),
  setProject: projectId => set(s=>s.hasUnsavedChanges&&!window.confirm('Hay cambios sin guardar. ¿Descartarlos?')?{}:{projectId,focusId:null,hasUnsavedChanges:false}),
  setPalette: paletteOpen => set({ paletteOpen }),
  toggleInspector: () => set(s => ({ inspectorOpen: !s.inspectorOpen })),
  setIndexProgress: p => set(s => ({ indexProgress: { ...s.indexProgress, [p.project_id]: p } })),
  bump: () => set(s => ({ revision: s.revision + 1 })),
}));
