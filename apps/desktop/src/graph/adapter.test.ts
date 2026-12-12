import { describe, expect, it } from 'vitest';
import type { Graph } from '../api/contracts';
import { adaptGraph, ERROR_RED, neighboursOf } from './adapter';
import { FAMILY_COLORS, familyOf } from './palette';

const graph: Graph = {
  nodes: [
    { id: 'b', project_id: 'p1', kind: 'function', label: 'B', weight: 1 },
    { id: 'a', project_id: 'p1', kind: 'script', label: 'A', weight: 1 },
    { id: 'c', project_id: 'p2', kind: 'decision', label: 'C', weight: 1 },
    { id: 'd', project_id: 'p2', kind: 'error', label: 'D', weight: 1 },
  ],
  edges: [
    { source: 'a', target: 'b', kind: 'require', provenance: 'ast', confidence: 1 },
    { source: 'b', target: 'a', kind: 'require', provenance: 'ast', confidence: 1 }, // duplicate, reversed
    { source: 'a', target: 'a', kind: 'self', provenance: 'ast', confidence: 1 }, // self loop
    { source: 'c', target: 'a', kind: 'mentions', provenance: 'heuristic', confidence: 0.4 },
    { source: 'x', target: 'a', kind: 'require', provenance: 'ast', confidence: 1 }, // dangling
  ],
};

describe('adaptGraph', () => {
  it('orders nodes by id, dedupes edges and drops self loops and dangling ends', () => {
    const r = adaptGraph(graph, { groupBy: 'project', projects: [{ id: 'p1', name: 'One', root: '', created_at: '', index_state: 'ready' }] });
    expect(r.source.map(n => n.id)).toEqual(['a', 'b', 'c', 'd']);
    // [2, 3]: d has no relation, so it gets a membership line to c, the hub of its project.
    expect(r.map.edges).toEqual([[0, 1], [2, 0], [2, 3]]);
    expect(r.sourceEdges).toHaveLength(2);
    expect(neighboursOf(r, 3)).toEqual([]);
    expect(r.map.nodes[0]).toMatchObject({ title: 'A', region: 'One', path: 'a', degree: 2, color: FAMILY_COLORS.script });
    expect(r.map.nodes[2]!.region).toBe('p2');
    expect(Object.keys(r.map.regions).sort()).toEqual(['One', 'p2']);
    expect(r.hidden).toBe(0);
  });

  it('filters by family and caps to the most connected nodes', () => {
    const onlyCode = adaptGraph(graph, { groupBy: 'family', families: new Set(['script', 'code']) });
    expect(onlyCode.source.map(n => n.id)).toEqual(['a', 'b']);
    const capped = adaptGraph(graph, { groupBy: 'family', maxNodes: 2 });
    expect(capped.source.map(n => n.id)).toEqual(['a', 'b']);
    expect(capped.hidden).toBe(2);
  });

  it('never creates more than six regions', () => {
    const many: Graph = { nodes: Array.from({ length: 10 }, (_, i) => ({ id: `n${i}`, project_id: `p${i}`, kind: 'script', label: '', weight: 1 })), edges: [] };
    expect(Object.keys(adaptGraph(many, { groupBy: 'project' }).map.regions).length).toBeLessThanOrEqual(6);
  });

  it('lists neighbours with their edge provenance', () => {
    const r = adaptGraph(graph, { groupBy: 'project' });
    expect(neighboursOf(r, 0).map(x => [x.node.id, x.edge.provenance])).toEqual([['b', 'ast'], ['c', 'heuristic']]);
  });
});

describe('palette', () => {
  it('maps kinds to the product palette', () => {
    expect(familyOf('script')).toBe('script');
    expect(familyOf('module')).toBe('code');
    expect(familyOf('solution')).toBe('solution');
    expect(familyOf('bug')).toBe('error');
    expect(familyOf('note')).toBe('doc');
    expect(familyOf('decision')).toBe('memory');
    expect(familyOf('decision', 'archived')).toBe('archived');
  });
});

describe('error highlighting', () => {
  it('paints scripts with syntax errors red', () => {
    const r = adaptGraph({ nodes: [{ id: 'x', project_id: 'p', kind: 'code', label: 'X', weight: 1, errors: 2 }, { id: 'y', project_id: 'p', kind: 'code', label: 'Y', weight: 1 }], edges: [] }, { groupBy: 'project' });
    expect(r.map.nodes[0]!.color).toBe(ERROR_RED);
    expect(r.map.nodes[1]!.color).not.toBe(ERROR_RED);
  });
});
