use std::{borrow::Cow, fmt::Write};

use crate::value::{Object, Value, insert, number};

fn hyphenate(property: &str) -> Cow<'_, str> {
    if property.starts_with("--") {
        return property.into();
    }
    if !property.starts_with("ms-") && !property.bytes().any(|b| b.is_ascii_uppercase()) {
        return property.into();
    }
    let mut css = String::new();
    if property.starts_with("ms-")
        || property
            .as_bytes()
            .get(2)
            .is_some_and(u8::is_ascii_uppercase)
            && property.starts_with("ms")
    {
        css.push('-');
    }
    for c in property.chars() {
        if c.is_ascii_uppercase() {
            css.push('-');
        }
        css.push(c.to_ascii_lowercase());
    }
    css.into()
}

fn unitless(property: &str) -> bool {
    matches!(
        property,
        "animation-iteration-count"
            | "aspect-ratio"
            | "border-image-outset"
            | "border-image-slice"
            | "border-image-width"
            | "box-flex"
            | "box-flex-group"
            | "box-ordinal-group"
            | "column-count"
            | "columns"
            | "flex"
            | "flex-grow"
            | "flex-positive"
            | "flex-shrink"
            | "flex-negative"
            | "flex-order"
            | "grid-row"
            | "grid-row-end"
            | "grid-row-span"
            | "grid-row-start"
            | "grid-column"
            | "grid-column-end"
            | "grid-column-span"
            | "grid-column-start"
            | "-ms-grid-row"
            | "-ms-grid-row-span"
            | "-ms-grid-column"
            | "-ms-grid-column-span"
            | "font-weight"
            | "line-height"
            | "opacity"
            | "order"
            | "orphans"
            | "scale"
            | "tab-size"
            | "widows"
            | "z-index"
            | "zoom"
            | "-webkit-line-clamp"
            | "fill-opacity"
            | "flood-opacity"
            | "stop-opacity"
            | "stroke-dasharray"
            | "stroke-dashoffset"
            | "stroke-miterlimit"
            | "stroke-opacity"
            | "stroke-width"
    )
}

pub fn theme(styles: &Object) -> Object {
    fn values(value: &Value, name: &str, declarations: &mut Object) {
        match value {
            Value::Object(entries) => append(entries, name, declarations),
            Value::Array(entries) => {
                for (index, value) in entries.iter().enumerate() {
                    values(value, &format!("{name}-{index}"), declarations);
                }
            }
            Value::String(value) => insert(
                declarations,
                format!("--{name}"),
                Value::String(value.clone()),
            ),
            Value::Number(value) => {
                insert(declarations, format!("--{name}"), Value::Number(*value))
            }
            Value::Null => {}
        }
    }

    fn append(object: &Object, prefix: &str, declarations: &mut Object) {
        for (key, value) in object {
            let key = hyphenate(key);
            let name = if prefix.is_empty() {
                key.into_owned()
            } else {
                format!("{prefix}-{key}")
            };
            values(value, &name, declarations);
        }
    }

    let mut declarations = Object::new();
    append(styles, "", &mut declarations);
    declarations
}

#[derive(Default)]
struct Selector {
    commas: Vec<usize>,
    nesting: Vec<usize>,
    complex: bool,
}

fn scan(selector: &str) -> Result<Selector, String> {
    let mut result = Selector::default();
    let mut brackets = 0usize;
    let mut parentheses = 0usize;
    let mut quote = None;
    let mut chars = selector.char_indices().peekable();
    while let Some((offset, c)) = chars.next() {
        if c == '\\' {
            if chars.peek().is_some_and(|(_, ch)| ch.is_ascii_hexdigit()) {
                for _ in 0..6 {
                    if !chars.peek().is_some_and(|(_, ch)| ch.is_ascii_hexdigit()) {
                        break;
                    }
                    chars.next();
                }
                if chars.peek().is_some_and(|(_, ch)| ch.is_ascii_whitespace()) {
                    chars.next();
                }
            } else {
                chars.next();
            }
            continue;
        }
        if let Some(delimiter) = quote {
            if c == delimiter {
                quote = None;
            }
            continue;
        }
        if c == '\'' || c == '"' {
            quote = Some(c);
            continue;
        }
        if c == '/' && chars.peek().is_some_and(|(_, ch)| *ch == '*') {
            chars.next();
            let mut closed = false;
            while let Some((_, ch)) = chars.next() {
                if ch == '*' && chars.peek().is_some_and(|(_, next)| *next == '/') {
                    chars.next();
                    closed = true;
                    break;
                }
            }
            if !closed {
                return Err(format!("Unclosed comment in selector \"{selector}\"."));
            }
            continue;
        }
        match c {
            '[' => brackets += 1,
            ']' if brackets > 0 => brackets -= 1,
            _ if brackets > 0 => {}
            '(' => parentheses += 1,
            ')' if parentheses > 0 => parentheses -= 1,
            ',' if parentheses == 0 => result.commas.push(offset),
            '&' => result.nesting.push(offset),
            '>' | '+' | '~' if parentheses == 0 => result.complex = true,
            c if c.is_ascii_whitespace() && parentheses == 0 => result.complex = true,
            _ => {}
        }
    }
    if parentheses > 0 || brackets > 0 || quote.is_some() {
        return Err(format!("Unclosed token in selector \"{selector}\"."));
    }
    Ok(result)
}

fn scope_selector(selector: &str, parent: &str) -> Result<String, String> {
    let parent_ast = scan(parent)?;
    let parent = if parent_ast.complex || !parent_ast.commas.is_empty() {
        Cow::Owned(format!(":is({parent})"))
    } else {
        Cow::Borrowed(parent)
    };
    let ast = scan(selector)?;
    let mut result = String::new();
    let mut start = 0;
    let mut nesting = ast.nesting.into_iter().peekable();
    for end in ast
        .commas
        .into_iter()
        .chain(std::iter::once(selector.len()))
    {
        if start > 0 {
            result.push(',');
        }
        if nesting.peek().is_some_and(|&index| index < end) {
            let mut previous = start;
            while let Some(index) = nesting.next_if(|&index| index < end) {
                result.push_str(&selector[previous..index]);
                result.push_str(&parent);
                previous = index + 1;
            }
            result.push_str(&selector[previous..end]);
        } else {
            let child = selector[start..end].trim();
            result.push_str(&parent);
            if !child.starts_with([':', '>', '+', '~']) {
                result.push(' ');
            }
            result.push_str(child);
        }
        start = end + 1;
    }
    Ok(result)
}

pub fn serialize(selector: &str, styles: &Object, retain: &mut bool) -> Result<String, String> {
    let mut out = String::new();
    serialize_into(&mut out, selector, styles, retain, false)?;
    Ok(out)
}

fn flush(
    out: &mut String,
    declarations: &mut String,
    selector: &str,
    declarations_only: bool,
) -> Result<(), String> {
    if declarations.is_empty() {
        return Ok(());
    }
    if selector.is_empty() {
        if !declarations_only {
            return Err("Global declarations need a selector such as \":root\".".into());
        }
        out.push_str(declarations);
    } else {
        writeln!(out, "{selector}{{{declarations}}}").unwrap();
    }
    declarations.clear();
    Ok(())
}

fn serialize_into(
    out: &mut String,
    selector: &str,
    styles: &Object,
    retain: &mut bool,
    declarations_only: bool,
) -> Result<(), String> {
    let mut declarations = String::new();
    for (key, value) in styles {
        if let Value::Object(nested) = value {
            flush(out, &mut declarations, selector, declarations_only)?;
            if key.starts_with('@') {
                let name = key
                    .split(|c: char| c.is_ascii_whitespace() || c == '(')
                    .next()
                    .unwrap_or(key);
                if !matches!(
                    name,
                    "@media" | "@supports" | "@container" | "@starting-style"
                ) {
                    *retain = true;
                }
                let descriptor = declarations_only
                    || matches!(
                        name,
                        "@font-face"
                            | "@font-palette-values"
                            | "@counter-style"
                            | "@property"
                            | "@page"
                    );
                let keyframes =
                    name == "@keyframes" || name.starts_with("@-") && name.ends_with("-keyframes");
                let scoped = if descriptor || keyframes {
                    ""
                } else {
                    selector
                };
                write!(out, "{key}{{").unwrap();
                serialize_into(out, scoped, nested, retain, descriptor)?;
                out.push_str("}\n");
            } else {
                if declarations_only {
                    return Err(format!("Expected declarations inside \"{key}\"."));
                }
                let scoped = if selector.is_empty() {
                    Cow::Borrowed(key)
                } else {
                    Cow::Owned(scope_selector(key, selector)?)
                };
                serialize_into(out, &scoped, nested, retain, false)?;
            }
            continue;
        }

        let property = hyphenate(key);
        let values = match value {
            Value::Array(values) => values.as_slice(),
            _ => std::slice::from_ref(value),
        };
        for value in values {
            match value {
                Value::Null => {}
                Value::String(value) => write!(declarations, "{property}:{value};").unwrap(),
                Value::Number(value) => {
                    let unit =
                        if *value != 0.0 && !property.starts_with("--") && !unitless(&property) {
                            "px"
                        } else {
                            ""
                        };
                    write!(declarations, "{property}:{}{unit};", number(*value)).unwrap();
                }
                _ => {
                    return Err(format!(
                        "Expected a string or number in the fallback list for \"{key}\"."
                    ));
                }
            }
        }
    }
    flush(out, &mut declarations, selector, declarations_only)
}
