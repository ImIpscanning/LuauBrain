//! Reproducible synthetic backend benchmark using the public store/search API.
//! Run release; no user data. Optional count argument for a single dataset.
use brain_core::*;
use brain_memory::Database;
use std::time::Instant;
fn main() {
    let counts: Vec<usize> = std::env::args()
        .nth(1)
        .map(|s| vec![s.parse().expect("count")])
        .unwrap_or_else(|| vec![1_000, 10_000, 100_000]);
    for count in counts {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("bench.sqlite3");
        let db = Database::open(&path).unwrap();
        let project = db.add_project("Synthetic benchmark", tmp.path()).unwrap();
        let start = Instant::now();
        for i in 0..count {
            db.store(StoreMemory{project_id:project.id.clone(),kind:MemoryKind::Decision,title:format!("Benchmark item {i}"),body:format!("Durable Luau knowledge item{i}. Use SQLite WAL and project isolation for memory recovery."),tags:vec!["synthetic".into()],source_refs:vec!["benchmark fixture".into()]}).unwrap();
        }
        let ingest_ms = start.elapsed().as_secs_f64() * 1000.;
        drop(db);
        let start = Instant::now();
        let db = Database::open(&path).unwrap();
        let reopen_ms = start.elapsed().as_secs_f64() * 1000.;
        let mut samples = Vec::new();
        for _ in 0..100 {
            let start = Instant::now();
            let result = db
                .search(SearchRequest {
                    project_id: project.id.clone(),
                    query: "Durable Luau knowledge".into(),
                    limit: 20,
                    kind: None,
                    cursor: None,
                })
                .unwrap();
            assert_eq!(result.items.len(), 20);
            samples.push(start.elapsed().as_secs_f64() * 1000.);
        }
        samples.sort_by(f64::total_cmp);
        let resident_kib = std::fs::read_to_string("/proc/self/status")
            .ok()
            .and_then(|s| {
                s.lines()
                    .find(|l| l.starts_with("VmRSS:"))
                    .map(str::to_owned)
            });
        println!(
            "{}",
            serde_json::json!({"elements":count,"ingest_ms":ingest_ms,"db_reopen_ms":reopen_ms,"search_p50_ms":samples[49],"search_p95_ms":samples[94],"resident":resident_kib,"body_bytes_approx":100,"samples":100,"query":"Durable Luau knowledge","query_matches_all":true})
        );
    }
}
