use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

pub const SCHEMA_VERSION: u32 = 1;
pub const MAX_BODY_BYTES: usize = 64 * 1024;
/// Largest script/notes file LuauBrain indexes, opens or saves (50 MiB). Memories keep MAX_BODY_BYTES.
pub const MAX_FILE_BYTES: usize = 50 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, thiserror::Error)]
#[error("{code}: {message}")]
pub struct Error {
    pub code: String,
    pub message: String,
}
pub type Result<T> = std::result::Result<T, Error>;
pub fn error(code: &str, message: impl Into<String>) -> Error {
    Error {
        code: code.into(),
        message: message.into(),
    }
}
pub fn internal(_: impl std::fmt::Display) -> Error {
    error("storage_error", "Local storage operation failed")
}
pub fn now() -> String {
    time::OffsetDateTime::now_utc()
        .format(&time::format_description::well_known::Rfc3339)
        .expect("UTC timestamp")
}
pub fn id() -> String {
    uuid::Uuid::new_v4().to_string()
}
pub fn data_path() -> Result<PathBuf> {
    if let Some(path) = std::env::var_os("LUAUBRAIN_DATA_DIR") {
        let path = PathBuf::from(path);
        if !path.is_absolute() {
            return Err(error("invalid_path", "LUAUBRAIN_DATA_DIR must be absolute"));
        }
        return Ok(path.join("brain.sqlite3"));
    }
    let legacy = directories::ProjectDirs::from("", "", "LuauBrain")
        .map(|p| p.data_local_dir().to_path_buf());
    // Windows: Documents, because Microsoft Store apps (Claude Desktop) virtualize AppData for the MCP
    // processes they start, which would give the GUI and the MCP server two different databases.
    let shared = cfg!(windows)
        .then(|| {
            directories::UserDirs::new()
                .and_then(|u| u.document_dir().map(|d| d.join("LuauBrain").join("data")))
        })
        .flatten();
    let dir = match (shared, legacy) {
        (Some(shared), legacy) => {
            if let Some(legacy) = legacy {
                migrate_data_dir(&legacy, &shared);
            }
            shared
        }
        (None, Some(legacy)) => legacy,
        (None, None) => return Err(error("invalid_path", "Cannot locate user data directory")),
    };
    Ok(dir.join("brain.sqlite3"))
}

/// One-time copy of an existing database (with WAL files) into the new data directory. Never overwrites.
pub fn migrate_data_dir(from: &std::path::Path, to: &std::path::Path) {
    let db = "brain.sqlite3";
    if to.join(db).exists() || !from.join(db).is_file() || std::fs::create_dir_all(to).is_err() {
        return;
    }
    for name in [db, "brain.sqlite3-wal", "brain.sqlite3-shm"] {
        if from.join(name).is_file() {
            let _ = std::fs::copy(from.join(name), to.join(name));
        }
    }
}

#[cfg(test)]
mod data_dir_tests {
    #[test]
    fn migrates_once_without_overwriting() {
        let t = std::env::temp_dir().join(format!("lb-mig-{}", super::id()));
        let (old, new) = (t.join("old"), t.join("new"));
        std::fs::create_dir_all(&old).unwrap();
        std::fs::write(old.join("brain.sqlite3"), "v1").unwrap();
        super::migrate_data_dir(&old, &new);
        assert_eq!(
            std::fs::read_to_string(new.join("brain.sqlite3")).unwrap(),
            "v1"
        );
        std::fs::write(old.join("brain.sqlite3"), "v2").unwrap();
        super::migrate_data_dir(&old, &new);
        assert_eq!(
            std::fs::read_to_string(new.join("brain.sqlite3")).unwrap(),
            "v1"
        );
        let _ = std::fs::remove_dir_all(t);
    }
}
pub fn validate_id(value: &str) -> Result<()> {
    uuid::Uuid::parse_str(value)
        .map(|_| ())
        .map_err(|_| error("invalid_id", "Expected UUID"))
}
pub fn limit(value: u32) -> Result<u32> {
    if !(1..=100).contains(&value) {
        return Err(error("invalid_limit", "Limit must be 1..100"));
    }
    Ok(value)
}
pub fn default_limit() -> u32 {
    20
}
pub fn check_text(title: &str, body: &str, tags: &[String]) -> Result<()> {
    if title.trim().is_empty()
        || title.len() > 256
        || body.len() > MAX_BODY_BYTES
        || tags.len() > 32
        || tags.iter().any(|t| t.len() > 64)
    {
        return Err(error(
            "invalid_input",
            "Title 1..256 bytes, body <=64KiB, <=32 tags of <=64 bytes",
        ));
    }
    check_credentials(title, body, tags)
}

/// Conservative guard for common pasted credentials; not a general secret detector. No size limit (also used for scripts).
pub fn check_credentials(title: &str, body: &str, tags: &[String]) -> Result<()> {
    if [
        "-----BEGIN PRIVATE KEY",
        "-----BEGIN RSA PRIVATE KEY",
        "ghp_",
        "github_pat_",
        "sk-ant-",
        "AWS_SECRET_ACCESS_KEY=",
    ]
    .iter()
    .any(|p| title.contains(p) || body.contains(p) || tags.iter().any(|t| t.contains(p)))
    {
        return Err(error(
            "sensitive_content",
            "Remove credentials before saving",
        ));
    }
    Ok(())
}
pub fn authorized_path(root: &Path, relative: &Path) -> Result<PathBuf> {
    if relative.as_os_str().is_empty()
        || relative
            .components()
            .any(|c| !matches!(c, std::path::Component::Normal(_)))
    {
        return Err(error(
            "invalid_path",
            "Expected a relative path without traversal",
        ));
    }
    let path = root
        .join(relative)
        .canonicalize()
        .map_err(|_| error("invalid_path", "File unavailable"))?;
    if !path.starts_with(root) {
        return Err(error("outside_project", "Path escapes project root"));
    }
    Ok(path)
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum MemoryKind {
    Code,
    Snippet,
    Function,
    Module,
    Architecture,
    Decision,
    Error,
    Solution,
    Preference,
    Documentation,
    Task,
    Session,
    Concept,
    Procedure,
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum MemoryState {
    Active,
    Archived,
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct StoreMemory {
    pub project_id: String,
    pub kind: MemoryKind,
    pub title: String,
    pub body: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub source_refs: Vec<String>,
}
impl StoreMemory {
    pub fn validate(&self) -> Result<()> {
        validate_id(&self.project_id)?;
        check_text(&self.title, &self.body, &self.tags)?;
        if self.source_refs.len() > 32
            || self
                .source_refs
                .iter()
                .any(|r| r.len() > 512 || r.contains('\0'))
        {
            return Err(error(
                "invalid_source",
                "At most 32 source references of <=512 bytes",
            ));
        }
        // Apply the credential guard to provenance as well.
        check_text("source", &self.source_refs.join("\n"), &[])
    }
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct Memory {
    pub id: String,
    pub project_id: String,
    pub kind: MemoryKind,
    pub title: String,
    pub body: String,
    pub tags: Vec<String>,
    pub source_refs: Vec<String>,
    pub created_at: String,
    pub updated_at: String,
    pub revision: u32,
    pub state: MemoryState,
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub root: PathBuf,
    pub created_at: String,
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct Page<T> {
    pub items: Vec<T>,
    pub next_cursor: Option<String>,
    pub schema_version: u32,
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct MemoryKey {
    pub project_id: String,
    pub id: String,
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct MemoryUpdate {
    pub id: String,
    pub expected_revision: u32,
    pub memory: StoreMemory,
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct ListRequest {
    pub project_id: String,
    #[serde(default = "default_limit")]
    pub limit: u32,
    #[serde(default)]
    pub cursor: Option<String>,
    #[serde(default)]
    pub include_archived: bool,
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SearchRequest {
    pub project_id: String,
    pub query: String,
    #[serde(default = "default_limit")]
    pub limit: u32,
    #[serde(default)]
    pub kind: Option<MemoryKind>,
    #[serde(default)]
    pub cursor: Option<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct SearchHit {
    pub memory: Memory,
    pub score: f64,
}
/// GUI-only all-project views. MCP always uses the required-project request types above.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct MemoryViewRequest {
    pub project_id: Option<String>,
    pub kind: Option<MemoryKind>,
    pub state: Option<MemoryState>,
    #[serde(default = "default_limit")]
    pub limit: u32,
    pub cursor: Option<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct SearchViewRequest {
    pub project_id: Option<String>,
    pub query: String,
    pub kinds: Option<Vec<MemoryKind>>,
    #[serde(default = "default_limit")]
    pub limit: u32,
    pub cursor: Option<String>,
}
