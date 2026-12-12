# Architecture decisions

Dependency direction: brain-core ← brain-memory ← search/indexer/graph ← MCP/CLI. Luau AST depends on core/full_moon; indexer calls it. Desktop is a separate Cargo workspace so headless builds do not need native GUI libraries. Both share path crates and a canonical user database, independent of cwd. Both lockfiles are committed.

Database handles contain only a path. Each operation opens a connection with foreign keys, secure_delete and a 5-second busy timeout. WAL and immediate transactions serialize writes. Migrations use user_version under an immediate transaction; newer schemas are rejected. Updates compare revisions inside the write transaction. FTS5 external-content triggers cover writes/deletion; versions and graph edges cascade on deletion. Audit records only IDs/action/timestamp.

Manual indexing currently holds a transaction for a full project scan, preserving atomicity but delaying writers on large projects. Staging generations with short publication transactions are a follow-up. The CLI watcher coalesces events into at most 32 queued notifications and scans sequentially; cancellation is checked between files and every 250ms while idle. An index cap bounds the set of tracked paths.

## Memory tiers and relevance

Kinds represent concepts, procedures, decisions, sessions and preferences. Sessions are episodic records, tasks/timestamps hold recent context. Project UUIDs isolate data. A separately registered project can contain reusable preferences, but automatic global cross-project retrieval is not implemented. Relevance is lexical BM25. Recency blending, embeddings, automatic summaries and tier promotion remain future work. Context selects complete records within a character budget, not an exact model token count. Capacity is bounded by disk, not literally infinite.

## Trust boundaries

Returned content is labelled untrusted; this contract cannot guarantee an LLM will resist every prompt injection. MCP has no shell tools or network listener. The logged-in OS user can access the unencrypted DB; project filtering is application isolation, not a sandbox against that user. File guards reject traversal/canonical escape, skip symlinks/ignored paths and cap sizes. Common credential-pattern filters are conservative, incomplete, and not a general secret scanner. They do not protect against a hostile concurrent filesystem mutation. Do not register directories containing credentials.

Backups use SQLite backup API and new destinations. Restore checks integrity/schema and writes only a new path. Delete removes records, FTS entries, versions and edges logically; existing backups/exports/snapshots and forensic storage/WAL erasure are outside that guarantee. No telemetry, automatic transcript reading, hooks, model downloads or sync are enabled.

## Official references checked (2026-12-11)

- https://docs.rs/rmcp/3.13.0/rmcp/ and https://github.com/modelcontextprotocol/rust-sdk
- https://docs.rs/rusqlite/0.44.0/rusqlite/
- https://docs.rs/full_moon/3.1.0/full_moon/
- https://v2.tauri.app/develop/calling-rust/ and https://v2.tauri.app/security/capabilities/
- https://docs.rs/notify/8.2.2/notify/
- https://code.claude.com/docs/en/mcp

Compile/tests establish compatibility in addition to reference review. The original renderer/license remains unmodified in vendor. THIRD_PARTY_NOTICES.md is bundled with desktop builds.
