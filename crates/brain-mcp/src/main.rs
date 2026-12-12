use brain_core::{data_path, error};
use brain_mcp::BrainServer;
use brain_memory::Database;
use rmcp::{ServiceExt, transport::stdio};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args == ["--help"] {
        eprintln!(
            "luaubrain-mcp [--project UUID]\nSTDIO only. Data: LUAUBRAIN_DATA_DIR or canonical user data directory."
        );
        return Ok(());
    }
    let scope = match args.as_slice() {
        [] => None,
        [flag, id] if flag == "--project" => {
            brain_core::validate_id(id)?;
            Some(id.clone())
        }
        _ => {
            return Err(error(
                "invalid_arguments",
                "Expected --project UUID or no arguments",
            )
            .into());
        }
    };
    let db = Database::open(data_path()?)?;
    if let Some(p) = &scope {
        db.project(p)?;
    }
    eprintln!("LuauBrain MCP starting (local STDIO; no network listener)");
    let server = BrainServer::new(db, scope).serve(stdio()).await?;
    server.waiting().await?;
    Ok(())
}
