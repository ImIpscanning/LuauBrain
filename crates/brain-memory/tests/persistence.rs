use brain_core::*;
use brain_memory::Database;
use std::sync::{Arc, Barrier};
fn setup() -> (tempfile::TempDir, Database, Project, Project) {
    let tmp = tempfile::tempdir().unwrap();
    let db = Database::open(tmp.path().join("brain.sqlite3")).unwrap();
    std::fs::create_dir(tmp.path().join("a")).unwrap();
    std::fs::create_dir(tmp.path().join("b")).unwrap();
    let a = db.add_project("A", &tmp.path().join("a")).unwrap();
    let b = db.add_project("B", &tmp.path().join("b")).unwrap();
    (tmp, db, a, b)
}
fn input(project: &str, title: &str) -> StoreMemory {
    StoreMemory {
        project_id: project.into(),
        kind: MemoryKind::Decision,
        title: title.into(),
        body: "Use a durable SQLite memory store".into(),
        tags: vec!["architecture".into()],
        source_refs: vec!["docs/decision.md:1".into()],
    }
}
fn query(project: &str, text: &str) -> SearchRequest {
    SearchRequest {
        project_id: project.into(),
        query: text.into(),
        limit: 20,
        kind: None,
        cursor: None,
    }
}
#[test]
fn restart_dedupe_revision_fts_and_project_isolation() {
    let (tmp, db, a, b) = setup();
    let m = db.store(input(&a.id, "Persist memory")).unwrap();
    assert_eq!(db.store(input(&a.id, "Persist memory")).unwrap().id, m.id);
    drop(db);
    let db = Database::open(tmp.path().join("brain.sqlite3")).unwrap();
    assert_eq!(db.get(&a.id, &m.id).unwrap().body, m.body);
    assert_eq!(db.get(&b.id, &m.id).unwrap_err().code, "not_found");
    assert!(db.search(query(&b.id, "SQLite")).unwrap().items.is_empty());
    assert_eq!(db.search(query(&a.id, "SQLite")).unwrap().items.len(), 1);
    let changed = db
        .update(MemoryUpdate {
            id: m.id.clone(),
            expected_revision: 1,
            memory: input(&a.id, "Updated memory"),
        })
        .unwrap();
    assert_eq!(changed.revision, 2);
    assert_eq!(db.history(&a.id, &m.id).unwrap()[0].title, "Persist memory");
    assert_eq!(
        db.update(MemoryUpdate {
            id: m.id.clone(),
            expected_revision: 1,
            memory: input(&a.id, "stale")
        })
        .unwrap_err()
        .code,
        "revision_conflict"
    );
    assert!(db.search(query(&a.id, "Persist")).unwrap().items.is_empty());
    let archived = db.set_archived(&a.id, &m.id, 2, true).unwrap();
    assert!(db.search(query(&a.id, "Updated")).unwrap().items.is_empty());
    db.set_archived(&a.id, &m.id, archived.revision, false)
        .unwrap();
    assert_eq!(db.search(query(&a.id, "Updated")).unwrap().items.len(), 1);
    assert!(db.delete(&a.id, &m.id, false).is_err());
    assert!(db.delete(&b.id, &m.id, true).is_err());
    db.delete(&a.id, &m.id, true).unwrap();
    assert!(db.get(&a.id, &m.id).is_err());
    assert!(db.search(query(&a.id, "SQLite")).unwrap().items.is_empty());
    assert_eq!(
        db.connect()
            .unwrap()
            .query_row("SELECT count(*) FROM memory_versions", [], |r| r
                .get::<_, u32>(0))
            .unwrap(),
        0
    );
}
#[test]
fn concurrent_writers_only_one_revision_wins() {
    let (_tmp, db, a, _) = setup();
    let m = db.store(input(&a.id, "Initial")).unwrap();
    let barrier = Arc::new(Barrier::new(3));
    let threads: Vec<_> = (0..2)
        .map(|i| {
            let db = db.clone();
            let a = a.clone();
            let id = m.id.clone();
            let barrier = barrier.clone();
            std::thread::spawn(move || {
                barrier.wait();
                db.update(MemoryUpdate {
                    id,
                    expected_revision: 1,
                    memory: input(&a.id, &format!("Writer {i}")),
                })
            })
        })
        .collect();
    barrier.wait();
    let results: Vec<_> = threads.into_iter().map(|t| t.join().unwrap()).collect();
    assert_eq!(results.iter().filter(|r| r.is_ok()).count(), 1);
    assert_eq!(
        results
            .iter()
            .filter(|r| r.as_ref().is_err_and(|e| e.code == "revision_conflict"))
            .count(),
        1
    );
    assert_eq!(db.get(&a.id, &m.id).unwrap().revision, 2);
}
#[test]
fn backup_restores_live_wal_and_refuses_overwrite() {
    let (tmp, db, a, _) = setup();
    let m = db.store(input(&a.id, "backup")).unwrap();
    let backup = tmp.path().join("backup.sqlite3");
    db.backup(&backup).unwrap();
    assert!(db.backup(&backup).is_err());
    db.delete(&a.id, &m.id, true).unwrap();
    let restored = Database::restore(&backup, &tmp.path().join("restored.sqlite3")).unwrap();
    assert_eq!(restored.get(&a.id, &m.id).unwrap().title, "backup");
    assert!(Database::restore(&backup, db.path()).is_err());
}
#[test]
fn bounded_pagination_validation_and_fts_literals() {
    let (_tmp, db, a, _) = setup();
    for i in 0..5 {
        db.store(input(&a.id, &format!("item {i}"))).unwrap();
    }
    let mut cursor = None;
    let mut ids = std::collections::HashSet::new();
    loop {
        let p = db
            .list(ListRequest {
                project_id: a.id.clone(),
                limit: 2,
                cursor,
                include_archived: false,
            })
            .unwrap();
        for m in p.items {
            assert!(ids.insert(m.id));
        }
        cursor = p.next_cursor;
        if cursor.is_none() {
            break;
        }
    }
    assert_eq!(ids.len(), 5);
    let mut req = query(&a.id, "SQLite");
    req.limit = 101;
    assert!(db.search(req).is_err());
    for text in ["\" OR *", "' OR 1=1--", "NEAR(sqlite)"] {
        assert!(db.search(query(&a.id, text)).is_ok());
    }
    let mut secret = input(&a.id, "secret");
    secret.body = "ghp_TEST_NOT_REAL".into();
    assert_eq!(db.store(secret).unwrap_err().code, "sensitive_content");
}
#[test]
fn gui_all_project_views_filters_stats_and_change_token() {
    let (_tmp, db, a, b) = setup();
    let token = db.change_token().unwrap();
    let m = db.store(input(&a.id, "Choice A")).unwrap();
    let mut record = input(&b.id, "Choice B");
    record.kind = MemoryKind::Solution;
    db.store(record).unwrap();
    assert_ne!(token, db.change_token().unwrap());
    let page = db
        .list_view(MemoryViewRequest {
            project_id: None,
            kind: Some(MemoryKind::Solution),
            state: Some(MemoryState::Active),
            limit: 20,
            cursor: None,
        })
        .unwrap();
    assert_eq!(page.items.len(), 1);
    assert_eq!(page.items[0].project_id, b.id);
    let result = db
        .search_view(SearchViewRequest {
            project_id: None,
            query: "SQLite".into(),
            kinds: Some(vec![MemoryKind::Decision, MemoryKind::Solution]),
            limit: 20,
            cursor: None,
        })
        .unwrap();
    assert_eq!(result.items.len(), 2);
    let scoped = db
        .search(SearchRequest {
            project_id: a.id.clone(),
            query: "SQLite".into(),
            kind: Some(MemoryKind::Solution),
            limit: 20,
            cursor: None,
        })
        .unwrap();
    assert!(scoped.items.is_empty());
    assert_eq!(db.memory_project(&m.id).unwrap(), a.id);
    assert_eq!(db.stats().unwrap()["memories"], 2);
    assert_eq!(db.stats().unwrap()["solutions"], 1);
}
