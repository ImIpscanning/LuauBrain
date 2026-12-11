use brain_core::*;
use brain_memory::Database;
use std::sync::atomic::AtomicBool;
#[test]
fn incremental_ignored_secret_changed_deleted_and_cancelled() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().join("project");
    std::fs::create_dir(&root).unwrap();
    std::fs::write(root.join(".gitignore"), "ignored.luau\n").unwrap();
    std::fs::write(
        root.join("main.luau"),
        "local function hello(x:number):number return x end",
    )
    .unwrap();
    for path in ["ignored.luau", ".env", "tokens.lua"] {
        std::fs::write(root.join(path), "local secret = 1").unwrap();
    }
    let db = Database::open(tmp.path().join("test.sqlite3")).unwrap();
    let p = db.add_project("test", &root).unwrap();
    let first = brain_indexer::index(&db, &p.id, &AtomicBool::new(false)).unwrap();
    assert_eq!(first.indexed, 1);
    assert_eq!(
        brain_indexer::index(&db, &p.id, &AtomicBool::new(false))
            .unwrap()
            .unchanged,
        1
    );
    assert_eq!(
        brain_indexer::search(&db, &p.id, "hello", 10)
            .unwrap()
            .len(),
        1
    );
    std::fs::write(
        root.join("main.luau"),
        "local function changed() return 1 end",
    )
    .unwrap();
    assert_eq!(
        brain_indexer::index(&db, &p.id, &AtomicBool::new(false))
            .unwrap()
            .indexed,
        1
    );
    assert!(
        brain_indexer::search(&db, &p.id, "hello", 10)
            .unwrap()
            .is_empty()
    );
    std::fs::write(root.join("main.luau"), "-- ghp_INNOCUOUS_TEST\nreturn 1").unwrap();
    assert_eq!(
        brain_indexer::index(&db, &p.id, &AtomicBool::new(false))
            .unwrap()
            .skipped,
        1
    );
    assert!(
        brain_indexer::search(&db, &p.id, "changed", 10)
            .unwrap()
            .is_empty()
    );
    std::fs::write(root.join("main.luau"), "return 42").unwrap();
    brain_indexer::index(&db, &p.id, &AtomicBool::new(false)).unwrap();
    std::fs::remove_file(root.join("main.luau")).unwrap();
    assert!(
        brain_indexer::index(&db, &p.id, &AtomicBool::new(true))
            .unwrap()
            .cancelled
    );
    assert_eq!(
        brain_indexer::search(&db, &p.id, "42", 10).unwrap().len(),
        1
    );
    assert_eq!(
        brain_indexer::index(&db, &p.id, &AtomicBool::new(false))
            .unwrap()
            .removed,
        1
    );
    assert!(authorized_path(&root, std::path::Path::new("../other")).is_err());
}
#[cfg(unix)]
#[test]
fn symlink_outside_root_not_indexed() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().join("project");
    std::fs::create_dir(&root).unwrap();
    std::fs::write(tmp.path().join("private.luau"), "return 'private'").unwrap();
    std::os::unix::fs::symlink(tmp.path().join("private.luau"), root.join("escape.luau")).unwrap();
    assert_eq!(
        authorized_path(&root, std::path::Path::new("escape.luau"))
            .unwrap_err()
            .code,
        "outside_project"
    );
    let db = Database::open(tmp.path().join("test.sqlite3")).unwrap();
    let p = db.add_project("test", &root).unwrap();
    assert_eq!(
        brain_indexer::index(&db, &p.id, &AtomicBool::new(false))
            .unwrap()
            .indexed,
        0
    );
}
