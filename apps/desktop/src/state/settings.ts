// UI-only preferences (no business data). Persisted in localStorage of the WebView.
// Data-dir, authorised roots and MCP config belong to Rust and are not stored here.
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Quality } from '../engine/blackhole/types';

export type MotionPref = 'system' | 'reduce' | 'full';
export type GraphMode = 'auto' | '3d' | '2d';

export interface Settings {
  motion: MotionPref;
  quality: Quality;
  /** 0 = follow display refresh. */
  maxFps: 0 | 30 | 60;
  graphMode: GraphMode;
  maxNodes: number;
  uiScale: number;
  editorFontSize: number;
  showFps: boolean;
  set<K extends keyof Omit<Settings, 'set' | 'reset'>>(key: K, value: Settings[K]): void;
  reset(): void;
}

const defaults = {
  // Windows often has system animations off for speed; the universe should still move unless the user asks otherwise.
  motion: 'full' as MotionPref,
  quality: 'high' as Quality,
  maxFps: 60 as const,
  graphMode: 'auto' as GraphMode,
  maxNodes: 400,
  uiScale: 1,
  editorFontSize: 13,
  showFps: false,
};

export const useSettings = create<Settings>()(persist(
  set => ({
    ...defaults,
    set: (key, value) => set({ [key]: value } as Partial<Settings>),
    reset: () => set(defaults),
  }),
  {
    name: 'luaubrain.settings',
    version: 2,
    migrate: (state, version) => {
      const s = state as { motion?: MotionPref };
      if (version < 2 && s.motion === 'system') s.motion = 'full';
      return s as Settings;
    },
  },
));

export function prefersReducedMotion(pref: MotionPref): boolean {
  if (pref === 'reduce') return true;
  if (pref === 'full') return false;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
