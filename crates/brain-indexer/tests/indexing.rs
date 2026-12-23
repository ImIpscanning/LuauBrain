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
    assert_eq!(
        brain_indexer::project_files(&db, &p.id).unwrap(),
        vec!["a.luau"]
    );
    let f = brain_indexer::read_file(&db, &p.id, "a.luau").unwrap();
    assert!(brain_indexer::save_file(&db, &p.id, "a.luau", "local y = 2\n", "stale").is_err());
    let saved = brain_indexer::save_file(&db, &p.id, "a.luau", "local y = 2\n", &f.hash).unwrap();
    assert_eq!(saved.content, "local y = 2\n");
    assert!(brain_indexer::read_file(&db, &p.id, "../outside.luau").is_err());
    db.remove_project(&p.id).unwrap();
    assert!(db.project(&p.id).is_err());
    assert!(
        root.join("a.luau").exists(),
        "remove_project must not delete files"
    );
}

#[test]
fn managed_project_and_create_file() {
    let dir = tempfile::tempdir().unwrap();
    let db = brain_memory::Database::open(dir.path().join("db.sqlite3")).unwrap();
    let p = brain_indexer::create_managed_project_in(&db, "Mi Juego: v2", dir.path()).unwrap();
    assert!(p.root.ends_with("Mi Juego_ v2"));
    let f = brain_indexer::create_file(
        &db,
        &p.id,
        "src/Net.luau",
        "local function ping() end\nreturn ping\n",
    )
    .unwrap();
    assert_eq!(f.symbols.len(), 1);
    assert_eq!(
        brain_indexer::project_files(&db, &p.id).unwrap(),
        vec!["src/Net.luau"]
    );
    assert!(
        brain_indexer::create_file(&db, &p.id, "src/Net.luau", "x").is_err(),
        "never overwrites"
    );
    assert!(brain_indexer::create_file(&db, &p.id, "../evil.luau", "x").is_err());
    assert!(brain_indexer::create_file(&db, &p.id, "run.exe", "x").is_err());
}

#[test]
fn large_scripts_up_to_50_mib() {
    let dir = tempfile::tempdir().unwrap();
    let db = brain_memory::Database::open(dir.path().join("db.sqlite3")).unwrap();
    let p = brain_indexer::create_managed_project_in(&db, "big", dir.path()).unwrap();
    // ~3 MiB of real Luau: far above the old 64 KiB limit.
    let body: String = (0..60_000)
        .map(|i| format!("local function f{i}() return {i} end\n"))
        .collect();
    assert!(body.len() > 2 * 1024 * 1024);
    let f = brain_indexer::create_file(&db, &p.id, "Big.luau", &body).unwrap();
    assert_eq!(
        f.symbols.len(),
        10_000,
        "symbols are capped per file; the whole file is still indexed"
    );
    assert!(
        brain_indexer::read_file(&db, &p.id, "Big.luau")
            .unwrap()
            .content
            .len()
            > 2 * 1024 * 1024
    );
    let too_big = "x".repeat(50 * 1024 * 1024 + 1);
    assert!(brain_indexer::create_file(&db, &p.id, "Huge.luau", &too_big).is_err());
}

#[test]
fn import_copies_folders_byte_for_byte_and_never_overwrites() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().join("project");
    let src = tmp.path().join("Downloads").join("Juego");
    std::fs::create_dir_all(&root).unwrap();
    std::fs::create_dir_all(src.join("modulos")).unwrap();
    let bytes = b"-- \xc3\xb1 acentos\r\nlocal function a() return 1 end\r\n".to_vec();
    std::fs::write(src.join("main.luau"), &bytes).unwrap();
    std::fs::write(src.join("modulos").join("util.lua"), "return {}").unwrap();
    std::fs::write(src.join("logo.png"), [0u8; 4]).unwrap();
    std::fs::write(src.join("secrets.lua"), "x").unwrap();
    let db = Database::open(tmp.path().join("test.sqlite3")).unwrap();
    let p = db.add_project("test", &root).unwrap();
    let r = brain_indexer::import_paths(&db, &p.id, std::slice::from_ref(&src)).unwrap();
    assert_eq!(r.imported.len(), 2, "{r:?}");
    assert_eq!(std::fs::read(root.join("Juego/main.luau")).unwrap(), bytes);
    assert!(root.join("Juego/modulos/util.lua").is_file());
    assert!(!root.join("Juego/logo.png").exists() && !root.join("Juego/secrets.lua").exists());
    assert_eq!(r.skipped.len(), 1); // the secret-named script, with its reason
    let again = brain_indexer::import_paths(&db, &p.id, &[src]).unwrap();
    assert!(again.imported.is_empty() && again.skipped.len() == 3);
    assert!(
        !brain_indexer::search(&db, &p.id, "a", 10)
            .unwrap()
            .is_empty()
    );
}

#[test]
fn scripts_larger_than_memory_limit_are_indexed() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().join("p");
    std::fs::create_dir(&root).unwrap();
    let big = "local function hubMain() return 1 end\n".to_string()
        + &"-- relleno del hub\n".repeat(9000);
    assert!(big.len() > 150_000);
    std::fs::write(root.join("Hub.lua"), &big).unwrap();
    let db = Database::open(tmp.path().join("t.sqlite3")).unwrap();
    let p = db.add_project("t", &root).unwrap();
    let r = brain_indexer::index(&db, &p.id, &AtomicBool::new(false)).unwrap();
    assert_eq!((r.indexed, r.skipped), (1, 0));
    assert!(
        !brain_indexer::search(&db, &p.id, "hubMain", 5)
            .unwrap()
            .is_empty()
    );
}

#[test]
fn edit_replaces_only_unique_snippets_all_or_nothing() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().join("p");
    std::fs::create_dir(&root).unwrap();
    std::fs::write(
        root.join("Hub.lua"),
        "local speed = 1\nlocal x = 0\nlocal x = 0\n",
    )
    .unwrap();
    let db = Database::open(tmp.path().join("t.sqlite3")).unwrap();
    let p = db.add_project("t", &root).unwrap();
    brain_indexer::index(&db, &p.id, &AtomicBool::new(false)).unwrap();
    let e = |o: &str, n: &str| (o.to_string(), n.to_string());
    assert!(
        brain_indexer::edit_file(
            &db,
            &p.id,
            "Hub.lua",
            &[e("speed = 1", "speed = 2"), e("local x = 0", "")]
        )
        .is_err()
    );
    assert!(
        std::fs::read_to_string(root.join("Hub.lua"))
            .unwrap()
            .contains("speed = 1"),
        "nothing saved on failure"
    );
    brain_indexer::edit_file(&db, &p.id, "Hub.lua", &[e("speed = 1", "speed = 2")]).unwrap();
    assert_eq!(
        std::fs::read_to_string(root.join("Hub.lua")).unwrap(),
        "local speed = 2\nlocal x = 0\nlocal x = 0\n"
    );
}

#[test]
fn write_overwrites_and_trash_is_recoverable() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().join("p");
    std::fs::create_dir(&root).unwrap();
    let db = Database::open(tmp.path().join("t.sqlite3")).unwrap();
    let p = db.add_project("t", &root).unwrap();
    brain_indexer::write_file(&db, &p.id, "src/A.lua", "return 1").unwrap();
    brain_indexer::write_file(&db, &p.id, "src/A.lua", "return 2").unwrap();
    assert_eq!(
        std::fs::read_to_string(root.join("src/A.lua")).unwrap(),
        "return 2"
    );
    let moved = brain_indexer::trash_file(&db, &p.id, "src/A.lua").unwrap();
    assert!(!root.join("src/A.lua").exists());
    assert_eq!(std::fs::read_to_string(moved).unwrap(), "return 2");
    assert!(
        brain_indexer::search(&db, &p.id, "return", 5)
            .unwrap()
            .is_empty()
    );
}
