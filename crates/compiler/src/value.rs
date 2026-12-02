use oxc_ast::ast::{Argument, Expression, ObjectPropertyKind, PropertyKey, PropertyKind};
use oxc_span::{GetSpan, Span};
use oxc_syntax::operator::UnaryOperator;
use std::fmt::Write;

use crate::Diagnostic;

pub const FUNCTION_VALUE: &str =
    "Function CSS values are invalid. Pass runtime values through the style prop.";
const BOOLEAN_VALUE: &str =
    "Boolean CSS values are invalid. Use a modifier flag to toggle predefined styles.";
const STATIC_VALUE: &str =
    "Trousers styles require static object literals. Use the style prop for dynamic CSS values.";

pub type Object = Vec<(String, Value)>;

pub enum Value {
    String(String),
    Number(f64),
    Null,
    Array(Vec<Value>),
    Object(Object),
}

pub fn unwrap<'a>(mut expression: &'a Expression<'a>) -> &'a Expression<'a> {
    loop {
        expression = match expression {
            Expression::ParenthesizedExpression(node) => &node.expression,
            Expression::TSAsExpression(node) => &node.expression,
            Expression::TSSatisfiesExpression(node) => &node.expression,
            Expression::TSTypeAssertion(node) => &node.expression,
            _ => return expression,
        };
    }
}

pub fn argument<'a>(arg: &'a Argument<'a>) -> Result<&'a Expression<'a>, Diagnostic> {
    arg.as_expression()
        .map(unwrap)
        .ok_or_else(|| Diagnostic::at(STATIC_VALUE, arg.span()))
}

pub fn object(arg: &Argument<'_>) -> Result<Object, Diagnostic> {
    let expr = argument(arg)?;
    if let Value::Object(object) = read(expr)? {
        return Ok(object);
    }
    Err(Diagnostic::at(
        "Expected a Trousers style object literal.",
        expr.span(),
    ))
}

pub fn number(value: f64) -> String {
    if value == 0.0 {
        return "0".into();
    }
    ryu_js::Buffer::new().format_finite(value).into()
}

fn finite(value: f64, span: Span) -> Result<Value, Diagnostic> {
    if value.is_finite() {
        return Ok(Value::Number(value));
    }
    Err(Diagnostic::at(
        "Trousers styles require finite numbers.",
        span,
    ))
}

pub fn insert(entries: &mut Object, key: String, value: Value) {
    if let Some((_, previous)) = entries.iter_mut().find(|(name, _)| name == &key) {
        *previous = value;
    } else {
        entries.push((key, value));
    }
}

fn read(expr: &Expression<'_>) -> Result<Value, Diagnostic> {
    let expr = unwrap(expr);
    let span = expr.span();
    match expr {
        Expression::StringLiteral(node) => Ok(Value::String(node.value.to_string())),
        Expression::NullLiteral(_) => Ok(Value::Null),
        Expression::BooleanLiteral(_) => Err(Diagnostic::at(BOOLEAN_VALUE, span)),
        Expression::FunctionExpression(_) | Expression::ArrowFunctionExpression(_) => {
            Err(Diagnostic::at(FUNCTION_VALUE, span))
        }
        Expression::NumericLiteral(node) => finite(node.value, span),
        Expression::UnaryExpression(node) => match (&node.argument, node.operator) {
            (Expression::NumericLiteral(value), UnaryOperator::UnaryPlus) => {
                finite(value.value, span)
            }
            (Expression::NumericLiteral(value), UnaryOperator::UnaryNegation) => {
                finite(-value.value, span)
            }
            _ => Err(Diagnostic::at(STATIC_VALUE, span)),
        },
        Expression::ArrayExpression(node) => node
            .elements
            .iter()
            .map(|entry| {
                entry
                    .as_expression()
                    .map_or_else(|| Err(Diagnostic::at(STATIC_VALUE, entry.span())), read)
            })
            .collect::<Result<_, _>>()
            .map(Value::Array),
        Expression::ObjectExpression(node) => {
            let invalid = |span| {
                Diagnostic::at(
                    "Use explicit, static keys and values in Trousers style objects.",
                    span,
                )
            };
            let mut entries = Object::new();
            for property in &node.properties {
                let ObjectPropertyKind::ObjectProperty(property) = property else {
                    return Err(invalid(property.span()));
                };
                if property.method || property.kind != PropertyKind::Init {
                    return Err(Diagnostic::at(FUNCTION_VALUE, property.span));
                }
                if property.computed || property.shorthand {
                    return Err(invalid(property.span));
                }
                let key = match &property.key {
                    PropertyKey::StaticIdentifier(value) => value.name.to_string(),
                    PropertyKey::StringLiteral(value) => value.value.to_string(),
                    PropertyKey::NumericLiteral(value) => number(value.value),
                    _ => return Err(invalid(property.span)),
                };
                insert(&mut entries, key, read(&property.value)?);
            }

            // Object.entries and JSON.stringify visit canonical array indices first.
            entries.sort_by_key(|(key, _)| {
                key.parse::<u32>()
                    .ok()
                    .filter(|index| *index != u32::MAX && index.to_string() == *key)
                    .unwrap_or(u32::MAX)
            });
            Ok(Value::Object(entries))
        }
        _ => Err(Diagnostic::at(STATIC_VALUE, span)),
    }
}

pub fn quoted(text: &str) -> String {
    serde_json::to_string(text).expect("serializing a string cannot fail")
}

pub fn write_object(out: &mut String, entries: &Object) {
    out.push('{');
    for (index, (key, value)) in entries.iter().enumerate() {
        if index != 0 {
            out.push(',');
        }
        write!(out, "{}:", quoted(key)).unwrap();
        write_value(out, value);
    }
    out.push('}');
}

fn write_value(out: &mut String, value: &Value) {
    match value {
        Value::String(value) => out.push_str(&quoted(value)),
        Value::Number(value) => out.push_str(&number(*value)),
        Value::Null => out.push_str("null"),
        Value::Object(entries) => write_object(out, entries),
        Value::Array(items) => {
            out.push('[');
            for (index, value) in items.iter().enumerate() {
                if index != 0 {
                    out.push(',');
                }
                write_value(out, value);
            }
            out.push(']');
        }
    }
}
