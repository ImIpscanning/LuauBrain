use brain_core::*;
use brain_memory::Database;

#[derive(Debug, serde::Serialize)]
pub struct Context {
    pub memories: Vec<SearchHit>,
    pub used_chars: usize,
    pub untrusted_data: bool,
}
/// A character budget, not an exact model token count. Never truncate provenance silently.
pub fn context(db: &Database, request: SearchRequest, budget: usize) -> Result<Context> {
    if !(256..=32_768).contains(&budget) {
        return Err(error(
            "invalid_budget",
            "Budget must be 256..32768 characters",
        ));
    }
    let mut used_chars = 0;
    let mut memories = Vec::new();
    for hit in db.search(request)?.items {
        let size = hit.memory.body.chars().count()
            + hit.memory.title.chars().count()
            + hit
                .memory
                .source_refs
                .iter()
                .map(|s| s.chars().count())
                .sum::<usize>();
        if used_chars + size > budget {
            continue;
        }
        used_chars += size;
        memories.push(hit);
    }
    Ok(Context {
        memories,
        used_chars,
        untrusted_data: true,
    })
}
