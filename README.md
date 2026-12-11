# LuauBrain

Local Rust memory and Luau indexing for Claude Code, with the integrated Claude Tauri 2/React shell and original MIT Black Hole renderer. **Development preview, not production-ready.** No Electron, Node memory server, VPS, paid embeddings or remote database.

Implemented: SQLite WAL/FTS5, persistent project memories, dedupe, optimistic updates/history, archive/restore/delete, backup/recovery, 19 typed MCP tools, CLI, incremental Luau indexer, optional watcher, bounded explicit memory graph and generated Rust→TypeScript contracts. MCP works with the GUI closed. The integrated Monaco editor edits memory text; project-file editing, Luau LSP, Rojo resolution and final UX remain pending.

## Build core

Install Rust via rustup. The repository pins its toolchain. From root:

```powershell
cargo build --locked --release --workspace
cargo test --locked --workspace
node scripts/mcp-smoke.mjs target/release
```

Windows outputs: `target/release/luaubrain.exe`, `target/release/luaubrain-mcp.exe`. Node is needed only for frontend tooling and the independent test client.

```powershell
.\target\release\luaubrain.exe project add "MyGame" "C:\Projects\MyGame"
.\target\release\luaubrain.exe project list
.\target\release\luaubrain.exe index PROJECT_UUID
.\target\release\luaubrain.exe watch PROJECT_UUID
```

Watch is opt-in; Ctrl+C cancels it. Only register authorized project folders. Hidden, ignored, common secret paths, binaries and oversized files are excluded. Secret detection is incomplete; do not import credentials.

## Desktop and Windows installer

Install [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) and Node 22+:

```powershell
cd apps/desktop
npm ci
npm run tauri -- dev
npm run tauri -- build
```

Installer output: `apps/desktop/src-tauri/target/release/bundle/nsis`. MCP is built separately using the root Cargo command. CI builds Windows/Linux core, checks frontend and builds Windows installer artifacts, without publishing releases. Consult [verified status](docs/STATUS.md) before assuming a native build passed.

## Connect Claude Code

Copy binaries to a stable folder. Get the UUID from project list, then:

```powershell
claude mcp add --transport stdio --scope user luaubrain -- "C:\Tools\LuauBrain\luaubrain-mcp.exe" --project PROJECT_UUID
claude mcp list
```

`--project` limits access to one registered project. Omit only to allow every registered project. Verify your installed flags with `claude mcp add --help`. Ask Claude to call project_list, store a short decision, restart, and retrieve it with memory_search. Actual Claude Code connectivity is not claimed until tested locally. No hooks/settings are installed automatically.

GUI/MCP share the canonical per-user data directory resolved by directories::ProjectDirs (LocalAppData on Windows), independent of cwd. `LUAUBRAIN_DATA_DIR` overrides it with an absolute directory; use the same value for both processes if overridden. Memory/GUI work offline; Claude may need its service connection.

## Backup/export

```powershell
luaubrain backup "C:\Backups\brain-new.sqlite3"
luaubrain restore "C:\Backups\brain-new.sqlite3" "C:\Recovery\brain.sqlite3"
luaubrain export PROJECT_UUID "C:\Backups\memories-new.json"
```

Destinations must be new absolute paths. Stop processes and select the recovery directory with LUAUBRAIN_DATA_DIR to use a restore. JSON export contains current memories (including archived), not history/index/edges; use DB backup for full recovery. Private DB/export data is excluded from Git.

## Engineering

- [Contracts](docs/CONTRACTS.md), [architecture](docs/ARCHITECTURE.md), [Claude handoff](docs/CLAUDE_HANDOFF.md), [status](docs/STATUS.md), [measurements](docs/BENCHMARKS.md).
- Codex implements/reviews backend and integration; Claude frontend at 6ed5bdc is preserved in the integration PR and Claude leads remaining frontend/UX. Use branches/PRs, never force-push or automatically overwrite main.
- Extracted MIT renderer: `vendor/second-brain-black-hole-0.1.3/second-brain-black-hole-0.1.3/`. Original williamwasen attribution/license is preserved; see [notices](THIRD_PARTY_NOTICES.md).
