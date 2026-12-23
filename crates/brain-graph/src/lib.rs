use brain_core::*;
use brain_memory::Database;
use rusqlite::params;
use serde::Serialize;
use std::collections::{HashMap, HashSet, VecDeque};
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
    /// Memory creation time, or the file's last modification for code (RFC3339). Drives the timeline.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub created_at: Option<String>,
    /// Syntax errors in the script (0 = none). Scripts with errors are drawn red.
    #[serde(skip_serializing_if = "is_zero")]
    pub errors: u32,
    /// Other functions with the same body (normalised whitespace), anywhere in the scope.
    #[serde(skip_serializing_if = "is_zero")]
    pub duplicates: u32,
}
fn is_zero(n: &u32) -> bool {
    *n == 0
}
impl Node {
    fn new(id: String, project_id: String, kind: MemoryKind, label: String) -> Self {
        Node {
            id,
            project_id,
            kind,
            label,
            created_at: None,
            errors: 0,
            duplicates: 0,
        }
    }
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
    // No fixed cap: memories are read page by page (100 each) up to `max` (the desktop asks for everything).
    let mut nodes: Vec<Node> = Vec::new();
    let mut cursor = None;
    let truncated = loop {
        let page = db.list_view(MemoryViewRequest {
            project_id: project.clone(),
            kind: None,
            state: Some(MemoryState::Active),
            limit: 100,
            cursor,
        })?;
        for m in page.items {
            if nodes.len() < max as usize {
                nodes.push(Node {
                    created_at: Some(m.created_at),
                    ..Node::new(m.id, m.project_id, m.kind, m.title)
                });
            }
        }
        if nodes.len() >= max as usize {
            break page.next_cursor.is_some();
        }
        match page.next_cursor {
            Some(c) => cursor = Some(c),
            None => break false,
        }
    };
    let ids: HashSet<_> = nodes.iter().map(|n| n.id.as_str()).collect();
    let c = db.connect()?;
    let mut edges = Vec::new();
    // One query for all memory edges in scope (it was one query per node), filtered to the visible nodes.
    let mut s = c
        .prepare("SELECT source,target,kind,provenance,confidence FROM graph_edges WHERE ?1 IS NULL OR project_id=?1 ORDER BY source,target,kind")
        .map_err(internal)?;
    let rows = s
        .query_map(params![project_scope], |r| {
            Ok(Edge {
                source: r.get(0)?,
                target: r.get(1)?,
                kind: r.get(2)?,
                provenance: r.get(3)?,
                confidence: r.get(4)?,
            })
        })
        .map_err(internal)?;
    for edge in rows {
        let edge = edge.map_err(internal)?;
        if edges.len() >= (max as usize).saturating_mul(4).max(300) {
            break;
        }
        if ids.contains(edge.source.as_str()) && ids.contains(edge.target.as_str()) {
            edges.push(edge);
        }
    }
    drop(s);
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
            created_at: Some(m.created_at),
            ..Node::new(m.id, m.project_id, m.kind, m.title)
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
        .prepare("SELECT f.project_id,f.path,f.analysis,f.body,p.root FROM code_files f JOIN projects p ON p.id=f.project_id WHERE ?1 IS NULL OR f.project_id=?1 ORDER BY f.project_id,f.path")
        .map_err(internal)?;
    let full: Vec<(String, String, String, String, String)> = s
        .query_map(params![project], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })
        .map_err(internal)?
        .collect::<std::result::Result<_, _>>()
        .map_err(internal)?;
    let rows: Vec<(String, String, String)> = full
        .iter()
        .map(|(p, path, a, _, _)| (p.clone(), path.clone(), a.clone()))
        .collect();
    let bodies: HashMap<(&str, &str), (&str, &str)> = full
        .iter()
        .map(|(p, path, _, body, root)| {
            ((p.as_str(), path.as_str()), (body.as_str(), root.as_str()))
        })
        .collect();
    // Duplicate functions: same body after trimming each line, at least 3 lines and 60 characters.
    let mut by_body: HashMap<u64, Vec<String>> = HashMap::new();
    let first_node = nodes.len();
    let file_id = |p: &str, path: &str| format!("file:{p}:{path}");
    let files: HashSet<String> = rows.iter().map(|(p, path, _)| file_id(p, path)).collect();
    let cap = max as usize;
    let mut truncated = false;
    let edge = |source: String, target: String, kind: &str, provenance: &str| Edge {
        source,
        target,
        kind: kind.into(),
        provenance: provenance.into(),
        confidence: 1.0,
    };
    for (i, (project_id, path, analysis)) in rows.iter().enumerate() {
        // Every script keeps its own star: functions only use what is left after the remaining files.
        let reserve = rows.len() - i - 1;
        if nodes.len() >= cap {
            truncated = true;
            break;
        }
        let fid = file_id(project_id, path);
        let label = path.rsplit(['/', '\\']).next().unwrap_or(path).to_string();
        let a: serde_json::Value = serde_json::from_str(analysis).unwrap_or_default();
        let (body, root) = bodies[&(project_id.as_str(), path.as_str())];
        let modified = std::fs::metadata(std::path::Path::new(root).join(path))
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| {
                time::OffsetDateTime::from(t)
                    .format(&time::format_description::well_known::Rfc3339)
                    .ok()
            });
        let errors = a["syntax_errors"].as_u64().unwrap_or(0) as u32;
        nodes.push(Node {
            created_at: modified.clone(),
            errors,
            ..Node::new(fid.clone(), project_id.clone(), MemoryKind::Code, label)
        });
        let lines: Vec<&str> = body.lines().collect();
        for sym in a["symbols"].as_array().into_iter().flatten() {
            if !matches!(sym["kind"].as_str(), Some("function" | "local_function")) {
                continue;
            }
            let Some(name) = sym["name"].as_str() else {
                continue;
            };
            if nodes.len() + reserve >= cap {
                truncated = true;
                break;
            }
            let sid = format!("{fid}#{name}:{}", sym["start_line"]);
            let (from, to) = (
                sym["start_line"].as_u64().unwrap_or(1) as usize,
                sym["end_line"].as_u64().unwrap_or(0) as usize,
            );
            if to >= from + 2 && to <= lines.len() {
                let norm: String = lines[from - 1..to]
                    .iter()
                    .map(|l| l.trim())
                    .collect::<Vec<_>>()
                    .join("\n");
                if norm.len() >= 60 {
                    use std::hash::{Hash, Hasher};
                    let mut h = std::collections::hash_map::DefaultHasher::new();
                    norm.hash(&mut h);
                    by_body.entry(h.finish()).or_default().push(sid.clone());
                }
            }
            nodes.push(Node {
                created_at: modified.clone(),
                ..Node::new(
                    sid.clone(),
                    project_id.clone(),
                    MemoryKind::Function,
                    name.to_string(),
                )
            });
            edges.push(edge(fid.clone(), sid, "defines", "parsed"));
        }
        for req in a["requires"].as_array().into_iter().flatten() {
            let resolved = req["resolved_path"]
                .as_str()
                .map(|t| (file_id(project_id, t), "parsed", 1.0));
            // Roblox requires name instances, not paths: match the last name to a unique file of the project.
            let inferred = || {
                let name = require_target_name(req["expression"].as_str()?)?;
                let mut hits = rows
                    .iter()
                    .filter(|(p, path, _)| p == project_id && module_name(path) == name);
                let (_, path, _) = hits.next()?;
                hits.next()
                    .is_none()
                    .then(|| (file_id(project_id, path), "inferred", 0.7))
            };
            if let Some((target, provenance, confidence)) = resolved.or_else(inferred)
                && files.contains(&target)
                && target != fid
            {
                edges.push(Edge {
                    confidence,
                    ..edge(fid.clone(), target, "requires", provenance)
                });
            }
        }
    }
    for group in by_body.values().filter(|g| g.len() > 1) {
        let count = group.len() as u32 - 1;
        for n in nodes[first_node..]
            .iter_mut()
            .filter(|n| group.contains(&n.id))
        {
            n.duplicates = count;
        }
        for pair in group.windows(2) {
            edges.push(Edge {
                source: pair[0].clone(),
                target: pair[1].clone(),
                kind: "duplicate".into(),
                provenance: "parsed".into(),
                confidence: 1.0,
            });
        }
    }
    Ok(truncated)
}

/// Module name of a file: its stem, or the folder name for `init` files (Rojo convention).
fn module_name(path: &str) -> String {
    let parts: Vec<&str> = path.split('/').collect();
    let stem = parts
        .last()
        .map(|f| f.split('.').next().unwrap_or(f))
        .unwrap_or("");
    if stem.eq_ignore_ascii_case("init") && parts.len() > 1 {
        parts[parts.len() - 2].to_string()
    } else {
        stem.to_string()
    }
}

/// Last instance/module name in a require expression: `script.Parent.Utils`, `x:WaitForChild("Utils")`, `"./Utils"`.
fn require_target_name(expression: &str) -> Option<String> {
    const SKIP: [&str; 8] = [
        "WaitForChild",
        "FindFirstChild",
        "GetService",
        "Parent",
        "script",
        "game",
        "luau",
        "lua",
    ];
    expression
        .split(|c: char| !(c.is_alphanumeric() || c == '_'))
        .rfind(|t| !t.is_empty() && !SKIP.contains(t))
        .map(str::to_string)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn require_names() {
        assert_eq!(
            require_target_name("script.Parent.Utils").as_deref(),
            Some("Utils")
        );
        assert_eq!(
            require_target_name(r#"game:GetService("ReplicatedStorage"):WaitForChild("Net")"#)
                .as_deref(),
            Some("Net")
        );
        assert_eq!(
            require_target_name(r#""./shared/Maid.luau""#).as_deref(),
            Some("Maid")
        );
        assert_eq!(require_target_name("script.Parent"), None);
        assert_eq!(module_name("src/Shared/Maid.luau"), "Maid");
        assert_eq!(module_name("src/Net/init.lua"), "Net");
    }
}
