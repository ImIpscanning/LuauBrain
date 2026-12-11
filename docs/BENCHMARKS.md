# Measured backend baseline — 2026-12-11

Cloud Linux 6.18.64 x86_64 environment; `/proc/cpuinfo` reports AMD EPYC 9V74 80-Core Processor, ~2.60GHz, with 9 logical CPUs visible in the allocated environment (not exclusive physical hardware). `free -m` reported 9967MiB RAM, no swap. Rust 1.100.1, release with thin LTO, bundled SQLite via rusqlite 0.44.0. Other compilation activity could affect timings. These are not Windows 11 measurements.

Command: `cargo run --release -p brain-memory --example benchmark`. Fresh temporary database per dataset, public store API, ~100-byte synthetic bodies, UUID project, unique titles, one tag/source, WAL, each insert its own transaction. Reopen DB after ingestion. Search query `Durable Luau knowledge` matches every row, limit 20, 100 repeated samples, warm OS cache; p50 index 49 and p95 index 94 of sorted timings. No embeddings, GUI, network, or renderer in this measurement.

| Memories | Ingest total | Reopen DB | Search p50 | Search p95 | Current process RSS after queries |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1,000 | 702.34ms | 0.60ms | 1.71ms | 2.05ms | 4084KiB |
| 10,000 | 5421.10ms | 0.16ms | 10.68ms | 18.47ms | 4080KiB |
| 100,000 | 60784.73ms | 0.31ms | 119.40ms | 196.84ms | 4244KiB |

RSS was read from `/proc/self/status` VmRSS at the end of each dataset; it is **not peak RAM**. Reopen measures only Database::open, not application startup. Ingest measures memory insertion, not filesystem indexing. Results satisfy the provisional 10k lexical-search p95 <200ms target in this environment. Broad queries grow with dataset size; indexed selective-query workloads and cold caches must be measured separately.

Not yet measured: CPU utilization/peak RSS, desktop startup, GUI RAM, GPU FPS, long-running leaks, Windows performance, file-index throughput at 1k/10k/100k files. Do not infer those from this table. Benchmark source is committed for reproduction. Raw benchmark databases are temporary and never committed.
