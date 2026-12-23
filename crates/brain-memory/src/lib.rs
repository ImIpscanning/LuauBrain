use brain_core::*;
use rusqlite::{Connection, OptionalExtension, params};
use sha2::{Digest, Sha256};
use std::{
    path::{Path, PathBuf},
    time::Duration,
};

#[derive(Debug, Clone)]
pub struct Database {
    path: PathBuf,
}
fn encode(value: &impl serde::Serialize) -> Result<String> {
    serde_json::to_string(value).map_err(internal)
}
fn decode<T: serde::de::DeserializeOwned>(value: &str) -> Result<T> {
    serde_json::from_str(value).map_err(internal)
}
fn fingerprint(input: &StoreMemory) -> Result<String> {
    // Order-independent tags; provenance participates so distinct sources are not lost.
    let mut input = input.clone();
    input.tags.sort();
    input.tags.dedup();
    input.source_refs.sort();
    input.source_refs.dedup();
    Ok(format!("{:x}", Sha256::digest(encode(&input)?.as_bytes())))
}
impl Database {
    pub fn open(path: impl AsRef<Path>) -> Result<Self> {
        let path = path.as_ref();
        if !path.is_absolute() {
            return Err(error("invalid_path", "Database path must be absolute"));
        }
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(internal)?;
        }
        let db = Self {
            path: path.to_path_buf(),
        };
        let mut c = db.connect()?;
        c.pragma_update(None, "journal_mode", "WAL")
            .map_err(internal)?;
        let tx = c
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(internal)?;
        let version: u32 = tx
            .pragma_query_value(None, "user_version", |r| r.get(0))
            .map_err(internal)?;
        if version > 1 {
            return Err(error(
                "newer_database",
                "Database was created by a newer LuauBrain",
            ));
        }
        if version == 0 {
            tx.execute_batch(include_str!("schema.sql"))
                .map_err(internal)?;
            tx.pragma_update(None, "user_version", 1)
                .map_err(internal)?;
        }
        tx.commit().map_err(internal)?;
        Ok(db)
    }
    pub fn path(&self) -> &Path {
        &self.path
    }
    pub fn connect(&self) -> Result<Connection> {
        let c = Connection::open(&self.path).map_err(internal)?;
        c.busy_timeout(Duration::from_secs(5)).map_err(internal)?;
        c.pragma_update(None, "foreign_keys", true)
            .map_err(internal)?;
        c.pragma_update(None, "secure_delete", true)
            .map_err(internal)?;
        // WAL makes NORMAL durable against app crashes; temp tables and a larger page cache stay in memory.
        c.pragma_update(None, "synchronous", "NORMAL")
            .map_err(internal)?;
        c.pragma_update(None, "temp_store", "MEMORY")
            .map_err(internal)?;
        c.pragma_update(None, "cache_size", -16000)
            .map_err(internal)?;
        Ok(c)
    }
    // Only trusted GUI/CLI registration, never a model-controlled MCP path.
    pub fn add_project(&self, name: &str, root: &Path) -> Result<Project> {
        if name.trim().is_empty() || name.len() > 128 {
            return Err(error("invalid_input", "Project name 1..128 bytes"));
        }
        let root = root
            .canonicalize()
            .map_err(|_| error("invalid_path", "Project directory unavailable"))?;
        if !root.is_dir() {
            return Err(error("invalid_path", "Root must be a directory"));
        }
        let c = self.connect()?;
        if let Some(p) = c
            .query_row(
                "SELECT data FROM projects WHERE root=?1",
                [root.to_string_lossy()],
                |r| r.get::<_, String>(0),
            )
            .optional()
            .map_err(internal)?
        {
            return decode(&p);
        }
        let project = Project {
            id: id(),
            name: name.into(),
            root,
            created_at: now(),
        };
        c.execute(
            "INSERT INTO projects(id,root,data) VALUES (?1,?2,?3)",
            params![
                project.id,
                project.root.to_string_lossy(),
                encode(&project)?
            ],
        )
        .map_err(internal)?;
        Ok(project)
    }
    pub fn project(&self, project_id: &str) -> Result<Project> {
        validate_id(project_id)?;
        let data = self
            .connect()?
            .query_row("SELECT data FROM projects WHERE id=?1", [project_id], |r| {
                r.get::<_, String>(0)
            })
            .optional()
            .map_err(internal)?;
        decode(&data.ok_or_else(|| error("not_found", "Project not found"))?)
    }
    /// Removes a project and everything LuauBrain stored for it (memories, history, index, edges).
    /// Files on disk are never touched.
    pub fn remove_project(&self, project_id: &str) -> Result<()> {
        self.project(project_id)?;
        let mut c = self.connect()?;
        let tx = c
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(internal)?;
        for sql in [
            "DELETE FROM graph_edges WHERE project_id=?1",
            "DELETE FROM memory_versions WHERE memory_id IN (SELECT id FROM memories WHERE project_id=?1)",
            "DELETE FROM memories WHERE project_id=?1",
            "DELETE FROM code_files WHERE project_id=?1",
            "DELETE FROM audit WHERE project_id=?1",
            "DELETE FROM projects WHERE id=?1",
        ] {
            tx.execute(sql, [project_id]).map_err(internal)?;
        }
        tx.commit().map_err(internal)
    }
    pub fn projects(&self) -> Result<Vec<Project>> {
        let c = self.connect()?;
        let mut s = c
            .prepare("SELECT data FROM projects ORDER BY id LIMIT 100")
            .map_err(internal)?;
        s.query_map([], |r| r.get::<_, String>(0))
            .map_err(internal)?
            .map(|r| decode(&r.map_err(internal)?))
            .collect()
    }
    pub fn store(&self, input: StoreMemory) -> Result<Memory> {
        input.validate()?;
        self.project(&input.project_id)?;
        let hash = fingerprint(&input)?;
        let mut c = self.connect()?;
        let tx = c
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(internal)?;
        if let Some(data) = tx
            .query_row(
                "SELECT data FROM memories WHERE project_id=?1 AND fingerprint=?2",
                params![input.project_id, hash],
                |r| r.get::<_, String>(0),
            )
            .optional()
            .map_err(internal)?
        {
            return decode(&data);
        }
        let timestamp = now();
        let m = Memory {
            id: id(),
            project_id: input.project_id,
            kind: input.kind,
            title: input.title,
            body: input.body,
            tags: input.tags,
            source_refs: input.source_refs,
            created_at: timestamp.clone(),
            updated_at: timestamp,
            revision: 1,
            state: MemoryState::Active,
        };
        tx.execute("INSERT INTO memories(id,project_id,kind,title,body,data,fingerprint,state) VALUES (?1,?2,?3,?4,?5,?6,?7,'active')", params![m.id,m.project_id,encode(&m.kind)?,m.title,m.body,encode(&m)?,hash]).map_err(internal)?;
        tx.execute(
            "INSERT INTO audit(project_id,entity_id,action,at) VALUES (?1,?2,'store',?3)",
            params![m.project_id, m.id, m.updated_at],
        )
        .map_err(internal)?;
        tx.commit().map_err(internal)?;
        Ok(m)
    }
    pub fn get(&self, project: &str, id: &str) -> Result<Memory> {
        validate_id(project)?;
        validate_id(id)?;
        let data = self
            .connect()?
            .query_row(
                "SELECT data FROM memories WHERE project_id=?1 AND id=?2",
                params![project, id],
                |r| r.get::<_, String>(0),
            )
            .optional()
            .map_err(internal)?;
        decode(&data.ok_or_else(|| error("not_found", "Memory not found in this project"))?)
    }
    pub fn update(&self, input: MemoryUpdate) -> Result<Memory> {
        input.memory.validate()?;
        validate_id(&input.id)?;
        let mut c = self.connect()?;
        let tx = c
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(internal)?;
        let raw = tx
            .query_row(
                "SELECT data FROM memories WHERE project_id=?1 AND id=?2",
                params![input.memory.project_id, input.id],
                |r| r.get::<_, String>(0),
            )
            .optional()
            .map_err(internal)?
            .ok_or_else(|| error("not_found", "Memory not found in this project"))?;
        let mut m: Memory = decode(&raw)?;
        if m.revision != input.expected_revision {
            return Err(error("revision_conflict", "Re-read memory before updating"));
        }
        let hash = fingerprint(&input.memory)?;
        let duplicate: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM memories WHERE project_id=?1 AND fingerprint=?2 AND id<>?3)",params![m.project_id,hash,m.id],|r|r.get(0)).map_err(internal)?;
        if duplicate {
            return Err(error(
                "duplicate_memory",
                "Another memory already has this content and provenance",
            ));
        }
        tx.execute(
            "INSERT INTO memory_versions(memory_id,revision,data) VALUES (?1,?2,?3)",
            params![m.id, m.revision, raw],
        )
        .map_err(internal)?;
        m.kind = input.memory.kind;
        m.title = input.memory.title;
        m.body = input.memory.body;
        m.tags = input.memory.tags;
        m.source_refs = input.memory.source_refs;
        m.updated_at = now();
        m.revision += 1;
        tx.execute("UPDATE memories SET kind=?1,title=?2,body=?3,data=?4,fingerprint=?5 WHERE id=?6 AND project_id=?7",params![encode(&m.kind)?,m.title,m.body,encode(&m)?,hash,m.id,m.project_id]).map_err(internal)?;
        tx.execute(
            "INSERT INTO audit(project_id,entity_id,action,at) VALUES (?1,?2,'update',?3)",
            params![m.project_id, m.id, m.updated_at],
        )
        .map_err(internal)?;
        tx.commit().map_err(internal)?;
        Ok(m)
    }
    pub fn set_archived(
        &self,
        project: &str,
        id: &str,
        revision: u32,
        archived: bool,
    ) -> Result<Memory> {
        validate_id(project)?;
        validate_id(id)?;
        let mut c = self.connect()?;
        let tx = c
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(internal)?;
        let raw = tx
            .query_row(
                "SELECT data FROM memories WHERE project_id=?1 AND id=?2",
                params![project, id],
                |r| r.get::<_, String>(0),
            )
            .optional()
            .map_err(internal)?
            .ok_or_else(|| error("not_found", "Memory not found"))?;
        let mut m: Memory = decode(&raw)?;
        if m.revision != revision {
            return Err(error(
                "revision_conflict",
                "Re-read memory before archiving",
            ));
        }
        tx.execute(
            "INSERT INTO memory_versions(memory_id,revision,data) VALUES (?1,?2,?3)",
            params![m.id, m.revision, raw],
        )
        .map_err(internal)?;
        m.state = if archived {
            MemoryState::Archived
        } else {
            MemoryState::Active
        };
        m.revision += 1;
        m.updated_at = now();
        tx.execute(
            "UPDATE memories SET state=?1,data=?2 WHERE project_id=?3 AND id=?4",
            params![
                if archived { "archived" } else { "active" },
                encode(&m)?,
                project,
                id
            ],
        )
        .map_err(internal)?;
        tx.execute(
            "INSERT INTO audit(project_id,entity_id,action,at) VALUES (?1,?2,?3,?4)",
            params![
                project,
                id,
                if archived { "archive" } else { "restore" },
                now()
            ],
        )
        .map_err(internal)?;
        tx.commit().map_err(internal)?;
        Ok(m)
    }
    pub fn delete(&self, project: &str, id: &str, confirm: bool) -> Result<()> {
        if !confirm {
            return Err(error(
                "confirmation_required",
                "Permanent deletion requires confirm=true",
            ));
        }
        validate_id(project)?;
        validate_id(id)?;
        let mut c = self.connect()?;
        let tx = c
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
            .map_err(internal)?;
        let n = tx
            .execute(
                "DELETE FROM memories WHERE project_id=?1 AND id=?2",
                params![project, id],
            )
            .map_err(internal)?;
        if n == 0 {
            return Err(error("not_found", "Memory not found in this project"));
        }
        tx.execute(
            "INSERT INTO audit(project_id,entity_id,action,at) VALUES (?1,?2,'delete',?3)",
            params![project, id, now()],
        )
        .map_err(internal)?;
        tx.commit().map_err(internal)?;
        Ok(())
    }
    pub fn list(&self, req: ListRequest) -> Result<Page<Memory>> {
        self.list_view(MemoryViewRequest {
            project_id: Some(req.project_id),
            kind: None,
            state: if req.include_archived {
                None
            } else {
                Some(MemoryState::Active)
            },
            limit: req.limit,
            cursor: req.cursor,
        })
    }
    pub fn list_view(&self, req: MemoryViewRequest) -> Result<Page<Memory>> {
        if let Some(project) = &req.project_id {
            self.project(project)?;
        }
        limit(req.limit)?;
        let cursor = req.cursor.unwrap_or_default();
        if !cursor.is_empty() {
            validate_id(&cursor)?;
        }
        let c = self.connect()?;
        let mut s=c.prepare("SELECT data FROM memories WHERE (?1 IS NULL OR project_id=?1) AND id>?2 AND (?3 IS NULL OR state=?3) AND (?5 IS NULL OR kind=?5) ORDER BY id LIMIT ?4").map_err(internal)?;
        let mut items: Vec<Memory> = s
            .query_map(
                params![
                    req.project_id,
                    cursor,
                    req.state.map(|s| if s == MemoryState::Active {
                        "active"
                    } else {
                        "archived"
                    }),
                    req.limit + 1,
                    req.kind.as_ref().map(encode).transpose()?
                ],
                |r| r.get::<_, String>(0),
            )
            .map_err(internal)?
            .map(|r| decode(&r.map_err(internal)?))
            .collect::<Result<_>>()?;
        let next_cursor = if items.len() > req.limit as usize {
            items.pop();
            items.last().map(|m| m.id.clone())
        } else {
            None
        };
        Ok(Page {
            items,
            next_cursor,
            schema_version: SCHEMA_VERSION,
        })
    }
    pub fn search(&self, req: SearchRequest) -> Result<Page<SearchHit>> {
        self.search_view(SearchViewRequest {
            project_id: Some(req.project_id),
            query: req.query,
            kinds: req.kind.map(|kind| vec![kind]),
            limit: req.limit,
            cursor: req.cursor,
        })
    }
    pub fn search_view(&self, req: SearchViewRequest) -> Result<Page<SearchHit>> {
        if let Some(project) = &req.project_id {
            self.project(project)?;
        }
        limit(req.limit)?;
        if req.query.trim().is_empty() || req.query.len() > 512 {
            return Err(error("invalid_query", "Query must contain 1..512 bytes"));
        }
        let offset: u32 = match req.cursor {
            Some(c) => c
                .strip_prefix("v1:")
                .and_then(|n| n.parse().ok())
                .filter(|n| *n <= 100_000)
                .ok_or_else(|| error("invalid_cursor", "Invalid search cursor"))?,
            None => 0,
        };
        // Quote terms: user text is never interpreted as FTS operators or SQL.
        let terms: Vec<_> = req
            .query
            .split_whitespace()
            .take(32)
            .map(|t| format!("\"{}\"", t.replace('"', "\"\"")))
            .collect();
        let query = terms.join(" AND ");
        let c = self.connect()?;
        let mut s=c.prepare("SELECT m.data,bm25(memory_fts) FROM memory_fts JOIN memories m ON m.rowid=memory_fts.rowid WHERE memory_fts MATCH ?1 AND (?2 IS NULL OR m.project_id=?2) AND m.state='active' AND (?3 IS NULL OR json_extract(m.kind,'$') IN (SELECT value FROM json_each(?3))) ORDER BY bm25(memory_fts),m.id LIMIT ?4 OFFSET ?5").map_err(internal)?;
        if req
            .kinds
            .as_ref()
            .is_some_and(|k| k.is_empty() || k.len() > 16)
        {
            return Err(error("invalid_input", "Expected 1..16 search kinds"));
        }
        let kind = req.kinds.as_ref().map(encode).transpose()?;
        let mut items: Vec<SearchHit> = s
            .query_map(
                params![query, req.project_id, kind, req.limit + 1, offset],
                |r| Ok((r.get::<_, String>(0)?, r.get::<_, f64>(1)?)),
            )
            .map_err(internal)?
            .map(|r| {
                let (d, score) = r.map_err(internal)?;
                Ok(SearchHit {
                    memory: decode(&d)?,
                    score: -score,
                })
            })
            .collect::<Result<_>>()?;
        let next_cursor = if items.len() > req.limit as usize {
            items.pop();
            Some(format!("v1:{}", offset + req.limit))
        } else {
            None
        };
        Ok(Page {
            items,
            next_cursor,
            schema_version: SCHEMA_VERSION,
        })
    }
    pub fn memory_project(&self, id: &str) -> Result<String> {
        validate_id(id)?;
        self.connect()?
            .query_row("SELECT project_id FROM memories WHERE id=?1", [id], |r| {
                r.get(0)
            })
            .optional()
            .map_err(internal)?
            .ok_or_else(|| error("not_found", "Memory not found"))
    }
    pub fn stats(&self) -> Result<serde_json::Value> {
        let c = self.connect()?;
        let projects: i64 = c
            .query_row("SELECT count(*) FROM projects", [], |r| r.get(0))
            .map_err(internal)?;
        let files: i64 = c
            .query_row(
                "SELECT count(*) FROM code_files WHERE path LIKE '%.lua' OR path LIKE '%.luau'",
                [],
                |r| r.get(0),
            )
            .map_err(internal)?;
        let memories: i64 = c
            .query_row("SELECT count(*) FROM memories", [], |r| r.get(0))
            .map_err(internal)?;
        let symbols: i64 = c
            .query_row(
                "SELECT coalesce(sum(json_array_length(analysis,'$.symbols')),0) FROM code_files",
                [],
                |r| r.get(0),
            )
            .map_err(internal)?;
        let solutions: i64 = c
            .query_row(
                "SELECT count(*) FROM memories WHERE kind=?1",
                [encode(&MemoryKind::Solution)?],
                |r| r.get(0),
            )
            .map_err(internal)?;
        let bytes = self.path.metadata().map_or(0, |m| m.len())
            + std::fs::metadata(format!("{}-wal", self.path.display())).map_or(0, |m| m.len());
        Ok(
            serde_json::json!({"projects":projects,"luau_files":files,"memories":memories,"symbols":symbols,"solutions":solutions,"storage_bytes":bytes}),
        )
    }
    pub fn change_token(&self) -> Result<String> {
        self.connect()?.query_row("SELECT (SELECT coalesce(max(sequence),0) FROM audit)||':'||(SELECT count(*) FROM projects)||':'||(SELECT count(*) FROM code_files)",[],|r|r.get(0)).map_err(internal)
    }
    pub fn history(&self, project: &str, id: &str) -> Result<Vec<Memory>> {
        self.get(project, id)?;
        let c = self.connect()?;
        let mut s=c.prepare("SELECT data FROM memory_versions WHERE memory_id=?1 ORDER BY revision DESC LIMIT 100").map_err(internal)?;
        s.query_map([id], |r| r.get::<_, String>(0))
            .map_err(internal)?
            .map(|r| decode(&r.map_err(internal)?))
            .collect()
    }
    pub fn backup(&self, target: &Path) -> Result<()> {
        if !target.is_absolute() || target.exists() {
            return Err(error(
                "invalid_path",
                "Backup must be a new absolute file path",
            ));
        }
        self.connect()?
            .backup("main", target, None::<fn(rusqlite::backup::Progress)>)
            .map_err(internal)
    }
    pub fn restore(source: &Path, target: &Path) -> Result<Self> {
        if !source.is_absolute() || !target.is_absolute() || target.exists() {
            return Err(error(
                "invalid_path",
                "Restore into a new absolute path only; keep the original database",
            ));
        }
        let c = Connection::open_with_flags(source, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
            .map_err(internal)?;
        let integrity: String = c
            .query_row("PRAGMA integrity_check", [], |r| r.get(0))
            .map_err(internal)?;
        if integrity != "ok" {
            return Err(error("invalid_backup", "Integrity check failed"));
        }
        let version: u32 = c
            .pragma_query_value(None, "user_version", |r| r.get(0))
            .map_err(internal)?;
        if version != 1 {
            return Err(error("invalid_backup", "Unsupported backup version"));
        }
        c.backup("main", target, None::<fn(rusqlite::backup::Progress)>)
            .map_err(internal)?;
        Self::open(target)
    }
}
