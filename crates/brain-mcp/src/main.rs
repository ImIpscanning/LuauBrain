#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    brain_mcp::run_stdio(std::env::args().skip(1).collect()).await
}
