use brain_core::*;
use brain_memory::Database;
use rusqlite::params;
use serde::Serialize;
use std::collections::{HashSet, VecDeque};
#[derive(Debug, Serialize)]
pub struct Edge {
    pub source: String,
    pub target: String,
    pub kind: String,
    pub provenance: String,
    pub confidence: f64,
}
#[derive(Debug, Serialize)]
pub struct Node {
    pub id: String,
    pub project_id: String,
    pub kind: MemoryKind,
    pub label: String,
}
#[derive(Debug, Serialize)]
pub struct Graph {
    pub nodes: Vec<Node>,
    pub edges: Vec<Edge>,
    pub truncated: bool,
}
pub fn link(db: &Database, project: &str, source: &str, target: &str, kind: &str) -> Result<()> {
    db.get(project, source)?;
    db.get(project, target)?;
    if kind.is_empty() || kind.len() > 64 || source == target {
        return Err(error(
            "invalid_relation",
            "Relation kind 1..64 bytes; distinct endpoints required",
        ));
    }
    db.connect()?.execute("INSERT OR IGNORE INTO graph_edges(project_id,source,target,kind,provenance,confidence) VALUES (?1,?2,?3,?4,'explicit_user',1.0)",params![project,source,target,kind]).map_err(internal)?;
    Ok(())
}
pub fn query(db: &Database, project: &str, focus: &str, depth: u32, max: u32) -> Result<Graph> {
    limit(max)?;
    if depth > 3 {
        return Err(error("invalid_depth", "Depth must be 0..3"));
    }
    db.get(project, focus)?;
    let c = db.connect()?;
    let mut nodes = Vec::new();
    let mut edges = Vec::new();
    let mut visited = HashSet::new();
    let mut queue = VecDeque::from([(focus.to_owned(), 0)]);
    let mut truncated = false;
    while let Some((id, d)) = queue.pop_front() {
        if !visited.insert(id.clone()) {
            continue;
        }
        if nodes.len() >= max as usize {
            truncated = true;
            break;
        }
        let m = db.get(project, &id)?;
        nodes.push(Node {
            id: m.id,
            project_id: m.project_id,
            kind: m.kind,
            label: m.title,
        });
        if d >= depth {
            continue;
        }
        let mut s=c.prepare("SELECT source,target,kind,provenance,confidence FROM graph_edges WHERE project_id=?1 AND (source=?2 OR target=?2) ORDER BY source,target,kind LIMIT 101").map_err(internal)?;
        let rows = s
            .query_map(params![project, id], |r| {
                Ok(Edge {
                    source: r.get(0)?,
                    target: r.get(1)?,
                    kind: r.get(2)?,
                    provenance: r.get(3)?,
                    confidence: r.get(4)?,
                })
            })
            .map_err(internal)?;
        for (i, e) in rows.enumerate() {
            let e = e.map_err(internal)?;
            if i == 100 {
                truncated = true;
                break;
            }
            queue.push_back((
                if e.source == id {
                    e.target.clone()
                } else {
                    e.source.clone()
                },
                d + 1,
            ));
            if edges.len() < 300
                && !edges.iter().any(|x: &Edge| {
                    x.source == e.source && x.target == e.target && x.kind == e.kind
                })
            {
                edges.push(e);
            }
        }
    }
    let ids: HashSet<_> = nodes.iter().map(|n| n.id.as_str()).collect();
    edges.retain(|e| ids.contains(e.source.as_str()) && ids.contains(e.target.as_str()));
    Ok(Graph {
        nodes,
        edges,
        truncated,
    })
}
