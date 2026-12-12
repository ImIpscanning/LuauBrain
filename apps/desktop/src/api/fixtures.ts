// ⚠ DEVELOPMENT FIXTURES — NOT REAL DATA.
// Loaded only by `npm run dev:fixtures` (vite --mode fixtures) outside Tauri. Production builds define
// __LB_FIXTURES__ = false, so this module is never imported there. Every label says FIXTURE and the shell
// shows a permanent banner. Its purpose is to exercise layouts, the renderer and empty/error states
// before the Rust commands exist. It is not a backend and must not grow into one.
import { BackendError, type Backend, type BackendEvent } from './backend';
import type { Graph, GraphEdge, GraphNode, McpStatus, Memory, Project, SearchHit } from './contracts';

const now = Date.parse('2026-01-01T00:00:00Z');
const at = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString();

function rng(seed: number) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
}

function build() {
  const projects: Project[] = [
    { id: 'fx-p1', name: '[FIXTURE] Combat System', root: 'C:/fixtures/combat', created_at: at(9000), index_state: 'ready' },
    { id: 'fx-p2', name: '[FIXTURE] Inventory UI', root: 'C:/fixtures/inventory', created_at: at(4000), index_state: 'ready' },
    { id: 'fx-p3', name: '[FIXTURE] Data Store Layer', root: 'C:/fixtures/datastore', created_at: at(600), index_state: 'pending' },
  ];
  const r = rng(42);
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const kinds = ['script', 'module', 'function', 'function', 'function', 'memory', 'decision', 'solution', 'error', 'doc', 'note'];
  projects.forEach((p, pi) => {
    const count = [70, 48, 30][pi] ?? 20;
    const first = nodes.length;
    for (let i = 0; i < count; i++) {
      const kind = kinds[Math.floor(r() * kinds.length)] ?? 'script';
      nodes.push({ id: `${p.id}-n${i}`, project_id: p.id, kind, label: `fixture ${kind} ${pi + 1}.${i}`, weight: 1 + Math.floor(r() * 6) });
    }
    for (let i = 1; i < count; i++) {
      const target = first + Math.floor(r() * i);
      const heuristic = r() < 0.25;
      edges.push({ source: nodes[first + i]!.id, target: nodes[target]!.id, kind: heuristic ? 'mentions' : 'require', provenance: heuristic ? 'heuristic' : 'ast', confidence: heuristic ? 0.4 : 1 });
    }
  });
  const memoryKinds = ['decision', 'architecture', 'snippet', 'bug', 'solution', 'preference', 'session', 'todo'];
  const memories: Memory[] = Array.from({ length: 64 }, (_, i) => ({
    id: `fx-m${i}`,
    project_id: projects[i % projects.length]!.id,
    kind: memoryKinds[i % memoryKinds.length]!,
    title: `[FIXTURE] memoria ${i}`,
    body: 'Contenido de prueba generado para maquetar la vista. No proviene de ningún proyecto real.',
    tags: ['fixture', i % 2 ? 'luau' : 'ui'],
    source_refs: [`src/fixture_${i % 7}.luau:${10 + i}`],
    created_at: at(i * 90 + 30),
    updated_at: at(i * 45),
    revision: 1 + (i % 3),
    state: i % 11 === 0 ? 'archived' : 'active',
  }));
  return { projects, nodes, edges, memories };
}

export function createFixtureBackend(): Backend {
  const db = build();
  const listeners = new Set<(event: BackendEvent) => void>();
  const delay = <T,>(value: T) => new Promise<T>(resolve => setTimeout(() => resolve(structuredClone(value)), 120));
  const notImplemented = (name: string) => Promise.reject(new BackendError('not_implemented', `Fixture: ${name} no está simulado`, name));
  const mcp: McpStatus = {
    state: 'unknown', executable_path: null, registered: null, last_activity_at: null, tools: [],
    evidence: 'Fixtures de desarrollo: no hay proceso MCP real.', error: null,
  };
  return {
    kind: 'fixtures',
    listProjects: () => delay(db.projects),
    addProject: () => notImplemented('add_project'),
    createManagedProject: () => notImplemented('create_managed_project'),
    createProjectFile: () => notImplemented('create_project_file'),
    deleteProjectFile: () => notImplemented('delete_project_file'),
    removeProject: () => notImplemented('remove_project'),
    indexProject: () => notImplemented('index_project'),
    search: ({ query, limit = 20 }) => {
      const q = query.toLowerCase();
      const hits: SearchHit[] = [
        ...db.memories.filter(m => m.title.toLowerCase().includes(q)).map(m => ({
          entity_id: m.id, kind: 'memory', title: m.title, excerpt: m.body.slice(0, 120), source_ref: m.source_refs[0] ?? '', score: 1, updated_at: m.updated_at,
        })),
        ...db.nodes.filter(n => n.label.toLowerCase().includes(q)).map(n => ({
          entity_id: n.id, kind: n.kind, title: n.label, excerpt: '', source_ref: n.project_id, score: 0.5, updated_at: at(0),
        })),
      ];
      return delay({ items: hits.slice(0, limit), next_cursor: null });
    },
    getMemory: (_p, id) => {
      const m = db.memories.find(x => x.id === id);
      return m ? delay(m) : Promise.reject(new BackendError('not_found', id));
    },
    listMemories: ({ projectId, kind, state }) => delay({
      items: db.memories.filter(m => (!projectId || m.project_id === projectId) && (!kind || m.kind === kind) && (!state || m.state === state)),
      next_cursor: null,
    }),
    saveMemory: () => notImplemented('save_memory'),
    deleteMemory: () => notImplemented('delete_memory'),
    getGraph: ({ projectId }): Promise<Graph> => {
      const nodes = db.nodes.filter(n => !projectId || n.project_id === projectId);
      const ids = new Set(nodes.map(n => n.id));
      return delay({ nodes, edges: db.edges.filter(e => ids.has(e.source) && ids.has(e.target)) });
    },
    listProjectFiles: () => notImplemented('list_project_files'),
    readProjectFile: () => notImplemented('read_project_file'),
    checkLuau: () => notImplemented('luau_diagnostics'),
    saveProjectFile: () => notImplemented('save_project_file'),
    getMcpStatus: () => delay(mcp),
    listMcpClients: () => notImplemented('list_mcp_clients'),
    setMcpServer: () => notImplemented('set_mcp_server'),
    removeMcpServer: () => notImplemented('remove_mcp_server'),
    connectLuauBrain: () => notImplemented('connect_luaubrain'),
    getStats: () => notImplemented('get_stats'),
    exportBackup: () => notImplemented('export_backup'),
    subscribe(handler) { listeners.add(handler); return () => { listeners.delete(handler); }; },
  };
}
