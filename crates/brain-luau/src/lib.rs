use brain_core::*;
use full_moon::{ast, node::Node, visitors::Visitor};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Symbol {
    pub name: String,
    pub kind: String,
    pub start_line: usize,
    pub end_line: usize,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Analysis {
    pub symbols: Vec<Symbol>,
    pub requires: Vec<RequireRef>,
    pub references_are_inferred: bool,
    /// Syntax errors found; the file is still indexed with whatever could be parsed.
    #[serde(default)]
    pub syntax_errors: usize,
}
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RequireRef {
    pub expression: String,
    pub start_line: usize,
    pub provenance: String,
    pub resolved_path: Option<String>,
}
#[derive(Default)]
struct Collector {
    symbols: Vec<Symbol>,
    requires: Vec<RequireRef>,
}
impl Collector {
    fn push(&mut self, node: &impl Node, name: String, kind: &str) {
        if self.symbols.len() < 10_000 {
            self.symbols.push(Symbol {
                name: name.trim().into(),
                kind: kind.into(),
                start_line: node.start_position().map_or(1, |p| p.line()),
                end_line: node.end_position().map_or(1, |p| p.line()),
            });
        }
    }
}
impl Visitor for Collector {
    fn visit_function_declaration(&mut self, node: &ast::FunctionDeclaration) {
        self.push(node, node.name().to_string(), "function");
    }
    fn visit_local_function(&mut self, node: &ast::LocalFunction) {
        self.push(node, node.name().to_string(), "local_function");
    }
    fn visit_type_declaration(&mut self, node: &ast::luau::TypeDeclaration) {
        self.push(node, node.type_name().to_string(), "type");
    }
    fn visit_local_assignment(&mut self, node: &ast::LocalAssignment) {
        for name in node.names().iter() {
            self.push(name, name.to_string(), "variable");
        }
    }
    fn visit_function_call(&mut self, node: &ast::FunctionCall) {
        if !matches!(node.prefix(), ast::Prefix::Name(n) if n.token().to_string()=="require") {
            return;
        }
        let mut suffixes = node.suffixes();
        let Some(ast::Suffix::Call(ast::Call::AnonymousCall(args))) = suffixes.next() else {
            return;
        };
        let expression = match args.as_ref() {
            ast::FunctionArgs::Parentheses { arguments, .. } if arguments.len() == 1 => {
                arguments.iter().next().map(ToString::to_string)
            }
            ast::FunctionArgs::String(s) => Some(s.to_string()),
            _ => None,
        };
        if let Some(expression) = expression.filter(|s| s.len() <= 512)
            && self.requires.len() < 1024
        {
            self.requires.push(RequireRef {
                expression: expression.trim().into(),
                start_line: node.start_position().map_or(1, |p| p.line()),
                provenance: "ast_call_unresolved".into(),
                resolved_path: None,
            });
        }
    }
}
pub fn analyze(code: &str) -> Result<Analysis> {
    if code.len() > MAX_FILE_BYTES {
        return Err(error("file_too_large", "Luau file exceeds 50 MiB"));
    }
    // Tolerant parse: a script with a syntax error is still indexed (its parsable part) and reports the count,
    // instead of silently disappearing from LuauBrain.
    let result = full_moon::parse_fallible(code, full_moon::LuaVersion::luau());
    let syntax_errors = result.errors().len();
    let mut collector = Collector::default();
    collector.visit_ast(result.ast());
    // Calls are confirmed syntactically. Runtime targets and shadowed `require` are unresolved.
    let inferred = !collector.requires.is_empty();
    Ok(Analysis {
        symbols: collector.symbols,
        requires: collector.requires,
        references_are_inferred: inferred,
        syntax_errors,
    })
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn luau_types_and_methods() {
        let a=analyze("export type Pair<T> = {left:T,right:T}\nlocal function id<T>(x:T):T return x end\nfunction Foo:bar(x:number):number return x + 1 end").unwrap();
        assert!(
            a.symbols
                .iter()
                .any(|s| s.name == "Pair" && s.kind == "type")
        );
        assert!(a.symbols.iter().any(|s| s.name == "id"));
        assert!(a.symbols.iter().any(|s| s.name == "Foo:bar"));
        assert!(analyze("local x = if true then 1 else 2\nx += 1\n").is_ok());
        assert!(analyze("local function broken(").unwrap().syntax_errors > 0);
        assert_eq!(analyze("local function ok() end").unwrap().syntax_errors, 0);
    }
    #[test]
    fn requires_are_ast_calls_and_never_executed() {
        let a=analyze("-- require('not-a-call')\nlocal x = require(script.Parent.Util)\nlocal y = require('./module')\nlocal text = \"require('fake')\"\n").unwrap();
        assert_eq!(a.requires.len(), 2);
        assert_eq!(a.requires[0].expression, "script.Parent.Util");
        assert!(a.requires.iter().all(|r| r.resolved_path.is_none()));
        assert!(a.references_are_inferred);
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Diagnostic {
    pub message: String,
    pub start_line: usize,
    pub start_column: usize,
    pub end_line: usize,
    pub end_column: usize,
}

/// Syntax diagnostics (1-based lines/columns). Type checking needs luau-lsp and is not done here.
pub fn diagnostics(code: &str) -> Vec<Diagnostic> {
    match full_moon::parse_fallible(code, full_moon::LuaVersion::luau()).into_result() {
        Ok(_) => Vec::new(),
        Err(errors) => errors
            .iter()
            .take(100)
            .map(|e| {
                let (a, b) = e.range();
                Diagnostic {
                    message: e.error_message().into_owned(),
                    start_line: a.line(),
                    start_column: a.character(),
                    end_line: b.line(),
                    end_column: b.character().max(a.character() + 1),
                }
            })
            .collect(),
    }
}

#[cfg(test)]
mod diagnostics_tests {
    #[test]
    fn reports_syntax_errors() {
        assert!(super::diagnostics("local x: number = 1\nreturn x").is_empty());
        let d = super::diagnostics("local function f(\nend end");
        assert!(!d.is_empty() && d[0].start_line >= 1);
    }
}
