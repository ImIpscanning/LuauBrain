//! Reads and edits the `mcpServers` map of local MCP clients (Claude Desktop, Claude Code).
//! Other keys in those files are preserved; a one-time backup is written before the first change.
use brain_core::{Result, error};
use serde_json::{Map, Value, json};
use std::path::PathBuf;

const CLIENTS: [(&str, &str); 2] = [
    ("claude_desktop", "Claude Desktop"),
    ("claude_code", "Claude Code"),
];

fn config_path(client: &str) -> Result<PathBuf> {
    let env = |k: &str| {
        std::env::var_os(k)
            .map(PathBuf::from)
            .ok_or_else(|| error("invalid_path", format!("{k} is not set")))
    };
    match client {
        // Newer (Store/MSIX) Claude Desktop reads %LOCALAPPDATA%\Claude-Data\claude_<id>\; older builds read %APPDATA%\Claude.
        "claude_desktop" => {
            let store = env("LOCALAPPDATA")
                .ok()
                .and_then(|d| std::fs::read_dir(d.join("Claude-Data")).ok())
                .and_then(|it| {
                    it.flatten().map(|e| e.path()).find(|p| {
                        p.file_name()
                            .is_some_and(|n| n.to_string_lossy().starts_with("claude_"))
                            && p.join("claude_desktop_config.json").is_file()
                    })
                });
            Ok(match store {
                Some(dir) => dir.join("claude_desktop_config.json"),
                None => env("APPDATA")?
                    .join("Claude")
                    .join("claude_desktop_config.json"),
            })
        }
        "claude_code" => Ok(env("USERPROFILE")
            .or_else(|_| env("HOME"))?
            .join(".claude.json")),
        _ => Err(error("invalid_input", "Unknown MCP client")),
    }
}

fn read(path: &PathBuf) -> Result<Map<String, Value>> {
    match std::fs::read_to_string(path) {
        Ok(text) if text.trim().is_empty() => Ok(Map::new()),
        Ok(text) => match serde_json::from_str(&text) {
            Ok(Value::Object(map)) => Ok(map),
            _ => Err(error(
                "config_invalid",
                format!("{} is not a JSON object; not modified", path.display()),
            )),
        },
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Map::new()),
        Err(e) => Err(error("io_error", e.to_string())),
    }
}

fn write(path: &PathBuf, map: Map<String, Value>) -> Result<()> {
    let io = |e: std::io::Error| error("io_error", e.to_string());
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(io)?;
    }
    let backup = path.with_extension("json.luaubrain.bak");
    if path.exists() && !backup.exists() {
        std::fs::copy(path, &backup).map_err(io)?;
    }
    let tmp = path.with_extension("json.luaubrain.tmp");
    let text = serde_json::to_string_pretty(&Value::Object(map))
        .map_err(|e| error("internal_error", e.to_string()))?;
    std::fs::write(&tmp, text).map_err(io)?;
    std::fs::rename(&tmp, path).map_err(io)
}

fn valid_name(name: &str) -> Result<()> {
    let ok = !name.is_empty()
        && name.len() <= 64
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if ok {
        Ok(())
    } else {
        Err(error("invalid_input", "Name: 1-64 letters, digits, - or _"))
    }
}

fn edit(client: &str, f: impl FnOnce(&mut Map<String, Value>)) -> Result<()> {
    let path = config_path(client)?;
    let mut map = read(&path)?;
    let servers = map.entry("mcpServers").or_insert_with(|| json!({}));
    let Value::Object(servers) = servers else {
        return Err(error(
            "config_invalid",
            "mcpServers is not an object; not modified",
        ));
    };
    f(servers);
    write(&path, map)
}

fn luaubrain_entry(client: &str) -> Result<Value> {
    let exe = std::env::current_exe().map_err(|e| error("io_error", e.to_string()))?;
    // Pin the data folder so Claude's MCP process and this app always open the same database.
    let data = brain_core::data_path()?;
    let data_dir = data.parent().unwrap_or(&data).display().to_string();
    let mut entry = json!({"command": exe.display().to_string(), "args": ["--mcp"], "env": {"LUAUBRAIN_DATA_DIR": data_dir}});
    if client == "claude_code" {
        entry["type"] = json!("stdio");
    }
    Ok(entry)
}

/// Some(true) when any client config lists a `luaubrain` server; None when no config could be read.
pub fn luaubrain_registered() -> Option<bool> {
    let mut seen = None;
    for (id, _) in CLIENTS {
        if let Ok(map) = config_path(id).and_then(|p| read(&p)) {
            let has = map
                .get("mcpServers")
                .and_then(|s| s.get("luaubrain"))
                .is_some();
            seen = Some(seen.unwrap_or(false) || has);
        }
    }
    seen
}

#[tauri::command]
pub async fn list_mcp_clients() -> Result<Vec<Value>> {
    CLIENTS
        .iter()
        .map(|(id, label)| {
            let path = config_path(id)?;
            let (servers, error) = match read(&path) {
                Ok(map) => (map.get("mcpServers").cloned().unwrap_or_else(|| json!({})), None),
                Err(e) => (json!({}), Some(e.message)),
            };
            Ok(json!({"id": id, "label": label, "config_path": path.display().to_string(), "exists": path.exists(), "servers": servers, "error": error}))
        })
        .collect()
}

#[tauri::command]
pub async fn set_mcp_server(client: String, name: String, server: Value) -> Result<()> {
    valid_name(&name)?;
    let has = |k: &str| {
        server
            .get(k)
            .and_then(Value::as_str)
            .is_some_and(|v| !v.trim().is_empty())
    };
    if !server.is_object() || !(has("command") || has("url")) {
        return Err(error("invalid_input", "Server needs a command or a url"));
    }
    edit(&client, |servers| {
        servers.insert(name, server);
    })
}

#[tauri::command]
pub async fn remove_mcp_server(client: String, name: String) -> Result<()> {
    valid_name(&name)?;
    edit(&client, |servers| {
        servers.remove(&name);
    })
}

#[tauri::command]
pub async fn connect_luaubrain(client: String) -> Result<()> {
    let entry = luaubrain_entry(&client)?;
    edit(&client, |servers| {
        servers.insert("luaubrain".into(), entry);
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_are_validated() {
        assert!(valid_name("luau-brain_2").is_ok());
        assert!(valid_name("").is_err());
        assert!(valid_name("bad name").is_err());
    }

    #[test]
    fn write_keeps_other_keys_and_backs_up() {
        let dir = std::env::temp_dir().join(format!("lb-mcp-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("cfg.json");
        std::fs::write(
            &path,
            r#"{"theme":"dark","mcpServers":{"a":{"command":"x"}}}"#,
        )
        .unwrap();
        let mut map = read(&path).unwrap();
        map["mcpServers"]
            .as_object_mut()
            .unwrap()
            .insert("b".into(), json!({"command": "y"}));
        write(&path, map).unwrap();
        let back = read(&path).unwrap();
        assert_eq!(back["theme"], "dark");
        assert_eq!(back["mcpServers"]["a"]["command"], "x");
        assert_eq!(back["mcpServers"]["b"]["command"], "y");
        assert!(path.with_extension("json.luaubrain.bak").exists());
        std::fs::write(&path, "not json").unwrap();
        assert!(read(&path).is_err());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
