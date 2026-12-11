use brain_core::*;
use schemars::JsonSchema;
#[derive(JsonSchema)]
#[allow(dead_code)]
struct Contracts {
    project: Project,
    memory: Memory,
    memory_key: MemoryKey,
    store_memory: StoreMemory,
    memory_update: MemoryUpdate,
    memory_page: Page<Memory>,
    search_page: Page<SearchHit>,
    search_request: SearchRequest,
    list_request: ListRequest,
    memory_view_request: MemoryViewRequest,
    search_view_request: SearchViewRequest,
}
fn main() {
    println!(
        "{}",
        serde_json::to_string_pretty(&schemars::schema_for!(Contracts)).unwrap()
    );
}
