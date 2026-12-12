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
/// GUI overview only; MCP graph queries retain a mandatory project and focus.
pub fn overview(db: &Database, project: Option<String>, max: u32) -> Result<Graph> {
    let project_scope = project.clone();
    let page = db.list_view(MemoryViewRequest {
        project_id: project,
        kind: None,
        state: Some(MemoryState::Active),
        limit: max,
        cursor: None,
    })?;
    let truncated = page.next_cursor.is_some();
    let nodes: Vec<_> = page
        .items
        .into_iter()
        .map(|m| Node {
            id: m.id,
            project_id: m.project_id,
            kind: m.kind,
            label: m.title,
        })
        .collect();
    let ids: HashSet<_> = nodes.iter().map(|n| n.id.as_str()).collect();
    let c = db.connect()?;
    let mut edges = Vec::new();
    // One prepared statement for every node (it was re-prepared per node).
    let mut s=c.prepare_cached("SELECT source,target,kind,provenance,confidence FROM graph_edges WHERE project_id=?1 AND source=?2 ORDER BY target,kind LIMIT 300").map_err(internal)?;
    for node in &nodes {
        for edge in s
            .query_map(params![node.project_id, node.id], |r| {
                Ok(Edge {
                    source: r.get(0)?,
                    target: r.get(1)?,
                    kind: r.get(2)?,
                    provenance: r.get(3)?,
                    confidence: r.get(4)?,
                })
            })
            .map_err(internal)?
        {
            let edge = edge.map_err(internal)?;
            if ids.contains(edge.target.as_str()) && edges.len() < 300 {
                edges.push(edge);
            }
        }
    }
    let mut nodes = nodes;
    let code_truncated = add_code_nodes(&c, project_scope.as_deref(), max, &mut nodes, &mut edges)?;
    let truncated = truncated || code_truncated;
    Ok(Graph {
        nodes,
        edges,
        truncated,
    })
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

/// Indexed Luau files become `code` nodes and their functions `function` nodes (edge kind `defines`);
/// resolved requires link file to file. Ids are prefixed so they never collide with memory UUIDs.
fn add_code_nodes(
    c: &rusqlite::Connection,
    project: Option<&str>,
    max: u32,
    nodes: &mut Vec<Node>,
    edges: &mut Vec<Edge>,
) -> Result<bool> {
    let mut s = c
        .prepare("SELECT project_id,path,analysis FROM code_files WHERE ?1 IS NULL OR project_id=?1 ORDER BY project_id,path")
        .map_err(internal)?;
    let rows: Vec<(String, String, String)> = s
        .query_map(params![project], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .map_err(internal)?
        .collect::<std::result::Result<_, _>>()
        .map_err(internal)?;
    let file_id = |p: &str, path: &str| format!("file:{p}:{path}");
    let files: HashSet<String> = rows.iter().map(|(p, path, _)| file_id(p, path)).collect();
    let cap = max as usize;
    let mut truncated = false;
    let edge = |source: String, target: String, kind: &str, provenance: &str| Edge {
        source, target, kind: kind.into(), provenance: provenance.into(), confidence: 1.0,
    };
    for (project_id, path, analysis) in &rows {
        if nodes.len() >= cap {
            truncated = true;
            break;
        }
        let fid = file_id(project_id, path);
        let label = path.rsplit(['/', '\\']).next().unwrap_or(path).to_string();
        nodes.push(Node { id: fid.clone(), project_id: project_id.clone(), kind: MemoryKind::Code, label });
        let a: serde_json::Value = serde_json::from_str(analysis).unwrap_or_default();
        for sym in a["symbols"].as_array().into_iter().flatten() {
            if !matches!(sym["kind"].as_str(), Some("function" | "local_function")) {
                continue;
            }
            let Some(name) = sym["name"].as_str() else { continue };
            if nodes.len() >= cap {
                truncated = true;
                break;
            }
            let sid = format!("{fid}#{name}:{}", sym["start_line"]);
            nodes.push(Node { id: sid.clone(), project_id: project_id.clone(), kind: MemoryKind::Function, label: name.to_string() });
            edges.push(edge(fid.clone(), sid, "defines", "parsed"));
        }
        for req in a["requires"].as_array().into_iter().flatten() {
            let resolved = req["resolved_path"].as_str().map(|t| (file_id(project_id, t), "parsed", 1.0));
            // Roblox requires name instances, not paths: match the last name to a unique file of the project.
            let inferred = || {
                let name = require_target_name(req["expression"].as_str()?)?;
                let mut hits = rows.iter().filter(|(p, path, _)| p == project_id && module_name(path) == name);
                let (_, path, _) = hits.next()?;
                hits.next().is_none().then(|| (file_id(project_id, path), "inferred", 0.7))
            };
            if let Some((target, provenance, confidence)) = resolved.or_else(inferred) {
                if files.contains(&target) && target != fid {
                    edges.push(Edge { confidence, ..edge(fid.clone(), target, "requires", provenance) });
                }
            }
        }
    }
    Ok(truncated)
}

/// Module name of a file: its stem, or the folder name for `init` files (Rojo convention).
fn module_name(path: &str) -> String {
    let parts: Vec<&str> = path.split('/').collect();
    let stem = parts.last().map(|f| f.split('.').next().unwrap_or(f)).unwrap_or("");
    if stem.eq_ignore_ascii_case("init") && parts.len() > 1 {
        parts[parts.len() - 2].to_string()
    } else {
        stem.to_string()
    }
}

/// Last instance/module name in a require expression: `script.Parent.Utils`, `x:WaitForChild("Utils")`, `"./Utils"`.
fn require_target_name(expression: &str) -> Option<String> {
    const SKIP: [&str; 8] = ["WaitForChild", "FindFirstChild", "GetService", "Parent", "script", "game", "luau", "lua"];
    expression
        .split(|c: char| !(c.is_alphanumeric() || c == '_'))
        .filter(|t| !t.is_empty() && !SKIP.contains(t))
        .last()
        .map(str::to_string)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn require_names() {
        assert_eq!(require_target_name("script.Parent.Utils").as_deref(), Some("Utils"));
        assert_eq!(require_target_name(r#"game:GetService("ReplicatedStorage"):WaitForChild("Net")"#).as_deref(), Some("Net"));
        assert_eq!(require_target_name(r#""./shared/Maid.luau""#).as_deref(), Some("Maid"));
        assert_eq!(require_target_name("script.Parent"), None);
        assert_eq!(module_name("src/Shared/Maid.luau"), "Maid");
        assert_eq!(module_name("src/Net/init.lua"), "Net");
    }
}
