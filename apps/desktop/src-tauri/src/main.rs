#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use brain_core::*;
use brain_memory::Database;
use tauri::{Emitter, State};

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
async fn list_memories(db: State<'_, Database>, request: ListRequest) -> Result<Page<Memory>> {
    worker(db.inner().clone(), move |db| db.list(request)).await
}
#[tauri::command]
async fn search(db: State<'_, Database>, request: SearchRequest) -> Result<Page<SearchHit>> {
    worker(db.inner().clone(), move |db| db.search(request)).await
}
#[tauri::command]
async fn get_memory(db: State<'_, Database>, project_id: String, id: String) -> Result<Memory> {
    worker(db.inner().clone(), move |db| db.get(&project_id, &id)).await
}
#[tauri::command]
async fn save_memory(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    request: StoreMemory,
) -> Result<Memory> {
    let m = worker(db.inner().clone(), move |db| db.store(request)).await?;
    let _ = app.emit("memory_changed", &m.id);
    Ok(m)
}
#[tauri::command]
async fn update_memory(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    request: MemoryUpdate,
) -> Result<Memory> {
    let m = worker(db.inner().clone(), move |db| db.update(request)).await?;
    let _ = app.emit("memory_changed", &m.id);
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
    let _ = app.emit("memory_changed", &m.id);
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
    worker(db.inner().clone(), move |db| {
        db.delete(&project_id, &id, confirm)
    })
    .await?;
    let _ = app.emit("memory_changed", &entity);
    Ok(())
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
    project_id: String,
    focus_id: String,
    depth: u32,
    limit: u32,
) -> Result<brain_graph::Graph> {
    worker(db.inner().clone(), move |db| {
        brain_graph::query(&db, &project_id, &focus_id, depth, limit)
    })
    .await
}
#[tauri::command]
async fn get_mcp_status() -> Result<serde_json::Value> {
    Ok(
        serde_json::json!({"transport":"stdio","connection":"unknown","detail":"MCP runs independently; GUI does not observe Claude handshake"}),
    )
}
#[tauri::command]
async fn export_backup(db: State<'_, Database>, target: String) -> Result<()> {
    worker(db.inner().clone(), move |db| {
        db.backup(std::path::Path::new(&target))
    })
    .await
}
fn main() {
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
            code_search,
            get_graph,
            get_mcp_status,
            export_backup
        ])
        .run(tauri::generate_context!())
        .expect("Run LuauBrain");
}
