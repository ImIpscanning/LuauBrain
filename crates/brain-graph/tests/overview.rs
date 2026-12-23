#[test]
fn overview_marks_syntax_errors_duplicates_and_dates() {
    let dir = tempfile::tempdir().unwrap();
    let db = brain_memory::Database::open(dir.path().join("db.sqlite3")).unwrap();
    let p = brain_indexer::create_managed_project_in(&db, "g", dir.path()).unwrap();
    let dup = "local function f()\n  local total = 0\n  for i = 1, 10 do total += i end\n  return total\nend\n";
    brain_indexer::create_file(&db, &p.id, "A.luau", dup).unwrap();
    brain_indexer::create_file(&db, &p.id, "B.luau", &dup.replace("  ", "    ")).unwrap();
    brain_indexer::create_file(
        &db,
        &p.id,
        "Broken.luau",
        "local function ok() end\nlocal function bad(\n",
    )
    .unwrap();
    let g = brain_graph::overview(&db, Some(p.id.clone()), 100).unwrap();
    let broken = g
        .nodes
        .iter()
        .find(|n| n.label == "Broken.luau")
        .expect("a script with syntax errors is still indexed");
    assert!(broken.errors > 0);
    assert!(
        g.nodes.iter().filter(|n| n.duplicates == 1).count() == 2,
        "f in A and B are duplicates"
    );
    assert!(g.edges.iter().any(|e| e.kind == "duplicate"));
    assert!(g.nodes.iter().all(|n| n.created_at.is_some()));
}

#[test]
fn every_script_gets_a_star_before_functions_fill_the_cap() {
    let dir = tempfile::tempdir().unwrap();
    let db = brain_memory::Database::open(dir.path().join("db.sqlite3")).unwrap();
    let p = brain_indexer::create_managed_project_in(&db, "g", dir.path()).unwrap();
    let many: String = (0..50)
        .map(|i| format!("local function f{i}() end\n"))
        .collect();
    brain_indexer::create_file(&db, &p.id, "A_Big.luau", &many).unwrap();
    brain_indexer::create_file(&db, &p.id, "Z_Hub.lua", "local function hub() end\n").unwrap();
    let g = brain_graph::overview(&db, Some(p.id.clone()), 10).unwrap();
    assert!(
        g.nodes.iter().any(|n| n.label == "Z_Hub.lua"),
        "the last script is still searchable"
    );
    assert!(g.nodes.len() <= 10);
}

#[test]
fn overview_has_no_fixed_100_cap() {
    let dir = tempfile::tempdir().unwrap();
    let db = brain_memory::Database::open(dir.path().join("db.sqlite3")).unwrap();
    let p = brain_indexer::create_managed_project_in(&db, "g", dir.path()).unwrap();
    for i in 0..250 {
        std::fs::write(p.root.join(format!("S{i}.lua")), "return 1").unwrap();
    }
    brain_indexer::index(&db, &p.id, &std::sync::atomic::AtomicBool::new(false)).unwrap();
    let g = brain_graph::overview(&db, Some(p.id.clone()), 1_000_000).unwrap();
    assert_eq!(g.nodes.len(), 250);
    assert!(!g.truncated);
}
