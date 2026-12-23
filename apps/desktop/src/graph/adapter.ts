// Backend Graph DTO -> renderer MapGraph. Pure and unit-tested; no rendering here.
import type { Graph, GraphEdge, GraphNode, Project } from '../api/contracts';
import { buildRegions } from '../engine/blackhole/graph.js';
import type { Edge, MapGraph } from '../engine/blackhole/types';
import { colorOf, familyOf, type NodeFamily } from './palette';

export type GroupBy = 'project' | 'family';

export interface AdaptOptions {
  groupBy: GroupBy;
  /** Families to show; empty = all. */
  families?: ReadonlySet<NodeFamily>;
  /** Bounded subgraph: the renderer is tuned for hundreds of stars, not tens of thousands. */
  maxNodes?: number;
  projects?: Project[];
}

export interface AdaptedGraph {
  map: MapGraph;
  /** Same order as map.nodes. */
  source: GraphNode[];
  /** Same order as map.edges. */
  sourceEdges: GraphEdge[];
  indexById: Map<string, number>;
  hidden: number;
}

export const ERROR_RED = '#ff4d5e';

const FAMILY_NAMES: Record<NodeFamily, string> = {
  script: 'Scripts', code: 'Código', solution: 'Soluciones', error: 'Errores', doc: 'Docs', memory: 'Memoria', archived: 'Archivo',
};

export function adaptGraph(graph: Graph, options: AdaptOptions): AdaptedGraph {
  const { groupBy, families, maxNodes = 400, projects = [] } = options;
  const projectName = new Map(projects.map(p => [p.id, p.name]));
  const visible = graph.nodes.filter(n => !families?.size || families.has(familyOf(n.kind)));

  // Degree over the filtered set, then keep the most connected/heaviest nodes.
  const ids = new Set(visible.map(n => n.id));
  const degree = new Map<string, number>();
  for (const e of graph.edges) {
    if (!ids.has(e.source) || !ids.has(e.target) || e.source === e.target) continue;
    degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
    degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
  }
  // 0 = no limit.
  const ranked = maxNodes > 0 && visible.length > maxNodes
    ? [...visible].sort((a, b) => (degree.get(b.id) ?? 0) + b.weight - ((degree.get(a.id) ?? 0) + a.weight) || a.id.localeCompare(b.id)).slice(0, maxNodes)
    : visible;
  // Stable order by id so updates keep star positions.
  const source = [...ranked].sort((a, b) => a.id.localeCompare(b.id));
  const indexById = new Map(source.map((n, i) => [n.id, i]));

  const seen = new Set<string>();
  const edges: Edge[] = [];
  const sourceEdges: GraphEdge[] = [];
  for (const e of graph.edges) {
    const a = indexById.get(e.source), b = indexById.get(e.target);
    if (a === undefined || b === undefined || a === b) continue;
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (seen.has(key)) continue;
    seen.add(key);
    edges.push([a, b]);
    sourceEdges.push(e);
  }
  const deg = new Array<number>(source.length).fill(0);
  for (const [a, b] of edges) { deg[a]!++; deg[b]!++; }

  const groupOf = (n: GraphNode) => groupBy === 'project'
    ? projectName.get(n.project_id) ?? n.project_id
    : FAMILY_NAMES[familyOf(n.kind)];
  const groups = source.map(groupOf);
  const { regions, regionOf } = buildRegions(groups);

  // Membership lines: a node with no real relation is drawn linked to its group's most connected node, so every
  // project reads as one fan. Appended after the real edges and never listed as relations (no sourceEdges entry).
  const hubOf = new Map<string, number>();
  groups.forEach((g, i) => { const h = hubOf.get(g); if (h === undefined || deg[i]! > deg[h]!) hubOf.set(g, i); });
  groups.forEach((g, i) => { const h = hubOf.get(g)!; if (deg[i] === 0 && h !== i) edges.push([h, i]); });

  return {
    map: {
      nodes: source.map((n, i) => ({
        title: n.label,
        region: regionOf(groups[i]!),
        path: n.id,
        degree: deg[i]!,
        category: n.kind,
        pin: familyOf(n.kind) === 'script',
        // Scripts with syntax errors glow red so they stand out in the universe.
        color: n.errors ? ERROR_RED : colorOf(n.kind),
      })),
      edges,
      regions,
    },
    source,
    sourceEdges,
    indexById,
    hidden: graph.nodes.length - source.length,
  };
}

/** Neighbours of a node in the adapted graph (for the inspector and relation highlighting). */
export function neighboursOf(adapted: AdaptedGraph, index: number): { node: GraphNode; edge: GraphEdge }[] {
  const out: { node: GraphNode; edge: GraphEdge }[] = [];
  adapted.map.edges.forEach(([a, b], k) => {
    const other = a === index ? b : b === index ? a : -1;
    if (other >= 0 && k < adapted.sourceEdges.length) out.push({ node: adapted.source[other]!, edge: adapted.sourceEdges[k]! });
  });
  return out;
}
