import { createHash } from 'node:crypto';
import { encode } from '@jridgewell/sourcemap-codec';
import {
    analyzeStyles,
    CompileError,
    sourcePositions,
    type CompiledModule,
} from '@trousers/compiler';
import MagicString from 'magic-string';
import type { OutputChunk, Plugin } from 'rolldown';

/** Configure the stylesheet emitted by the Rolldown plugin. */
export interface TrousersOptions {
    /** Disable CSS for an SSR build that shares the client stylesheet. */
    emitCss?: boolean;
    /** Output path relative to the build directory. */
    cssFileName?: string;
}

interface StyleModule {
    file: string;
    source: string;
    styles: CompiledModule['styles'];
    exports: string[];
}

const prefix = 'trousers:rolldown/';
const virtualPrefix = `\0${prefix}`;
const script = /\.(?:[cm]?[jt]s|[jt]sx)$/;

function binding(index: number) {
    return `style${index}`;
}

/** Extract static CSS with Rolldown and emit a stylesheet for styles retained in the build. */
export default function trousers({
    emitCss = true,
    cssFileName = 'trousers.css',
}: TrousersOptions = {}): Plugin {
    const stylesheets = new Map<string, StyleModule>();
    const keysByFile = new Map<string, string>();

    return {
        name: 'trousers',
        resolveId: {
            filter: { id: /^trousers:rolldown\// },
            handler(source) {
                return `\0${source}`;
            },
        },
        load: {
            filter: { id: /^\0trousers:rolldown\// },
            handler(id) {
                const key = id.slice(0, -1);
                if (id.endsWith('g')) {
                    // Include the module in the chunk even when it only carries CSS.
                    return {
                        code: 'export {};',
                        moduleSideEffects: 'no-treeshake',
                    };
                }
                const module = stylesheets.get(key);
                if (!module) return;
                return {
                    code: module.exports.join('\n'),
                    moduleSideEffects: false,
                };
            },
        },
        transform: {
            filter: {
                moduleType: ['js', 'jsx', 'ts', 'tsx'],
                code: 'trousers',
            },
            handler(source, id, { moduleType, rawId }) {
                if (!script.test(rawId)) return;
                const previous = keysByFile.get(id);
                if (previous) {
                    stylesheets.delete(previous);
                    keysByFile.delete(id);
                }

                let compiled;
                try {
                    compiled = analyzeStyles(rawId, source, moduleType);
                } catch (error) {
                    if (!(error instanceof CompileError)) throw error;
                    return this.error(error.message, error.diagnostic.start);
                }
                if (!compiled) return;

                const output = new MagicString(source);
                for (const edit of compiled.imports) {
                    output.update(edit.start, edit.end, edit.replacement);
                }

                const exports: string[] = [];
                const imports: string[] = [];
                let globals = false;
                compiled.styles.forEach((style, index) => {
                    let value = `(${style.value})`;
                    if (
                        emitCss &&
                        style.rules.some((rule) => rule.css && !rule.retain)
                    ) {
                        const name = binding(index);
                        let local = `__trousers_${style.start}`;
                        while (source.includes(local)) local += '_';
                        imports.push(`${name} as ${local}`);
                        exports.push(`export const ${name} = ${style.value};`);
                        value = local;
                    }
                    if (
                        emitCss &&
                        style.rules.some((rule) => rule.css && rule.retain)
                    ) {
                        globals = true;
                    }
                    output.update(style.start, style.end, value);
                });

                if (imports.length || globals) {
                    // Include the source in the virtual ID so watch rebuilds load changed styles.
                    const hash = createHash('sha256')
                        .update(id)
                        .update('\0')
                        .update(source)
                        .digest('hex');
                    const key = `${virtualPrefix}${hash}/`;
                    const specifier = key.slice(1);
                    keysByFile.set(id, key);
                    stylesheets.set(key, {
                        file: rawId,
                        source,
                        styles: compiled.styles,
                        exports,
                    });
                    if (imports.length) {
                        output.append(
                            `\nimport { ${imports.join(
                                ', ',
                            )} } from ${JSON.stringify(specifier + 's')};`,
                        );
                    }
                    if (globals)
                        output.append(
                            `\nimport ${JSON.stringify(specifier + 'g')};`,
                        );
                }
                return {
                    code: output.toString(),
                    map: output.generateMap({
                        source: rawId,
                        includeContent: true,
                        hires: 'boundary',
                    }),
                };
            },
        },
        buildEnd(error) {
            if (error) return;
            const files = new Set(this.getModuleIds());
            for (const [file, key] of keysByFile) {
                if (files.has(file)) continue;
                stylesheets.delete(key);
                keysByFile.delete(file);
            }
        },
        generateBundle(options, bundle) {
            if (!emitCss) return;
            const chunks = Object.values(bundle).filter(
                (file) => file.type === 'chunk',
            );
            const visited = new Set<string>();
            const ordered = new Map<
                string,
                { globals: boolean; live: Set<string> }
            >();

            function visit(chunk: OutputChunk) {
                if (visited.has(chunk.fileName)) return;
                visited.add(chunk.fileName);
                for (const name of chunk.imports) {
                    const child = bundle[name];
                    if (child?.type === 'chunk') visit(child);
                }
                const modules = chunk.modules;
                for (const id of chunk.moduleIds) {
                    if (!id.startsWith(virtualPrefix)) continue;
                    const key = id.slice(0, -1);
                    let usage = ordered.get(key);
                    if (!usage) {
                        usage = { globals: false, live: new Set() };
                        ordered.set(key, usage);
                    }
                    if (id.endsWith('g')) {
                        usage.globals = true;
                    } else {
                        for (const name of modules[id].renderedExports) {
                            usage.live.add(name);
                        }
                    }
                }
            }
            for (const chunk of chunks) visit(chunk);

            const css: string[] = [];
            const sources: string[] = [];
            const sourcesContent: string[] = [];
            const lines: [number, number, number, number][][] = [];
            for (const [key, usage] of ordered) {
                const module = stylesheets.get(key);
                if (!module) continue;
                const position =
                    options.sourcemap && sourcePositions(module.source);
                const sourceIndex = sources.length;
                if (position) {
                    sources.push(module.file);
                    sourcesContent.push(module.source);
                }
                module.styles.forEach((style, index) => {
                    const live = usage.live.has(binding(index));
                    for (const rule of style.rules) {
                        if (
                            !rule.css ||
                            !(rule.retain ? usage.globals : live)
                        ) {
                            continue;
                        }
                        css.push(rule.css);
                        if (position) {
                            const { line, character } = position(rule.start);
                            for (const _newline of rule.css.matchAll(/\n/g)) {
                                lines.push([[0, sourceIndex, line, character]]);
                            }
                        }
                    }
                });
            }
            if (!css.length) return;

            if (options.sourcemap) {
                const map = JSON.stringify({
                    version: 3,
                    file: cssFileName.split('/').at(-1),
                    sources,
                    sourcesContent,
                    names: [],
                    mappings: encode(lines),
                });
                if (options.sourcemap === 'inline') {
                    css.push(
                        `/*# sourceMappingURL=data:application/json;base64,${Buffer.from(
                            map,
                        ).toString('base64')} */\n`,
                    );
                } else {
                    this.emitFile({
                        type: 'asset',
                        fileName: `${cssFileName}.map`,
                        source: map,
                    });
                    if (options.sourcemap !== 'hidden') {
                        css.push(
                            `/*# sourceMappingURL=${cssFileName
                                .split('/')
                                .at(-1)}.map */\n`,
                        );
                    }
                }
            }
            this.emitFile({
                type: 'asset',
                fileName: cssFileName,
                source: css.join(''),
            });
        },
    };
}
