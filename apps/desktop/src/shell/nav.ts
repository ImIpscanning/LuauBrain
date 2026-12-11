import {
  Archive, Brain, CheckSquare, FileText, FolderGit2, History, LayoutDashboard, Orbit, Plug, Scissors, Search, Settings,
  type LucideIcon,
} from 'lucide-react';
import type { ViewId } from '../state/app';

export interface NavEntry { id: ViewId; label: string; icon: LucideIcon; section: 'workspace' | 'knowledge' | 'system'; phase?: string }

export const NAV: NavEntry[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, section: 'workspace' },
  { id: 'blackhole', label: 'Black Hole', icon: Orbit, section: 'workspace' },
  { id: 'projects', label: 'Projects', icon: FolderGit2, section: 'workspace' },
  { id: 'search', label: 'Search', icon: Search, section: 'workspace' },
  { id: 'vault', label: 'Code Vault', icon: Archive, section: 'knowledge', phase: 'F4' },
  { id: 'notes', label: 'Notes', icon: FileText, section: 'knowledge', phase: 'F3' },
  { id: 'memory', label: 'Memory', icon: Brain, section: 'knowledge' },
  { id: 'snippets', label: 'Snippets', icon: Scissors, section: 'knowledge', phase: 'F4' },
  { id: 'sessions', label: 'Sessions', icon: History, section: 'knowledge', phase: 'F4' },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare, section: 'knowledge', phase: 'F4' },
  { id: 'mcp', label: 'MCP Connections', icon: Plug, section: 'system' },
  { id: 'settings', label: 'Settings', icon: Settings, section: 'system' },
];

export const SECTION_LABELS = { workspace: 'Espacio', knowledge: 'Conocimiento', system: 'Sistema' } as const;
/** Ctrl+1…9 go to implemented sections, in sidebar order. */
export const SHORTCUTS: ViewId[] = NAV.filter(n => !n.phase).map(n => n.id).slice(0, 9);
export const shortcutOf = (id: ViewId) => { const i = SHORTCUTS.indexOf(id); return i < 0 ? null : i + 1; };

export const labelOf = (id: ViewId) => NAV.find(n => n.id === id)?.label ?? id;
