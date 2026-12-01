import { createHash } from 'node:crypto';
import { encode } from '@jridgewell/sourcemap-codec';
import { themify } from '@trousers/core';
import MagicString from 'magic-string';
import ts from 'typescript';

import serialize, { StaticObject, StaticValue } from './serialize';

const sources = new Set(['trousers', '@trousers/core', '@trousers/react']);
const methods = new Set(['modifier', 'theme', 'global']);

export const usagePrefix = 'trousers:usage/';
export const stylesheetImport = 'trousers:stylesheet';

const booleanValueMessage =
    'Boolean CSS values are invalid. Use a modifier flag to toggle predefined styles.';
const functionValueMessage =
    'Function CSS values are invalid. Pass runtime values through the style prop.';

interface RuleBlock {
    css: string;
    start: number;
    retain: boolean;
}

interface CompiledStyle {
    start: number;
    end: number;
    value: string;
    rules: RuleBlock[];
    marker: string;
}

export interface RenderOptions {
    emitCss: boolean;
    sourceMap?: boolean;
    analyze?: boolean;
    live?: ReadonlySet<string>;
}

export class CompileError extends Error {
    constructor(
        message: string,
        readonly node: ts.Node,
    ) {
        super(message);
    }
}

function unwrap(expression: ts.Expression): ts.Expression {
    while (
        ts.isParenthesizedExpression(expression) ||
        ts.isAsExpression(expression) ||
        ts.isSatisfiesExpression(expression) ||
        ts.isTypeAssertionExpression(expression)
    ) {
        expression = expression.expression;
    }
    return expression;
}

function readValue(expression: ts.Expression): StaticValue {
    const node = unwrap(expression);
    if (ts.isStringLiteral(node)) return node.text;
    if (node.kind === ts.SyntaxKind.NullKeyword) return null;
    if (
        node.kind === ts.SyntaxKind.TrueKeyword ||
        node.kind === ts.SyntaxKind.FalseKeyword
    ) {
        throw new CompileError(booleanValueMessage, node);
    }
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
        throw new CompileError(functionValueMessage, node);
    }

    if (
        ts.isNumericLiteral(node) ||
        (ts.isPrefixUnaryExpression(node) &&
            ts.isNumericLiteral(node.operand) &&
            (node.operator === ts.SyntaxKind.MinusToken ||
                node.operator === ts.SyntaxKind.PlusToken))
    ) {
        const value = ts.isNumericLiteral(node)
            ? Number(node.text)
            : Number((node.operand as ts.NumericLiteral).text) *
              (node.operator === ts.SyntaxKind.MinusToken ? -1 : 1);
        if (Number.isFinite(value)) return value;
        throw new CompileError('Trousers styles require finite numbers.', node);
    }
    if (ts.isObjectLiteralExpression(node)) {
        const result: StaticObject = Object.create(null);
        for (const property of node.properties) {
            if (
                ts.isMethodDeclaration(property) ||
                ts.isGetAccessorDeclaration(property) ||
                ts.isSetAccessorDeclaration(property)
            ) {
                throw new CompileError(functionValueMessage, property);
            }
            if (
                !ts.isPropertyAssignment(property) ||
                (!ts.isIdentifier(property.name) &&
                    !ts.isStringLiteral(property.name) &&
                    !ts.isNumericLiteral(property.name))
            ) {
                throw new CompileError(
                    'Use explicit, static keys and values in Trousers style objects.',
                    property,
                );
            }
            result[property.name.text] = readValue(property.initializer);
        }
        return result;
    }
    if (ts.isArrayLiteralExpression(node)) return node.elements.map(readValue);

    throw new CompileError(
        'Trousers styles require static object literals. Use the style prop for dynamic CSS values.',
        node,
    );
}

function readObject(expression: ts.Expression): StaticObject {
    const value = readValue(expression);
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        throw new CompileError(
            'Expected a Trousers style object literal.',
            expression,
        );
    }
    return value;
}

function readId(expression: ts.Expression): string {
    const node = unwrap(expression);
    if (!ts.isStringLiteral(node))
        throw new CompileError('Expected a static string name.', node);
    return node.text;
}

function argumentsFor(call: ts.CallExpression, optionalName: boolean) {
    const args = call.arguments;
    if (args.length === 2) {
        return { name: readId(args[0]), styles: readObject(args[1]) };
    }
    if (optionalName && args.length === 1)
        return { name: '', styles: readObject(args[0]) };

    throw new CompileError('Expected a name and a style object.', call);
}

interface Block {
    type: string;
    name: string;
    styles: StaticObject;
    call: ts.CallExpression;
}

function compileChain(call: ts.CallExpression) {
    const blocks: Block[] = [
        { type: 'base', ...argumentsFor(call, true), call },
    ];
    let end: ts.Expression = call;

    while (end.parent) {
        const parent: ts.Node = end.parent;
        if (
            ts.isParenthesizedExpression(parent) ||
            ts.isAsExpression(parent) ||
            ts.isSatisfiesExpression(parent) ||
            ts.isTypeAssertionExpression(parent)
        ) {
            end = parent;
            continue;
        }
        if (
            !ts.isPropertyAccessExpression(parent) &&
            !ts.isElementAccessExpression(parent)
        )
            break;
        const next = parent.parent;
        if (
            !ts.isPropertyAccessExpression(parent) ||
            !methods.has(parent.name.text) ||
            !ts.isCallExpression(next) ||
            next.expression !== parent ||
            parent.questionDotToken ||
            next.questionDotToken
        ) {
            throw new CompileError(
                'Chain .modifier(), .theme(), or .global() directly on css().',
                parent,
            );
        }
        const type = parent.name.text;
        if (type === 'modifier') {
            blocks.push({ type, ...argumentsFor(next, false), call: next });
        } else {
            if (next.arguments.length !== 1)
                throw new CompileError(
                    `Expected one style object in .${type}().`,
                    next,
                );
            blocks.push({
                type,
                name: '',
                styles: readObject(next.arguments[0]),
                call: next,
            });
        }
        end = next;
    }

    const label = blocks[0].name.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 32);
    const hash = createHash('sha256')
        .update(
            JSON.stringify(
                blocks.map(({ type, name, styles }) => [type, name, styles]),
            ),
        )
        .digest('hex')
        .slice(0, 20);
    const base = `tr-${label ? label + '-' : ''}${hash}`;
    const classes: string[] = [];
    const modifiers: [string, string][] = [];
    const rules = blocks.map(
        ({ type, name, styles, call: blockCall }, index) => {
            const className = index === 0 ? base : `${base}-${index}`;
            const selector = type === 'global' ? '' : `.${className}`;
            let retain = type === 'global';
            try {
                const css = serialize(
                    selector,
                    type === 'theme' ? themify(styles) : styles,
                    () => {
                        retain = true;
                    },
                );
                if (type === 'modifier')
                    modifiers.push([`$${name}`, className]);
                else if (type !== 'global' && css) classes.push(className);
                return {
                    css,
                    retain,
                    start: blockCall.arguments[
                        blockCall.arguments.length - 1
                    ].getStart(),
                };
            } catch (error) {
                throw new CompileError((error as Error).message, blockCall);
            }
        },
    );

    return { end, rules, value: JSON.stringify({ classes, modifiers }) };
}

export default function compile(file: string, source: string) {
    const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    const bindings = new Set<ts.Identifier>();
    const edits = new MagicString(source);
    const printer = ts.createPrinter();
    const reexports = new Set<string>();
    for (const statement of ast.statements) {
        if (
            ts.isExportDeclaration(statement) &&
            !statement.moduleSpecifier &&
            statement.exportClause &&
            ts.isNamedExports(statement.exportClause)
        ) {
            for (const element of statement.exportClause.elements) {
                if (!statement.isTypeOnly && !element.isTypeOnly) {
                    reexports.add((element.propertyName ?? element.name).text);
                }
            }
        }
    }

    for (const statement of ast.statements) {
        if (
            !ts.isImportDeclaration(statement) ||
            !ts.isStringLiteral(statement.moduleSpecifier) ||
            !sources.has(statement.moduleSpecifier.text)
        )
            continue;
        const clause = statement.importClause;
        if (!clause || clause.isTypeOnly) continue;
        const isCore = statement.moduleSpecifier.text === '@trousers/core';
        const named = clause.namedBindings;
        const remaining =
            named && ts.isNamedImports(named)
                ? named.elements.filter((element) => {
                      const name = (element.propertyName ?? element.name).text;
                      if (
                          element.isTypeOnly ||
                          (name !== 'css' && !(isCore && name === 'default'))
                      )
                          return true;
                      bindings.add(element.name);
                      return reexports.has(element.name.text);
                  })
                : undefined;
        const defaultName =
            isCore && clause.name && !reexports.has(clause.name.text)
                ? undefined
                : clause.name;
        if (isCore && clause.name) bindings.add(clause.name);

        if (
            defaultName === clause.name &&
            (!remaining ||
                remaining.length === (named as ts.NamedImports).elements.length)
        )
            continue;

        const namedBindings = remaining
            ? remaining.length
                ? ts.factory.updateNamedImports(
                      named as ts.NamedImports,
                      remaining,
                  )
                : undefined
            : named;
        const replacement =
            defaultName || namedBindings
                ? printer.printNode(
                      ts.EmitHint.Unspecified,
                      ts.factory.updateImportDeclaration(
                          statement,
                          statement.modifiers,
                          ts.factory.updateImportClause(
                              clause,
                              false,
                              defaultName,
                              namedBindings,
                          ),
                          statement.moduleSpecifier,
                          statement.attributes,
                      ),
                      ast,
                  )
                : '';
        edits.overwrite(statement.getStart(ast), statement.end, replacement);
    }
    if (!bindings.size) return;

    // Resolve local bindings without loading dependencies or executing application code.
    const options = { allowJs: true, noResolve: true, noLib: true };
    const host = ts.createCompilerHost(options);
    host.getSourceFile = (name) => (name === file ? ast : undefined);
    const checker = ts.createProgram([file], options, host).getTypeChecker();
    const imported = new Set(
        Array.from(bindings, (identifier) =>
            checker.getSymbolAtLocation(identifier),
        ),
    );
    const styles: CompiledStyle[] = [];
    const moduleId = createHash('sha256')
        .update(file)
        .digest('hex')
        .slice(0, 20);

    const visit = (node: ts.Node) => {
        if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
            return;
        if (ts.isIdentifier(node)) {
            const symbol = ts.isShorthandPropertyAssignment(node.parent)
                ? checker.getShorthandAssignmentValueSymbol(node.parent)
                : checker.getSymbolAtLocation(node);
            if (symbol && imported.has(symbol)) {
                const parent = node.parent;
                if (
                    !ts.isCallExpression(parent) ||
                    parent.expression !== node ||
                    parent.questionDotToken
                ) {
                    throw new CompileError(
                        'Call the imported Trousers css function directly.',
                        node,
                    );
                }
                const result = compileChain(parent);
                const start = result.end.getStart(ast);
                styles.push({
                    start,
                    end: result.end.end,
                    value: result.value,
                    rules: result.rules,
                    marker: `${usagePrefix}${moduleId}-${start}`,
                });
            }
        }
        ts.forEachChild(node, visit);
    };
    ts.forEachChild(ast, visit);

    return {
        render({ emitCss, sourceMap, analyze, live }: RenderOptions) {
            const output = edits.clone();
            const css: string[] = [];
            const origins: { line: number; character: number }[] = [];
            for (const style of styles) {
                let value = `(${style.value})`;
                if (
                    analyze &&
                    style.rules.some((rule) => rule.css && !rule.retain)
                ) {
                    let binding = `__trousers_style_${style.start}`;
                    while (source.includes(binding)) binding += '_';
                    output.append(
                        `\nimport ${binding} from ${JSON.stringify(style.marker)};\n`,
                    );
                    value = binding;
                }
                output.overwrite(style.start, style.end, value);
                if (emitCss) {
                    const keepScoped =
                        !analyze && (!live || live.has(style.marker));
                    for (const rule of style.rules) {
                        if (!rule.css || (!rule.retain && !keepScoped))
                            continue;
                        css.push(rule.css);
                        const origin = ast.getLineAndCharacterOfPosition(
                            rule.start,
                        );
                        for (
                            let index = rule.css.indexOf('\n');
                            index !== -1;
                            index = rule.css.indexOf('\n', index + 1)
                        ) {
                            origins.push(origin);
                        }
                    }
                }
            }

            // Append after the application imports to preserve stylesheet dependency order.
            let stylesheet = css.join('');
            if (stylesheet && sourceMap) {
                const map = {
                    version: 3,
                    sources: [file],
                    sourcesContent: [source],
                    names: [],
                    mappings: encode(
                        origins.map(({ line, character }) => [
                            [0, 0, line, character],
                        ]),
                    ),
                };
                stylesheet += `/*# sourceMappingURL=data:application/json;base64,${Buffer.from(JSON.stringify(map)).toString('base64')} */\n`;
            }
            if (stylesheet)
                output.append(
                    `\nimport ${JSON.stringify(stylesheetImport)};\n`,
                );
            if (sourceMap) {
                const map = output.generateMap({
                    source: file,
                    includeContent: true,
                    hires: 'boundary',
                });
                output.append(`\n//# sourceMappingURL=${map.toUrl()}`);
            }
            return { contents: output.toString(), css: stylesheet, origins };
        },
    };
}
