mod css;
mod value;

use std::{collections::HashSet, fmt::Write};

use oxc_allocator::Allocator;
use oxc_ast::{AstKind, ast::*};
use oxc_parser::Parser;
use oxc_semantic::{AstNodes, SemanticBuilder};
use oxc_span::{GetSpan, SourceType, Span};
use oxc_syntax::node::NodeId;
use serde::Serialize;
use sha2::{Digest, Sha256};
use value::{Object, argument, object, quoted, write_object};

const DIRECT_CALL: &str = "Call the imported Trousers css function directly.";
const DIRECT_CHAIN: &str =
    "Chain .modifier(), .variant(), .theme(), or .global() directly on css().";

#[derive(Debug, Serialize)]
pub struct Diagnostic {
    message: String,
    start: u32,
    end: u32,
}

impl Diagnostic {
    fn at(message: impl Into<String>, span: Span) -> Self {
        Self {
            message: message.into(),
            start: span.start,
            end: span.end,
        }
    }
}

#[derive(Serialize)]
pub struct Edit {
    pub start: u32,
    pub end: u32,
    pub replacement: String,
}

#[derive(Serialize)]
pub struct Rule {
    pub css: String,
    pub retain: bool,
    pub start: u32,
}

#[derive(Serialize)]
pub struct Style {
    pub start: u32,
    pub end: u32,
    pub value: String,
    pub rules: Vec<Rule>,
    pub marker: String,
}

#[derive(Default, Serialize)]
pub struct Compiled {
    pub imports: Vec<Edit>,
    pub styles: Vec<Style>,
}

struct Offsets(Option<Vec<u32>>);

impl Offsets {
    fn new(source: &str) -> Self {
        if source.is_ascii() {
            return Self(None);
        }
        let mut positions = vec![0; source.len() + 1];
        let mut offset = 0;
        for (index, ch) in source.char_indices() {
            positions[index] = offset;
            offset += ch.len_utf16() as u32;
        }
        positions[source.len()] = offset;
        Self(Some(positions))
    }

    fn js(&self, byte: u32) -> u32 {
        self.0.as_ref().map_or(byte, |map| map[byte as usize])
    }

    fn diagnostic(&self, mut error: Diagnostic) -> Diagnostic {
        error.start = self.js(error.start);
        error.end = self.js(error.end);
        error
    }
}

fn hash(content: &str) -> String {
    format!("{:x}", Sha256::digest(content.as_bytes()))[..20].to_owned()
}

fn label(name: &str) -> String {
    let mut result = String::new();
    let mut in_separator = false;
    for ch in name.chars() {
        if ch.is_ascii_alphanumeric() || matches!(ch, '_' | '-') {
            result.push(ch);
            in_separator = false;
        } else if !in_separator {
            result.push('-');
            in_separator = true;
        }
        if result.len() == 32 {
            break;
        }
    }
    result
}

fn imported_binding<'a>(
    specifier: &'a ImportDeclarationSpecifier<'a>,
    core: bool,
) -> Option<&'a BindingIdentifier<'a>> {
    match specifier {
        ImportDeclarationSpecifier::ImportDefaultSpecifier(node) if core => Some(&node.local),
        ImportDeclarationSpecifier::ImportSpecifier(node) if !node.import_kind.is_type() => {
            let name = node.imported.name();
            (name == "css" || core && name == "default").then_some(&node.local)
        }
        _ => None,
    }
}

fn import_edit(
    source: &str,
    import: &ImportDeclaration<'_>,
    remaining: &[&ImportDeclarationSpecifier<'_>],
    offsets: &Offsets,
) -> Edit {
    let mut named = Vec::new();
    let mut other = Vec::new();
    for specifier in remaining {
        let text = specifier.span().source_text(source);
        if matches!(specifier, ImportDeclarationSpecifier::ImportSpecifier(_)) {
            named.push(text);
        } else {
            other.push(text.to_owned());
        }
    }
    if !named.is_empty() {
        other.push(format!("{{ {} }}", named.join(", ")));
    }
    let replacement = if other.is_empty() {
        String::new()
    } else {
        let tail = &source[import.source.span.start as usize..import.span.end as usize];
        format!("import {} from {tail}", other.join(", "))
    };
    Edit {
        start: offsets.js(import.span.start),
        end: offsets.js(import.span.end),
        replacement,
    }
}

struct Block {
    kind: &'static str,
    name: String,
    declarations: Object,
    call: Span,
    argument: Span,
    choice: Option<String>,
}

fn block(kind: &'static str, call: &CallExpression<'_>) -> Result<Block, Diagnostic> {
    let (name, values) = match (kind, call.arguments.as_slice()) {
        ("base" | "modifier" | "variant", [name, values]) => {
            let expr = argument(name)?;
            let Expression::StringLiteral(name) = expr else {
                return Err(Diagnostic::at(
                    "Expected a static string name.",
                    expr.span(),
                ));
            };
            (name.value.to_string(), values)
        }
        ("base" | "theme" | "global", [values]) => (String::new(), values),
        ("theme" | "global", _) => {
            return Err(Diagnostic::at(
                format!("Expected one style object in .{kind}()."),
                call.span,
            ));
        }
        _ => {
            return Err(Diagnostic::at(
                "Expected a name and a style object.",
                call.span,
            ));
        }
    };
    Ok(Block {
        kind,
        name,
        declarations: object(values)?,
        call: call.span,
        argument: values.span(),
        choice: None,
    })
}

fn chain(
    nodes: &AstNodes<'_>,
    id: NodeId,
    ident: &IdentifierReference<'_>,
    module: &str,
    offsets: &Offsets,
) -> Result<Style, Diagnostic> {
    let mut end_id = nodes.parent_id(id);
    let AstKind::CallExpression(base) = nodes.kind(end_id) else {
        return Err(Diagnostic::at(DIRECT_CALL, ident.span));
    };
    if base.optional || base.callee.span() != ident.span {
        return Err(Diagnostic::at(DIRECT_CALL, ident.span));
    }

    let mut blocks = vec![block("base", base)?];
    let mut variant_names = HashSet::new();
    let mut modifier_names = HashSet::new();
    loop {
        let end = nodes.kind(end_id).span();
        let parent_id = nodes.parent_id(end_id);
        let member = match nodes.kind(parent_id) {
            AstKind::ParenthesizedExpression(_)
            | AstKind::TSAsExpression(_)
            | AstKind::TSSatisfiesExpression(_)
            | AstKind::TSTypeAssertion(_) => {
                end_id = parent_id;
                continue;
            }
            AstKind::StaticMemberExpression(member) if member.object.span() == end => member,
            AstKind::ComputedMemberExpression(member) if member.object.span() == end => {
                return Err(Diagnostic::at(DIRECT_CHAIN, member.span));
            }
            _ => break,
        };
        let method = match member.property.name.as_str() {
            "modifier" => "modifier",
            "variant" => "variant",
            "theme" => "theme",
            "global" => "global",
            _ => return Err(Diagnostic::at(DIRECT_CHAIN, member.span)),
        };
        let call_id = nodes.parent_id(parent_id);
        let AstKind::CallExpression(call) = nodes.kind(call_id) else {
            return Err(Diagnostic::at(DIRECT_CHAIN, member.span));
        };
        if call.optional || member.optional || call.callee.span() != member.span {
            return Err(Diagnostic::at(DIRECT_CHAIN, member.span));
        }
        let next = block(method, call)?;
        if method == "variant" {
            if modifier_names.contains(&next.name) || !variant_names.insert(next.name.clone()) {
                return Err(Diagnostic::at(
                    format!(
                        "Variant name \"{}\" is already used in this style.",
                        next.name
                    ),
                    call.span,
                ));
            }
            if next.declarations.is_empty() {
                return Err(Diagnostic::at(
                    "Expected at least one variant choice.",
                    next.argument,
                ));
            }
            for (choice, value) in next.declarations {
                let value::Value::Object(declarations) = value else {
                    return Err(Diagnostic::at(
                        format!("Expected a style object for variant choice \"{choice}\"."),
                        next.argument,
                    ));
                };
                blocks.push(Block {
                    kind: method,
                    name: next.name.clone(),
                    declarations,
                    call: next.call,
                    argument: next.argument,
                    choice: Some(choice),
                });
            }
        } else {
            if method == "modifier" {
                if variant_names.contains(&next.name) {
                    return Err(Diagnostic::at(
                        format!(
                            "Modifier name \"{}\" is already used by a variant.",
                            next.name
                        ),
                        call.span,
                    ));
                }
                modifier_names.insert(next.name.clone());
            }
            blocks.push(next);
        }
        end_id = call_id;
    }

    let mut encoded = String::from("[");
    for (index, block) in blocks.iter().enumerate() {
        if index != 0 {
            encoded.push(',');
        }
        write!(encoded, "[{},{},", quoted(block.kind), quoted(&block.name)).unwrap();
        if let Some(choice) = &block.choice {
            write!(encoded, "{},", quoted(choice)).unwrap();
        }
        write_object(&mut encoded, &block.declarations);
        encoded.push(']');
    }
    encoded.push(']');
    let label = label(&blocks[0].name);
    let label = if label.is_empty() {
        label
    } else {
        format!("{label}-")
    };
    let base_class = format!("tr-{label}{}", hash(&encoded));
    let mut classes = Vec::new();
    let mut modifiers = Vec::new();
    let mut variants = Vec::new();
    let mut rules = Vec::with_capacity(blocks.len());

    for (index, block) in blocks.into_iter().enumerate() {
        let class = if index == 0 {
            base_class.clone()
        } else {
            format!("{base_class}-{index}")
        };
        let mut retain = block.kind == "global";
        let selector = if retain {
            String::new()
        } else {
            format!(".{class}")
        };
        let declarations = if block.kind == "theme" {
            css::theme(&block.declarations)
        } else {
            block.declarations
        };
        let css = css::serialize(&selector, &declarations, &mut retain)
            .map_err(|error| Diagnostic::at(error, block.call))?;
        if let Some(choice) = block.choice {
            variants.push((format!("${}", block.name), choice, class));
        } else if block.kind == "modifier" {
            modifiers.push((format!("${}", block.name), class));
        } else if block.kind != "global" && !css.is_empty() {
            classes.push(class);
        }
        rules.push(Rule {
            css,
            retain,
            start: offsets.js(block.argument.start),
        });
    }

    let span = nodes.kind(end_id).span();
    let start = offsets.js(span.start);
    let mut value = serde_json::json!({ "classes": classes, "modifiers": modifiers });
    if !variants.is_empty() {
        value["variants"] = serde_json::json!(variants);
    }
    Ok(Style {
        start,
        end: offsets.js(span.end),
        value: value.to_string(),
        rules,
        marker: format!("trousers:usage/{module}-{start}"),
    })
}

/// Extract static rules and source edits. All offsets use the UTF-16 indexing of JavaScript strings.
pub fn compile(
    file: &str,
    source: &str,
    loader: Option<&str>,
) -> Result<Option<Compiled>, Diagnostic> {
    let Ok(source_type) = SourceType::from_path(file) else {
        return Ok(None);
    };
    let source_type = match loader {
        Some("js") => source_type.with_typescript(false).with_jsx(false),
        Some("jsx") => source_type.with_typescript(false).with_jsx(true),
        Some("ts") => source_type.with_typescript(true).with_jsx(false),
        Some("tsx") => source_type.with_typescript(true).with_jsx(true),
        _ => source_type,
    };
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, source, source_type).parse();
    // Let esbuild report syntax failures with its own loader-specific diagnostics.
    if !parsed.errors.is_empty() {
        return Ok(None);
    }

    let program = parsed.program;
    let relevant = program
        .body
        .iter()
        .filter_map(|stmt| {
            let Statement::ImportDeclaration(import) = stmt else {
                return None;
            };
            let package = import.source.value.as_str();
            if import.import_kind.is_type()
                || !matches!(package, "trousers" | "@trousers/core" | "@trousers/react")
            {
                return None;
            }
            let core = package == "@trousers/core";
            let specifiers = import.specifiers.as_ref()?;
            specifiers
                .iter()
                .any(|specifier| imported_binding(specifier, core).is_some())
                .then_some((import.as_ref(), core))
        })
        .collect::<Vec<_>>();
    if relevant.is_empty() {
        return Ok(None);
    }

    let mut reexports = HashSet::new();
    for stmt in &program.body {
        if let Statement::ExportNamedDeclaration(export) = stmt
            && export.source.is_none()
            && !export.export_kind.is_type()
        {
            for specifier in &export.specifiers {
                if !specifier.export_kind.is_type() {
                    reexports.insert(specifier.local.name());
                }
            }
        }
    }

    let offsets = Offsets::new(source);
    let semantic = SemanticBuilder::new().build(&program).semantic;
    let mut imported = HashSet::new();
    let mut compiled = Compiled::default();
    for (import, core) in relevant {
        let specifiers = import.specifiers.as_ref().unwrap();
        let mut remaining = Vec::new();
        for specifier in specifiers {
            if let Some(binding) = imported_binding(specifier, core) {
                if let Some(symbol) = binding.symbol_id.get() {
                    imported.insert(symbol);
                }
                if !reexports.contains(binding.name.as_str()) {
                    continue;
                }
            }
            remaining.push(specifier);
        }
        if remaining.len() != specifiers.len() {
            compiled
                .imports
                .push(import_edit(source, import, &remaining, &offsets));
        }
    }

    let module = hash(file);
    let nodes = semantic.nodes();
    let scoping = semantic.scoping();
    for node in nodes.iter() {
        let AstKind::IdentifierReference(ident) = node.kind() else {
            continue;
        };
        let Some(reference) = ident.reference_id.get() else {
            continue;
        };
        let Some(symbol) = scoping.get_reference(reference).symbol_id() else {
            continue;
        };
        if imported.contains(&symbol)
            && !matches!(nodes.parent_kind(node.id()), AstKind::ExportSpecifier(_))
        {
            compiled.styles.push(
                chain(nodes, node.id(), ident, &module, &offsets)
                    .map_err(|error| offsets.diagnostic(error))?,
            );
        }
    }
    Ok(Some(compiled))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_existing_class_hashes() {
        let source = r#"
            import { css } from 'trousers';
            export const button = css('button', { color: 'red' })
                .modifier('primary', { opacity: .6 })
                .theme({ spacing: [0, 4], colors: { foreground: 'white' } });
        "#;
        let compiled = compile("button.ts", source, None).unwrap().unwrap();
        let style = &compiled.styles[0];
        assert_eq!(
            style.value,
            concat!(
                r#"{"classes":["tr-button-41d78eb4f56169d13209","tr-button-41d78eb4f56169d13209-2"],"#,
                r#""modifiers":[["$primary","tr-button-41d78eb4f56169d13209-1"]]}"#
            )
        );
        assert!(
            style.rules[2]
                .css
                .contains("--spacing-1:4;--colors-foreground:white;")
        );
    }

    #[test]
    fn counts_utf16_offsets_for_edits_and_diagnostics() {
        let source =
            "const icon = '🧵';\r\nimport { css } from 'trousers';\r\ncss({ color: true });";
        let diagnostic = compile("icon.ts", source, None).err().unwrap();
        let start = source.find("true").unwrap();
        assert_eq!(
            diagnostic.start as usize,
            source[..start].encode_utf16().count()
        );
        assert_eq!(diagnostic.end, diagnostic.start + 4);
        assert!(diagnostic.message.contains("Boolean CSS values"));

        let valid = source.replace("true", "'red'");
        let compiled = compile("icon.ts", &valid, None).unwrap().unwrap();
        let import = valid.find("import").unwrap();
        let call = valid.find("css(").unwrap();
        assert_eq!(
            compiled.imports[0].start as usize,
            valid[..import].encode_utf16().count()
        );
        assert_eq!(
            compiled.styles[0].start as usize,
            valid[..call].encode_utf16().count()
        );
    }

    #[test]
    fn keeps_nesting_and_supports_explicit_jsx_loader() {
        let source = r#"
            import { css as rule } from 'trousers';
            const external = (rule) => rule('local');
            const style = rule({
                '& .child': {
                    '& + &, [title="a,b&c"]': { color: 'red' },
                },
            });
            export const element = <div css={style} />;
        "#;
        let compiled = compile("example.js", source, Some("jsx")).unwrap().unwrap();
        let style = &compiled.styles[0];
        assert!(style.rules[0].css.contains(")+:is(") || style.rules[0].css.contains(") + :is("));
        assert!(style.rules[0].css.contains(r#"[title="a,b&c"]"#));
        assert_eq!(compiled.styles.len(), 1);
    }
}
