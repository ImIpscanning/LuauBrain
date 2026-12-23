#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use brain_core::*;
use brain_memory::Database;
use tauri::{Emitter, State};
mod mcp_clients;

async fn worker<T: Send + 'static>(
    db: Database,
    f: impl FnOnce(Database) -> Result<T> + Send + 'static,
) -> Result<T> {
    tauri::async_runtime::spawn_blocking(move || f(db))
        .await
        .map_err(|_| error("internal_error", "Worker failed"))?
}
#[tauri::command]
async fn list_projects(db: State<'_, Database>) -> Result<Vec<Project>> {
    worker(db.inner().clone(), |db| db.projects()).await
}
#[tauri::command]
async fn add_project(db: State<'_, Database>, name: String, root: String) -> Result<Project> {
    worker(db.inner().clone(), move |db| {
        db.add_project(&name, std::path::Path::new(&root))
    })
    .await
}
#[tauri::command]
async fn list_memories(
    db: State<'_, Database>,
    request: MemoryViewRequest,
) -> Result<Page<Memory>> {
    worker(db.inner().clone(), move |db| db.list_view(request)).await
}
#[tauri::command]
async fn search(db: State<'_, Database>, request: SearchViewRequest) -> Result<Page<SearchHit>> {
    worker(db.inner().clone(), move |db| db.search_view(request)).await
}
#[tauri::command]
async fn get_memory(
    db: State<'_, Database>,
    project_id: Option<String>,
    id: String,
) -> Result<Memory> {
    worker(db.inner().clone(), move |db| {
        let project = match project_id {
            Some(p) => p,
            None => db.memory_project(&id)?,
        };
        db.get(&project, &id)
    })
    .await
}
#[tauri::command]
async fn save_memory(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    request: StoreMemory,
) -> Result<Memory> {
    let m = worker(db.inner().clone(), move |db| db.store(request)).await?;
    let _ = app.emit(
        "memory_changed",
        serde_json::json!({"project_id":m.project_id,"id":m.id}),
    );
    Ok(m)
}
#[tauri::command]
async fn update_memory(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    request: MemoryUpdate,
) -> Result<Memory> {
    let m = worker(db.inner().clone(), move |db| db.update(request)).await?;
    let _ = app.emit(
        "memory_changed",
        serde_json::json!({"project_id":m.project_id,"id":m.id}),
    );
    Ok(m)
}
#[tauri::command]
async fn archive_memory(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    project_id: String,
    id: String,
    expected_revision: u32,
    archived: bool,
) -> Result<Memory> {
    let m = worker(db.inner().clone(), move |db| {
        db.set_archived(&project_id, &id, expected_revision, archived)
    })
    .await?;
    let _ = app.emit(
        "memory_changed",
        serde_json::json!({"project_id":m.project_id,"id":m.id}),
    );
    Ok(m)
}
#[tauri::command]
async fn delete_memory(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    project_id: String,
    id: String,
    confirm: bool,
) -> Result<()> {
    let entity = id.clone();
    let project = project_id.clone();
    worker(db.inner().clone(), move |db| {
        db.delete(&project_id, &id, confirm)
    })
    .await?;
    let _ = app.emit(
        "memory_changed",
        serde_json::json!({"project_id":project,"id":entity}),
    );
    Ok(())
}
#[tauri::command]
async fn remove_project(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    project_id: String,
) -> Result<()> {
    let id = project_id.clone();
    worker(db.inner().clone(), move |db| db.remove_project(&id)).await?;
    let _ = tauri::Emitter::emit(
        &app,
        "project_changed",
        serde_json::json!({"project_id": project_id}),
    );
    Ok(())
}
#[tauri::command]
async fn create_managed_project(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    name: String,
) -> Result<Project> {
    let p = worker(db.inner().clone(), move |db| {
        let p = brain_indexer::create_managed_project(&db, &name)?;
        brain_indexer::index(&db, &p.id, &std::sync::atomic::AtomicBool::new(false))?;
        Ok(p)
    })
    .await?;
    let _ = tauri::Emitter::emit(
        &app,
        "project_changed",
        serde_json::json!({"project_id": p.id}),
    );
    Ok(p)
}
#[tauri::command]
async fn delete_project_file(
    db: State<'_, Database>,
    project_id: String,
    relative_path: String,
) -> Result<String> {
    worker(db.inner().clone(), move |db| {
        brain_indexer::trash_file(&db, &project_id, &relative_path)
    })
    .await
}
#[tauri::command]
async fn create_project_file(
    db: State<'_, Database>,
    project_id: String,
    relative_path: String,
    content: String,
) -> Result<brain_indexer::FileContent> {
    worker(db.inner().clone(), move |db| {
        brain_indexer::create_file(&db, &project_id, &relative_path, &content)
    })
    .await
}
#[tauri::command]
async fn list_project_files(db: State<'_, Database>, project_id: String) -> Result<Vec<String>> {
    worker(db.inner().clone(), move |db| {
        brain_indexer::project_files(&db, &project_id)
    })
    .await
}
#[tauri::command]
async fn read_project_file(
    db: State<'_, Database>,
    project_id: String,
    relative_path: String,
) -> Result<brain_indexer::FileContent> {
    worker(db.inner().clone(), move |db| {
        brain_indexer::read_file(&db, &project_id, &relative_path)
    })
    .await
}
#[tauri::command]
async fn save_project_file(
    db: State<'_, Database>,
    project_id: String,
    relative_path: String,
    content: String,
    expected_hash: String,
) -> Result<brain_indexer::FileContent> {
    worker(db.inner().clone(), move |db| {
        brain_indexer::save_file(&db, &project_id, &relative_path, &content, &expected_hash)
    })
    .await
}
#[tauri::command]
fn luau_diagnostics(code: String) -> Vec<brain_luau::Diagnostic> {
    brain_luau::diagnostics(&code)
}
#[tauri::command]
async fn index_project(
    db: State<'_, Database>,
    project_id: String,
) -> Result<brain_indexer::IndexReport> {
    worker(db.inner().clone(), move |db| {
        brain_indexer::index(&db, &project_id, &std::sync::atomic::AtomicBool::new(false))
    })
    .await
}
#[tauri::command]
async fn code_search(
    db: State<'_, Database>,
    project_id: String,
    query: String,
    limit: u32,
) -> Result<Vec<brain_indexer::CodeHit>> {
    worker(db.inner().clone(), move |db| {
        brain_indexer::search(&db, &project_id, &query, limit)
    })
    .await
}
#[tauri::command]
async fn get_graph(
    db: State<'_, Database>,
    project_id: Option<String>,
    focus_id: Option<String>,
    depth: u32,
    limit: u32,
) -> Result<brain_graph::Graph> {
    worker(db.inner().clone(), move |db| match focus_id {
        Some(id) => {
            let project = match project_id {
                Some(p) => p,
                None => db.memory_project(&id)?,
            };
            brain_graph::query(&db, &project, &id, depth, limit)
        }
        None => brain_graph::overview(&db, project_id, limit),
    })
    .await
}
#[tauri::command]
async fn get_stats(db: State<'_, Database>) -> Result<serde_json::Value> {
    worker(db.inner().clone(), |db| db.stats()).await
}
#[tauri::command]
async fn get_change_token(db: State<'_, Database>) -> Result<String> {
    worker(db.inner().clone(), |db| db.change_token()).await
}
#[tauri::command]
async fn get_mcp_status() -> Result<serde_json::Value> {
    let exe = std::env::current_exe()
        .ok()
        .map(|p| p.display().to_string());
    let registered = mcp_clients::luaubrain_registered();
    Ok(
        serde_json::json!({"state": if registered == Some(true) {"registered"} else {"unknown"},"executable_path":exe,"registered":registered,"last_activity_at":null,"tools":["memory_store","memory_search","memory_get","memory_update","memory_delete","memory_list","memory_archive","memory_history","code_search","code_index","code_dependencies","project_context","project_list","session_summary","graph_query","graph_link","error_recall","snippet_search","architecture_recall"],"evidence":"MCP runs as LuauBrain.exe --mcp over STDIO; registration read from Claude Desktop/Code config; GUI cannot observe the handshake","error":null}),
    )
}
#[tauri::command]
async fn export_backup(
    db: State<'_, Database>,
    target: Option<String>,
) -> Result<serde_json::Value> {
    worker(db.inner().clone(), move |db| {
        let path = match target {
            Some(path) => std::path::PathBuf::from(path),
            None => {
                let dir = db
                    .path()
                    .parent()
                    .ok_or_else(|| error("invalid_path", "Database has no parent"))?
                    .join("backups");
                std::fs::create_dir_all(&dir).map_err(internal)?;
                dir.join(format!("{}.sqlite3", id()))
            }
        };
        db.backup(&path)?;
        Ok(serde_json::json!({"path":path}))
    })
    .await
}
fn main() {
    // `LuauBrain.exe --mcp [--project UUID]` is the same local MCP server as luaubrain-mcp.exe (STDIO, no window).
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.first().is_some_and(|a| a == "--mcp") {
        let code = tokio::runtime::Runtime::new()
            .map_err(|e| e.to_string())
            .and_then(|rt| {
                rt.block_on(brain_mcp::run_stdio(args[1..].to_vec()))
                    .map_err(|e| e.to_string())
            });
        if let Err(e) = code {
            eprintln!("LuauBrain MCP error: {e}");
            std::process::exit(1);
        }
        return;
    }
    let db = Database::open(data_path().expect("User data directory"))
        .expect("Open local memory database");
    tauri::Builder::default()
        .manage(db)
        .invoke_handler(tauri::generate_handler![
            list_projects,
            add_project,
            list_memories,
            search,
            get_memory,
            save_memory,
            update_memory,
            archive_memory,
            delete_memory,
            index_project,
            remove_project,
            list_project_files,
            create_managed_project,
            create_project_file,
            delete_project_file,
            read_project_file,
            save_project_file,
            luau_diagnostics,
            code_search,
            get_graph,
            get_stats,
            get_change_token,
            get_mcp_status,
            export_backup,
            mcp_clients::list_mcp_clients,
            mcp_clients::set_mcp_server,
            mcp_clients::remove_mcp_server,
            mcp_clients::connect_luaubrain
        ])
        .run(tauri::generate_context!())
        .expect("Run LuauBrain");
}
