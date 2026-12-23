use brain_core::*;
use brain_memory::Database;
use rusqlite::params;
use sha2::{Digest, Sha256};
use std::{
    collections::HashSet,
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
};

#[derive(Debug, Default, serde::Serialize)]
pub struct IndexReport {
    pub indexed: u32,
    pub unchanged: u32,
    pub skipped: u32,
    pub removed: u32,
    pub cancelled: bool,
}
pub fn index(db: &Database, project_id: &str, cancel: &AtomicBool) -> Result<IndexReport> {
    let project = db.project(project_id)?;
    let root = project
        .root
        .canonicalize()
        .map_err(|_| error("invalid_path", "Project root unavailable"))?;
    if root != project.root {
        return Err(error(
            "invalid_path",
            "Project root changed; register the new location explicitly",
        ));
    }
    let mut report = IndexReport::default();
    let mut seen = HashSet::new();
    let mut c = db.connect()?;
    // Atomic project snapshot. Ignore errors abort instead of incorrectly pruning unreadable paths.
    let tx = c
        .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)
        .map_err(internal)?;
    let mut walker = ignore::WalkBuilder::new(&root);
    let filter_root = root.clone();
    walker.filter_entry(move |entry| {
        entry.path() == filter_root
            || entry
                .path()
                .strip_prefix(&filter_root)
                .is_ok_and(|p| !excluded(p))
    });
    walker
        .hidden(true)
        .git_ignore(true)
        .git_exclude(true)
        .require_git(false)
        .follow_links(false)
        .max_filesize(Some(MAX_FILE_BYTES as u64));
    for entry in walker.build() {
        if cancel.load(Ordering::Relaxed) {
            report.cancelled = true;
            return Ok(report);
        }
        let entry = entry.map_err(|_| {
            error(
                "index_error",
                "Could not enumerate project; previous index retained",
            )
        })?;
        if !entry.file_type().is_some_and(|t| t.is_file()) {
            continue;
        }
        let relative = entry.path().strip_prefix(&root).map_err(internal)?;
        let ext = relative.extension().and_then(|e| e.to_str()).unwrap_or("");
        if !matches!(ext, "lua" | "luau" | "md") || excluded(relative) {
            continue;
        }
        let path = authorized_path(&root, relative)?;
        let relative = relative.to_string_lossy().replace('\\', "/");
        if seen.len() >= 100_000 {
            return Err(error(
                "project_too_large",
                "Manual scan capped at 100000 eligible files; split the project",
            ));
        }
        seen.insert(relative.clone());
        let mut file = std::fs::File::open(&path).map_err(internal)?;
        use std::io::Read;
        let mut bytes = Vec::new();
        std::io::Read::by_ref(&mut file)
            .take(MAX_FILE_BYTES as u64 + 1)
            .read_to_end(&mut bytes)
            .map_err(internal)?;
        if bytes.len() > MAX_FILE_BYTES {
            report.skipped += 1;
            tx.execute(
                "DELETE FROM code_files WHERE project_id=?1 AND path=?2",
                params![project_id, relative],
            )
            .map_err(internal)?;
            continue;
        }
        let hash = format!("{:x}", Sha256::digest(&bytes));
        let old: Option<String> = tx
            .query_row(
                "SELECT hash FROM code_files WHERE project_id=?1 AND path=?2",
                params![project_id, relative],
                |r| r.get(0),
            )
            .optional()
            .map_err(internal)?;
        if old.as_deref() == Some(&hash) {
            report.unchanged += 1;
            continue;
        }
        let code = String::from_utf8(bytes).ok().filter(|s| !s.contains('\0'));
        let analysis = code
            .as_ref()
            .filter(|s| check_credentials("file", s, &[]).is_ok())
            .and_then(|s| {
                if ext == "md" {
                    Some(serde_json::json!({"symbols":[],"requires":[]}))
                } else {
                    brain_luau::analyze(s)
                        .ok()
                        .and_then(|a| serde_json::to_value(a).ok())
                }
            });
        let (Some(code), Some(analysis)) = (code, analysis) else {
            report.skipped += 1;
            tx.execute(
                "DELETE FROM code_files WHERE project_id=?1 AND path=?2",
                params![project_id, relative],
            )
            .map_err(internal)?;
            continue;
        };
        tx.execute("INSERT INTO code_files(project_id,path,hash,body,analysis) VALUES (?1,?2,?3,?4,?5) ON CONFLICT(project_id,path) DO UPDATE SET hash=excluded.hash,body=excluded.body,analysis=excluded.analysis",params![project_id,relative,hash,code,analysis.to_string()]).map_err(internal)?;
        report.indexed += 1;
    }
    let old: Vec<String> = {
        let mut s = tx
            .prepare("SELECT path FROM code_files WHERE project_id=?1")
            .map_err(internal)?;
        s.query_map([project_id], |r| r.get(0))
            .map_err(internal)?
            .collect::<std::result::Result<_, _>>()
            .map_err(internal)?
    };
    for path in old {
        if !seen.contains(&path) {
            report.removed += tx
                .execute(
                    "DELETE FROM code_files WHERE project_id=?1 AND path=?2",
                    params![project_id, path],
                )
                .map_err(internal)? as u32;
        }
    }
    tx.commit().map_err(internal)?;
    Ok(report)
}
/// Watch one registered project. Debounces events, coalesces a bounded queue, never overlaps scans.
/// Cancellation is checked at least every 250ms while idle and between files during indexing.
pub fn watch(
    db: &Database,
    project_id: &str,
    cancel: &AtomicBool,
    on_report: impl Fn(Result<IndexReport>),
) -> Result<()> {
    use notify::Watcher;
    use std::{
        sync::mpsc::{RecvTimeoutError, sync_channel},
        time::{Duration, Instant},
    };
    let root = db.project(project_id)?.root;
    let (sender, receiver) = sync_channel(32);
    let watcher_failed = std::sync::Arc::new(AtomicBool::new(false));
    let failure = watcher_failed.clone();
    let event_root = root.clone();
    let mut watcher =
        notify::recommended_watcher(move |event: notify::Result<notify::Event>| match event {
            Ok(e) => {
                let relevant = e.paths.iter().any(|path| {
                    let Ok(relative) = path.strip_prefix(&event_root) else {
                        return false;
                    };
                    let name = relative.file_name().and_then(|s| s.to_str()).unwrap_or("");
                    if matches!(name, ".gitignore" | ".ignore") {
                        return true;
                    }
                    if excluded(relative) {
                        return false;
                    }
                    matches!(
                        relative.extension().and_then(|s| s.to_str()),
                        Some("lua" | "luau" | "md") | None
                    )
                });
                if relevant && !matches!(e.kind, notify::EventKind::Access(_)) {
                    let _ = sender.try_send(());
                }
            }
            Err(_) => {
                failure.store(true, Ordering::Relaxed);
                let _ = sender.try_send(());
            }
        })
        .map_err(|_| error("watch_error", "Cannot create file watcher"))?;
    watcher
        .watch(&root, notify::RecursiveMode::Recursive)
        .map_err(|_| error("watch_error", "Cannot watch project directory"))?;
    on_report(index(db, project_id, cancel));
    while !cancel.load(Ordering::Relaxed) {
        if watcher_failed.load(Ordering::Relaxed) {
            return Err(error(
                "watch_error",
                "File watcher reported an error; restart watcher and rescan",
            ));
        }
        match receiver.recv_timeout(Duration::from_millis(250)) {
            Ok(()) => {
                let start = Instant::now();
                while start.elapsed() < Duration::from_millis(250)
                    && !cancel.load(Ordering::Relaxed)
                {
                    match receiver.recv_timeout(Duration::from_millis(25)) {
                        Ok(()) | Err(RecvTimeoutError::Timeout) => {}
                        Err(RecvTimeoutError::Disconnected) => {
                            return Err(error("watch_error", "Watcher disconnected"));
                        }
                    }
                }
                while receiver.try_recv().is_ok() {}
                if !cancel.load(Ordering::Relaxed) {
                    on_report(index(db, project_id, cancel));
                }
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => {
                return Err(error("watch_error", "Watcher disconnected"));
            }
        }
    }
    Ok(())
}
use rusqlite::OptionalExtension;
fn excluded(path: &Path) -> bool {
    path.components().any(|c| {
        let n = c.as_os_str().to_string_lossy().to_lowercase();
        n.starts_with('.')
            || matches!(
                n.as_str(),
                "node_modules" | "target" | "vendor" | "credentials" | "secrets"
            )
            || n.contains("token")
            || n.contains("credential")
            || n.contains("secret")
    })
}
pub fn dependencies(db: &Database, project: &str, relative: &str) -> Result<serde_json::Value> {
    db.project(project)?;
    if relative.len() > 1024 || relative.is_empty() {
        return Err(error("invalid_path", "Expected indexed relative path"));
    }
    let raw: Option<String> = db
        .connect()?
        .query_row(
            "SELECT analysis FROM code_files WHERE project_id=?1 AND path=?2",
            params![project, relative],
            |r| r.get(0),
        )
        .optional()
        .map_err(internal)?;
    let analysis: serde_json::Value = serde_json::from_str(
        &raw.ok_or_else(|| error("not_found", "Indexed file not found in this project"))?,
    )
    .map_err(internal)?;
    Ok(
        serde_json::json!({"relative_path":relative,"requires":analysis.get("requires"),"resolution":"unresolved","note":"Syntactic calls only; Rojo/Roblox instance and runtime require resolution is pending"}),
    )
}
#[derive(Debug, serde::Serialize)]
pub struct CodeHit {
    pub relative_path: String,
    pub body: String,
    pub analysis: serde_json::Value,
}
pub fn search(db: &Database, project: &str, query: &str, max: u32) -> Result<Vec<CodeHit>> {
    db.project(project)?;
    limit(max)?;
    if query.trim().is_empty() || query.len() > 512 {
        return Err(error("invalid_query", "Query must contain 1..512 bytes"));
    }
    let c = db.connect()?;
    let mut s=c.prepare("SELECT path,substr(body,1,4096),analysis FROM code_files WHERE project_id=?1 AND (instr(lower(body),lower(?2))>0 OR instr(lower(path),lower(?2))>0) ORDER BY path LIMIT ?3").map_err(internal)?;
    s.query_map(params![project, query, max], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
        ))
    })
    .map_err(internal)?
    .map(|r| {
        let (relative_path, body, a) = r.map_err(internal)?;
        Ok(CodeHit {
            relative_path,
            body,
            analysis: serde_json::from_str(&a).map_err(internal)?,
        })
    })
    .collect()
}

#[derive(Debug, serde::Serialize)]
pub struct FileContent {
    pub relative_path: String,
    pub content: String,
    pub hash: String,
    /// Functions and other symbols of a Luau file (empty when it does not parse).
    pub symbols: Vec<brain_luau::Symbol>,
}

/// Indexed text files of a project, sorted by path.
pub fn project_files(db: &Database, project: &str) -> Result<Vec<String>> {
    db.project(project)?;
    let c = db.connect()?;
    let mut s = c
        .prepare("SELECT path FROM code_files WHERE project_id=?1 ORDER BY path LIMIT 5000")
        .map_err(internal)?;
    s.query_map([project], |r| r.get(0))
        .map_err(internal)?
        .collect::<std::result::Result<_, _>>()
        .map_err(internal)
}

/// Resolves an indexed relative path to an existing file inside the project root.
fn safe_path(db: &Database, project: &str, relative: &str) -> Result<std::path::PathBuf> {
    let root = db.project(project)?.root;
    let rel = Path::new(relative);
    let plain = rel
        .components()
        .all(|c| matches!(c, std::path::Component::Normal(_)));
    let ext = rel
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if relative.is_empty()
        || relative.len() > 1024
        || !plain
        || excluded(rel)
        || !matches!(ext.as_str(), "luau" | "lua" | "md")
    {
        return Err(error(
            "invalid_path",
            "Expected a .luau, .lua or .md path inside the project",
        ));
    }
    let full = root
        .join(rel)
        .canonicalize()
        .map_err(|_| error("not_found", "File not found"))?;
    if !full.starts_with(&root) || !full.is_file() {
        return Err(error("invalid_path", "Path escapes the project root"));
    }
    Ok(full)
}

/// Folder for projects LuauBrain stores itself: `projects/` next to the data folder.
pub fn managed_projects_dir() -> Result<std::path::PathBuf> {
    let data = data_path()?;
    let data_dir = data
        .parent()
        .ok_or_else(|| error("invalid_path", "Invalid data path"))?;
    Ok(data_dir.parent().unwrap_or(data_dir).join("proyectos"))
}

/// Creates a project whose folder LuauBrain owns (no path needed). Reuses the folder if it already exists.
pub fn create_managed_project(db: &Database, name: &str) -> Result<Project> {
    create_managed_project_in(db, name, &managed_projects_dir()?)
}

pub fn create_managed_project_in(db: &Database, name: &str, base: &Path) -> Result<Project> {
    let folder: String = name
        .trim()
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || matches!(c, ' ' | '-' | '_' | '.') {
                c
            } else {
                '_'
            }
        })
        .collect::<String>()
        .trim_matches(|c: char| c == '.' || c == ' ')
        .to_string();
    if folder.is_empty() || folder.len() > 100 {
        return Err(error(
            "invalid_input",
            "Project name must contain letters or numbers (max 100)",
        ));
    }
    let root = base.join(&folder);
    std::fs::create_dir_all(&root).map_err(internal)?;
    db.add_project(name.trim(), &root)
}

/// Validates a new project-relative path and opens it with create_new (never overwrites).
fn new_file(root: &Path, relative: &str) -> Result<std::fs::File> {
    let rel = Path::new(relative);
    let plain = rel
        .components()
        .all(|c| matches!(c, std::path::Component::Normal(_)));
    let ext = rel
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if relative.is_empty() || relative.len() > 1024 || !plain {
        return Err(error(
            "invalid_path",
            "Nombre no válido: usa un nombre simple como src/Combate.luau",
        ));
    }
    if !matches!(ext.as_str(), "luau" | "lua" | "md") {
        return Err(error(
            "invalid_path",
            "Solo se aceptan archivos .luau, .lua o .md",
        ));
    }
    if excluded(rel) {
        return Err(error(
            "invalid_path",
            "Nombre bloqueado por seguridad: no puede empezar por «.» ni contener token, secret o credential. Renómbralo",
        ));
    }
    let full = root.join(rel);
    let parent = full
        .parent()
        .ok_or_else(|| error("invalid_path", "Invalid path"))?;
    std::fs::create_dir_all(parent).map_err(internal)?;
    if !parent.canonicalize().map_err(internal)?.starts_with(root) {
        return Err(error("invalid_path", "Path escapes the project root"));
    }
    std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&full)
        .map_err(|e| {
            if e.kind() == std::io::ErrorKind::AlreadyExists {
                error("conflict", "Ya existe un archivo con ese nombre")
            } else {
                internal(e)
            }
        })
}

/// Creates a new .luau/.lua/.md file inside the project (subfolders allowed). Never overwrites; reindexes.
pub fn create_file(
    db: &Database,
    project: &str,
    relative: &str,
    content: &str,
) -> Result<FileContent> {
    if content.len() > MAX_FILE_BYTES {
        return Err(error(
            "invalid_input",
            "Archivo demasiado grande (máximo 50 MB)",
        ));
    }
    let root = db.project(project)?.root;
    let mut file = new_file(&root, relative)?;
    std::io::Write::write_all(&mut file, content.as_bytes()).map_err(internal)?;
    drop(file);
    index(db, project, &AtomicBool::new(false))?;
    read_file(db, project, relative)
}

#[derive(Debug, Default, serde::Serialize)]
pub struct ImportReport {
    pub imported: Vec<String>,
    /// (source path, reason) for every file that was not copied.
    pub skipped: Vec<(String, String)>,
}

/// Copies local files or folders into the project byte for byte (the caller never has to send their text).
/// A folder keeps its own name and subfolders; only .luau/.lua/.md are copied; nothing is overwritten.
pub fn import_paths(
    db: &Database,
    project: &str,
    sources: &[std::path::PathBuf],
) -> Result<ImportReport> {
    let root = db.project(project)?.root;
    let mut report = ImportReport::default();
    for source in sources {
        if !source.is_absolute() {
            report.skipped.push((
                source.display().to_string(),
                "La ruta debe ser absoluta".into(),
            ));
            continue;
        }
        let base = source.parent().unwrap_or(source);
        let mut walker = ignore::WalkBuilder::new(source);
        walker
            .hidden(true)
            .git_ignore(true)
            .require_git(false)
            .follow_links(false);
        for entry in walker.build() {
            let Ok(entry) = entry else {
                report
                    .skipped
                    .push((source.display().to_string(), "No se pudo leer".into()));
                continue;
            };
            if !entry.file_type().is_some_and(|t| t.is_file()) {
                continue;
            }
            let path = entry.path();
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            if !matches!(ext.as_str(), "luau" | "lua" | "md") {
                continue; // folders often hold images, configs…: not an error
            }
            let shown = path.display().to_string();
            let relative = path
                .strip_prefix(base)
                .unwrap_or(path)
                .to_string_lossy()
                .replace('\\', "/");
            if entry.metadata().map(|m| m.len()).unwrap_or(u64::MAX) > MAX_FILE_BYTES as u64 {
                report
                    .skipped
                    .push((shown, "Archivo demasiado grande (máximo 50 MB)".into()));
                continue;
            }
            let copied = new_file(&root, &relative).and_then(|mut dest| {
                let mut src = std::fs::File::open(path).map_err(internal)?;
                std::io::copy(&mut src, &mut dest).map_err(|e| {
                    let _ = std::fs::remove_file(root.join(&relative)); // no half-copied files
                    internal(e)
                })
            });
            match copied {
                Ok(_) => report.imported.push(relative),
                Err(e) => report.skipped.push((shown, e.message)),
            }
        }
    }
    if !report.imported.is_empty() {
        index(db, project, &AtomicBool::new(false))?;
    }
    Ok(report)
}

pub fn read_file(db: &Database, project: &str, relative: &str) -> Result<FileContent> {
    let bytes = std::fs::read(safe_path(db, project, relative)?).map_err(internal)?;
    if bytes.len() > MAX_FILE_BYTES {
        return Err(error("invalid_input", "File too large to edit"));
    }
    let hash = format!("{:x}", Sha256::digest(&bytes));
    let content =
        String::from_utf8(bytes).map_err(|_| error("invalid_input", "File is not UTF-8 text"))?;
    let symbols = if relative.ends_with(".md") {
        Vec::new()
    } else {
        brain_luau::analyze(&content)
            .map(|a| a.symbols)
            .unwrap_or_default()
    };
    Ok(FileContent {
        relative_path: relative.into(),
        content,
        hash,
        symbols,
    })
}

/// Creates the file, or replaces an existing one atomically (temp file + rename). Reindexes.
pub fn write_file(
    db: &Database,
    project: &str,
    relative: &str,
    content: &str,
) -> Result<FileContent> {
    match safe_path(db, project, relative) {
        Ok(full) => {
            if content.len() > MAX_FILE_BYTES {
                return Err(error(
                    "invalid_input",
                    "Archivo demasiado grande (máximo 50 MB)",
                ));
            }
            let tmp = full.with_extension("luaubrain.tmp");
            std::fs::write(&tmp, content).map_err(internal)?;
            std::fs::rename(&tmp, &full).map_err(internal)?;
            index(db, project, &AtomicBool::new(false))?;
            read_file(db, project, relative)
        }
        Err(_) => create_file(db, project, relative, content),
    }
}

/// Moves a project file into `<project>/.papelera/` (recoverable; dot folders are never indexed). Reindexes.
pub fn trash_file(db: &Database, project: &str, relative: &str) -> Result<String> {
    let full = safe_path(db, project, relative)?;
    let root = db.project(project)?.root;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let dest = root
        .join(".papelera")
        .join(format!("{stamp}-{}", relative.replace(['/', '\\'], "_")));
    std::fs::create_dir_all(dest.parent().unwrap()).map_err(internal)?;
    std::fs::rename(&full, &dest).map_err(internal)?;
    index(db, project, &AtomicBool::new(false))?;
    Ok(dest.to_string_lossy().into_owned())
}

/// Applies text replacements to an existing file; each `old` must appear exactly once.
/// All-or-nothing, saved through `save_file` so a concurrent external edit is never lost.
pub fn edit_file(
    db: &Database,
    project: &str,
    relative: &str,
    edits: &[(String, String)],
) -> Result<FileContent> {
    let current = read_file(db, project, relative)?;
    let mut text = current.content.clone();
    for (i, (old, new)) in edits.iter().enumerate() {
        let n = if old.is_empty() {
            0
        } else {
            text.matches(old.as_str()).count()
        };
        if n != 1 {
            return Err(error(
                "invalid_input",
                format!(
                    "Cambio {}: el texto a reemplazar aparece {n} veces; debe aparecer exactamente 1 (añade más contexto). No se guardó nada",
                    i + 1
                ),
            ));
        }
        text = text.replacen(old.as_str(), new, 1);
    }
    if text.len() > MAX_FILE_BYTES {
        return Err(error(
            "invalid_input",
            "Archivo demasiado grande (máximo 50 MB)",
        ));
    }
    save_file(db, project, relative, &text, &current.hash)
}

/// Saves only if the file on disk still has `expected_hash` (no lost external edits), then reindexes.
pub fn save_file(
    db: &Database,
    project: &str,
    relative: &str,
    content: &str,
    expected_hash: &str,
) -> Result<FileContent> {
    let full = safe_path(db, project, relative)?;
    if content.len() > MAX_FILE_BYTES {
        return Err(error("invalid_input", "File too large to save"));
    }
    let current = std::fs::read(&full).map_err(internal)?;
    if format!("{:x}", Sha256::digest(&current)) != expected_hash {
        return Err(error(
            "revision_conflict",
            "The file changed on disk; reload it before saving",
        ));
    }
    let tmp = full.with_extension("luaubrain.tmp");
    std::fs::write(&tmp, content).map_err(internal)?;
    std::fs::rename(&tmp, &full).map_err(internal)?;
    index(db, project, &AtomicBool::new(false))?;
    read_file(db, project, relative)
}
