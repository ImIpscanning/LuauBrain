use brain_core::*;
use brain_memory::Database;
use std::{path::Path, sync::atomic::AtomicBool};
#[tokio::main]
async fn main() -> std::result::Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.is_empty() || args == ["--help"] {
        println!(
            "luaubrain project add NAME ROOT\nluaubrain project list\nluaubrain index PROJECT_UUID\nluaubrain watch PROJECT_UUID (Ctrl+C to stop)\nluaubrain backup NEW_ABSOLUTE_PATH\nluaubrain restore BACKUP NEW_ABSOLUTE_DB_PATH\nluaubrain export PROJECT_UUID NEW_ABSOLUTE_JSON_PATH\nLUAUBRAIN_DATA_DIR selects an absolute data directory."
        );
        return Ok(());
    }
    let db = Database::open(data_path()?)?;
    if let [command, project] = args.as_slice()
        && command == "watch"
    {
        let cancel = std::sync::Arc::new(AtomicBool::new(false));
        let token = cancel.clone();
        let project = project.clone();
        let mut task = tokio::task::spawn_blocking(move || {
            brain_indexer::watch(&db, &project, &token, |result| match result {
                Ok(report) => eprintln!("{}", serde_json::to_string(&report).expect("report")),
                Err(e) => eprintln!("{e}"),
            })
        });
        tokio::select! {
            result=&mut task=>{result??;},
            result=tokio::signal::ctrl_c()=>{result?;cancel.store(true,std::sync::atomic::Ordering::Relaxed);task.await??;}
        }
        return Ok(());
    }
    let result = match args
        .iter()
        .map(String::as_str)
        .collect::<Vec<_>>()
        .as_slice()
    {
        ["project", "add", name, root] => {
            serde_json::to_value(db.add_project(name, Path::new(root))?)?
        }
        ["project", "list"] => serde_json::to_value(db.projects()?)?,
        ["index", project] => {
            serde_json::to_value(brain_indexer::index(&db, project, &AtomicBool::new(false))?)?
        }
        ["backup", path] => {
            db.backup(Path::new(path))?;
            serde_json::json!({"backup_created":true})
        }
        ["restore", source, target] => {
            Database::restore(Path::new(source), Path::new(target))?;
            serde_json::json!({"restored":true})
        }
        ["export", project, path] => {
            if !Path::new(path).is_absolute() {
                return Err(error("invalid_path", "Export path must be absolute").into());
            }
            let mut output = std::fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(path)?;
            use std::io::Write;
            output.write_all(b"{\"schema_version\":1,\"memories\":[")?;
            let mut cursor = None;
            let mut first = true;
            loop {
                let page = db.list(ListRequest {
                    project_id: (*project).into(),
                    limit: 100,
                    cursor,
                    include_archived: true,
                })?;
                for m in page.items {
                    if !first {
                        output.write_all(b",")?;
                    }
                    first = false;
                    serde_json::to_writer(&mut output, &m)?;
                }
                cursor = page.next_cursor;
                if cursor.is_none() {
                    break;
                }
            }
            output.write_all(b"]}")?;
            output.sync_all()?;
            serde_json::json!({"exported":true})
        }
        _ => return Err(error("invalid_arguments", "Run luaubrain --help").into()),
    };
    println!("{}", serde_json::to_string_pretty(&result)?);
    Ok(())
}
