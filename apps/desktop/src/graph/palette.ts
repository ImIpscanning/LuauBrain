// Node palette (product spec): violet scripts, blue functions/modules, green solutions, red errors,
// yellow documentation, pink memories, grey archived. Tuned for legibility on near-black, not neon.
export type NodeFamily = 'script' | 'code' | 'solution' | 'error' | 'doc' | 'memory' | 'archived';

export const FAMILY_COLORS: Record<NodeFamily, string> = {
  script: '#a78bfa',
  code: '#60a5fa',
  solution: '#5fdc9a',
  error: '#f87171',
  doc: '#f5cf5a',
  memory: '#f472b6',
  archived: '#8b8b9a',
};

export const FAMILY_LABELS: Record<NodeFamily, string> = {
  script: 'Scripts',
  code: 'Funciones y módulos',
  solution: 'Soluciones',
  error: 'Errores',
  doc: 'Documentación',
  memory: 'Memorias',
  archived: 'Archivado',
};

export const FAMILIES = Object.keys(FAMILY_COLORS) as NodeFamily[];

export function familyOf(kind: string, state?: string): NodeFamily {
  if (state === 'archived') return 'archived';
  switch (kind) {
    case 'script': case 'code': return 'script';
    case 'module': case 'function': case 'symbol': case 'type': case 'method': return 'code';
    case 'solution': return 'solution';
    case 'error': case 'bug': return 'error';
    case 'doc': case 'note': case 'documentation': return 'doc';
    case 'archived': return 'archived';
    case 'memory': case 'decision': case 'architecture': case 'preference': case 'session': case 'snippet': case 'todo':
      return 'memory';
    default: return 'code';
  }
}

export const colorOf = (kind: string, state?: string) => FAMILY_COLORS[familyOf(kind, state)];
