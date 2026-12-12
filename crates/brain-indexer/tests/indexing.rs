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

#[test]
fn save_file_checks_hash_and_root() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("proj");
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("a.luau"), "local x = 1\n").unwrap();
    std::fs::write(dir.path().join("outside.luau"), "secret").unwrap();
    let db = brain_memory::Database::open(dir.path().join("db.sqlite3")).unwrap();
    let p = db.add_project("p", &root).unwrap();
    brain_indexer::index(&db, &p.id, &std::sync::atomic::AtomicBool::new(false)).unwrap();
    assert_eq!(brain_indexer::project_files(&db, &p.id).unwrap(), vec!["a.luau"]);
    let f = brain_indexer::read_file(&db, &p.id, "a.luau").unwrap();
    assert!(brain_indexer::save_file(&db, &p.id, "a.luau", "local y = 2\n", "stale").is_err());
    let saved = brain_indexer::save_file(&db, &p.id, "a.luau", "local y = 2\n", &f.hash).unwrap();
    assert_eq!(saved.content, "local y = 2\n");
    assert!(brain_indexer::read_file(&db, &p.id, "../outside.luau").is_err());
    db.remove_project(&p.id).unwrap();
    assert!(db.project(&p.id).is_err());
    assert!(root.join("a.luau").exists(), "remove_project must not delete files");
}

#[test]
fn managed_project_and_create_file() {
    let dir = tempfile::tempdir().unwrap();
    let db = brain_memory::Database::open(dir.path().join("db.sqlite3")).unwrap();
    let p = brain_indexer::create_managed_project_in(&db, "Mi Juego: v2", dir.path()).unwrap();
    assert!(p.root.ends_with("Mi Juego_ v2"));
    let f = brain_indexer::create_file(&db, &p.id, "src/Net.luau", "local function ping() end\nreturn ping\n").unwrap();
    assert_eq!(f.symbols.len(), 1);
    assert_eq!(brain_indexer::project_files(&db, &p.id).unwrap(), vec!["src/Net.luau"]);
    assert!(brain_indexer::create_file(&db, &p.id, "src/Net.luau", "x").is_err(), "never overwrites");
    assert!(brain_indexer::create_file(&db, &p.id, "../evil.luau", "x").is_err());
    assert!(brain_indexer::create_file(&db, &p.id, "run.exe", "x").is_err());
}

#[test]
fn large_scripts_up_to_50_mib() {
    let dir = tempfile::tempdir().unwrap();
    let db = brain_memory::Database::open(dir.path().join("db.sqlite3")).unwrap();
    let p = brain_indexer::create_managed_project_in(&db, "big", dir.path()).unwrap();
    // ~3 MiB of real Luau: far above the old 64 KiB limit.
    let body: String = (0..60_000).map(|i| format!("local function f{i}() return {i} end\n")).collect();
    assert!(body.len() > 2 * 1024 * 1024);
    let f = brain_indexer::create_file(&db, &p.id, "Big.luau", &body).unwrap();
    assert_eq!(f.symbols.len(), 10_000, "symbols are capped per file; the whole file is still indexed");
    assert!(brain_indexer::read_file(&db, &p.id, "Big.luau").unwrap().content.len() > 2 * 1024 * 1024);
    let too_big = "x".repeat(50 * 1024 * 1024 + 1);
    assert!(brain_indexer::create_file(&db, &p.id, "Huge.luau", &too_big).is_err());
}
