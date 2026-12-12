use brain_memory::Database;
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
        mpsc::channel,
    },
    time::Duration,
};
#[test]
fn watcher_detects_change_then_stops_on_cancellation() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().join("project");
    std::fs::create_dir(&root).unwrap();
    std::fs::write(root.join("main.luau"), "return 1").unwrap();
    let db = Database::open(tmp.path().join("memory.sqlite3")).unwrap();
    let p = db.add_project("Watch", &root).unwrap();
    let cancel = Arc::new(AtomicBool::new(false));
    let token = cancel.clone();
    let worker_db = db.clone();
    let project = p.id.clone();
    let (sender, receiver) = channel();
    let task = std::thread::spawn(move || {
        brain_indexer::watch(&worker_db, &project, &token, |report| {
            sender.send(report).unwrap();
        })
    });
    receiver
        .recv_timeout(Duration::from_secs(5))
        .unwrap()
        .unwrap();
    std::fs::write(
        root.join("main.luau"),
        "local function changed() return 42 end",
    )
    .unwrap();
    let report = receiver
        .recv_timeout(Duration::from_secs(5))
        .unwrap()
        .unwrap();
    assert_eq!(report.indexed, 1);
    cancel.store(true, Ordering::Relaxed);
    task.join().unwrap().unwrap();
    assert_eq!(
        brain_indexer::search(&db, &p.id, "changed", 20)
            .unwrap()
            .len(),
        1
    );
}
