import { readFile } from 'node:fs/promises';
import { dirname, extname, relative } from 'node:path';
import {
    build as bundle,
    type Loader,
    type Plugin,
    type PluginBuild,
} from 'esbuild';

import compile, {
    CompileError,
    stylesheetImport,
    usagePrefix,
} from './compile';

export interface TrousersOptions {
    /** Set to false when the HTML uses CSS from a separate client build. */
    emitCss?: boolean;
}

type CompiledFile = NonNullable<ReturnType<typeof compile>>;
type Transform = (
    file: string,
    source: string,
) => ReturnType<CompiledFile['render']> | undefined;

function loadStyles(build: PluginBuild, transform: Transform) {
    const root = build.initialOptions.absWorkingDir ?? process.cwd();
    const stylesheet = Symbol('trousers stylesheet');

    build.onResolve(
        { filter: new RegExp(`^${stylesheetImport}$`), namespace: 'file' },
        (args) => {
            const contents = args.pluginData?.[stylesheet];
            if (!contents) return;
            return {
                path: relative(root, args.importer),
                namespace: 'trousers-css',
                pluginData: { contents, resolveDir: args.resolveDir },
            };
        },
    );

    build.onLoad({ filter: /.*/, namespace: 'trousers-css' }, (args) => ({
        ...args.pluginData,
        loader: 'css',
    }));

    build.onLoad(
        { filter: /\.(?:[cm]?[jt]s|[jt]sx)$/, namespace: 'file' },
        async (args) => {
            const extension = extname(args.path);
            const loader =
                build.initialOptions.loader?.[extension] ??
                (extension.slice(1).replace(/^[cm]/, '') as Loader);
            if (!['js', 'jsx', 'ts', 'tsx'].includes(loader)) return;

            const source = await readFile(args.path, 'utf8');
            if (!source.includes('trousers')) return;
            try {
                const result = transform(args.path, source);
                if (!result) return;
                return {
                    contents: result.contents,
                    loader,
                    resolveDir: dirname(args.path),
                    pluginData: { [stylesheet]: result.css },
                };
            } catch (error) {
                if (!(error instanceof CompileError)) throw error;
                const file = error.node.getSourceFile();
                const start = error.node.getStart(file);
                const { line, character } =
                    file.getLineAndCharacterOfPosition(start);
                const lineText = source.split(/\r?\n/)[line];
                return {
                    errors: [
                        {
                            text: error.message,
                            location: {
                                file: args.path,
                                line: line + 1,
                                column: Buffer.byteLength(
                                    lineText.slice(0, character),
                                ),
                                length: Buffer.byteLength(
                                    lineText.slice(
                                        character,
                                        character + error.node.getWidth(file),
                                    ),
                                ),
                                lineText,
                            },
                        },
                    ],
                    watchFiles: [args.path],
                };
            }
        },
    );
}

export default function trousers({
    emitCss = true,
}: TrousersOptions = {}): Plugin {
    const plugin: Plugin = {
        name: 'trousers',
        setup(build) {
            if (!build.initialOptions.bundle) {
                throw new Error(
                    '@trousers/esbuild requires esbuild bundle: true.',
                );
            }

            const analyzed = new Map<
                string,
                { source: string; compiled: CompiledFile }
            >();
            let live: Set<string> | undefined;

            const analysis: Plugin = {
                name: plugin.name,
                setup(inner) {
                    inner.onResolve(
                        { filter: new RegExp(`^${usagePrefix}`) },
                        (args) => ({
                            path: args.path,
                            external: true,
                            sideEffects: false,
                        }),
                    );
                    loadStyles(inner, (file, source) => {
                        const compiled = compile(file, source);
                        if (!compiled) return;
                        analyzed.set(file, { source, compiled });
                        return compiled.render({
                            emitCss: true,
                            analyze: true,
                        });
                    });
                },
            };

            build.onStart(async () => {
                live = undefined;
                if (!emitCss || build.initialOptions.treeShaking === false)
                    return;

                const { plugins = [], ...options } = build.initialOptions;
                try {
                    const result = await bundle({
                        ...structuredClone(options),
                        plugins: [
                            ...plugins.map((candidate) =>
                                candidate === plugin ? analysis : candidate,
                            ),
                            {
                                name: 'trousers-analysis-output',
                                setup({ initialOptions }) {
                                    initialOptions.write = false;
                                    initialOptions.metafile = true;
                                    initialOptions.sourcemap = false;
                                    initialOptions.logLevel = 'silent';
                                },
                            },
                        ],
                        metafile: true,
                    });
                    const used = new Set<string>();
                    for (const output of Object.values(
                        result.metafile.outputs,
                    )) {
                        for (const imported of output.imports) {
                            if (
                                imported.external &&
                                imported.path.startsWith(usagePrefix)
                            ) {
                                used.add(imported.path);
                            }
                        }
                    }
                    live = used;
                } catch {
                    // The final build reports diagnostics and registers its own watch files.
                    // Keep CSS conservatively if analysis cannot complete.
                }
            });

            loadStyles(build, (file, source) => {
                const cached = analyzed.get(file);
                const sameSource = cached?.source === source;
                const compiled = sameSource
                    ? cached.compiled
                    : compile(file, source);
                return compiled?.render({
                    emitCss,
                    sourceMap: !!build.initialOptions.sourcemap,
                    live: sameSource ? live : undefined,
                });
            });

            build.onEnd(() => {
                analyzed.clear();
                live = undefined;
            });
        },
    };

    return plugin;
}
