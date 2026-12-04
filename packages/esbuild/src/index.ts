import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { dirname, extname, join, relative, sep } from 'node:path';
import { CompileError, sourcePositions } from '@trousers/compiler';
import {
    build as bundle,
    type BuildOptions,
    type Loader,
    type Location,
    type Plugin,
    type PluginBuild,
} from 'esbuild';

import compile, { stylesheetImport, usagePrefix } from './compile';

/** Configure CSS emission and profiling for the esbuild plugin. */
export interface TrousersOptions {
    /** Set to false when the HTML uses CSS from a separate client build. */
    emitCss?: boolean;
    /** Receive timings and parse counts for successful or failed builds. */
    onProfile?: (profile: TrousersProfile) => void;
}

/** Per-build timings in milliseconds and compiler cache counts. */
export interface TrousersProfile {
    analysisMs: number;
    totalMs: number;
    parsedFiles: number;
    cacheHits: number;
}

type CompiledFile = NonNullable<ReturnType<typeof compile>>;
type Transform = (
    file: string,
    source: string,
    loader: Loader,
) => ReturnType<CompiledFile['render']> | undefined;

function loadStyles(build: PluginBuild, transform: Transform) {
    const root = build.initialOptions.absWorkingDir ?? process.cwd();
    const stylesheet = Symbol('trousers stylesheet');
    const originsByPath = new Map<
        string,
        {
            file: string;
            source: string;
            origins: NonNullable<ReturnType<Transform>>['origins'];
        }
    >();

    build.onResolve(
        { filter: new RegExp(`^${stylesheetImport}$`), namespace: 'file' },
        (args) => {
            const data = args.pluginData?.[stylesheet];
            if (!data?.css) return;
            const path = relative(root, args.importer).split(sep).join('/');
            originsByPath.set(path, data);
            return {
                path,
                namespace: 'trousers-css',
                pluginData: { contents: data.css, resolveDir: args.resolveDir },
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
                const result = transform(args.path, source, loader);
                if (!result) return;
                return {
                    contents: result.contents,
                    loader,
                    resolveDir: dirname(args.path),
                    pluginData: {
                        [stylesheet]: {
                            css: result.css,
                            origins: result.origins,
                            file: args.path,
                            source,
                        },
                    },
                };
            } catch (error) {
                if (!(error instanceof CompileError)) throw error;
                const { start, end } = error.diagnostic;
                const { line, character } = sourcePositions(source)(start);
                const lineText = source.split(/\r\n|[\r\n\u2028\u2029]/)[line];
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
                                        character + end - start,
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
    function remap(location: Location | null): Location | null {
        if (
            !location ||
            (location.namespace !== 'trousers-css' &&
                !location.file.startsWith('trousers-css:'))
        )
            return location;

        const data = originsByPath.get(
            location.file.replace(/^trousers-css:/, ''),
        );
        if (!data || !data.origins.length) return location;

        // esbuild can report a parse diagnostic at EOF, past the last generated line.
        const origin =
            data.origins[Math.min(location.line - 1, data.origins.length - 1)];
        if (!origin) return location;
        const lineText = data.source.split(/\r\n|[\r\n\u2028\u2029]/)[
            origin.line
        ];
        return {
            ...location,
            file: data.file,
            namespace: 'file',
            line: origin.line + 1,
            column: Buffer.byteLength(lineText.slice(0, origin.character)),
            length: 1,
            lineText,
            suggestion: '',
        };
    }

    build.onEnd((result) => {
        for (const message of [...result.errors, ...result.warnings]) {
            message.location = remap(message.location);
            for (const note of message.notes)
                note.location = remap(note.location);
        }
        originsByPath.clear();
    });
}

/** Extract static CSS with esbuild. Enable `bundle` so esbuild can include the generated stylesheet. */
export default function trousers({
    emitCss = true,
    onProfile,
}: TrousersOptions = {}): Plugin {
    const plugin: Plugin = {
        name: 'trousers',
        setup(build) {
            if (!build.initialOptions.bundle) {
                throw new Error(
                    '@trousers/esbuild requires esbuild bundle: true.',
                );
            }

            const cache = new Map<
                string,
                { source: string; compiled?: CompiledFile }
            >();
            const analyzed = new Set<CompiledFile>();
            const visited = new Set<string>();
            let live: Set<string> | undefined;
            let started = 0;
            let profile: TrousersProfile;

            function compileFile(file: string, source: string, loader: Loader) {
                visited.add(file);
                const cached = cache.get(file);
                if (cached?.source === source) {
                    profile.cacheHits++;
                    return cached.compiled;
                }
                profile.parsedFiles++;
                const compiled = compile(file, source, loader);
                cache.set(file, { source, compiled });
                return compiled;
            }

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
                    loadStyles(inner, (file, source, loader) => {
                        const compiled = compileFile(file, source, loader);
                        if (!compiled) return;
                        analyzed.add(compiled);
                        return compiled.render({
                            emitCss: true,
                            analyze: true,
                        });
                    });
                },
            };

            build.onStart(async () => {
                started = performance.now();
                profile = {
                    analysisMs: 0,
                    totalMs: 0,
                    parsedFiles: 0,
                    cacheHits: 0,
                };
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
                } finally {
                    profile.analysisMs = performance.now() - started;
                }
            });

            loadStyles(build, (file, source, loader) => {
                const compiled = compileFile(file, source, loader);
                return compiled?.render({
                    emitCss,
                    sourceMap: !!build.initialOptions.sourcemap,
                    live: analyzed.has(compiled) ? live : undefined,
                });
            });

            build.onEnd(() => {
                for (const file of cache.keys()) {
                    if (!visited.has(file)) cache.delete(file);
                }
                visited.clear();
                analyzed.clear();
                live = undefined;
                profile.totalMs = performance.now() - started;
                onProfile?.(profile);
            });
        },
    };

    return plugin;
}

/** esbuild settings for independent entries and their stylesheets. */
export interface TrousersEntryOptions
    extends Omit<
        BuildOptions,
        'bundle' | 'entryPoints' | 'outdir' | 'outfile' | 'stdin'
    > {
    entryPoints: Readonly<Record<string, string>>;
    outdir: string;
    trousers?: TrousersOptions;
}

/** Bundle each entry independently for entry-specific CSS. */
export async function buildEntries({
    entryPoints,
    outdir,
    trousers: options,
    plugins = [],
    ...settings
}: TrousersEntryOptions) {
    const names = new Set<string>();
    const entries = Object.entries(entryPoints);
    for (const [name] of entries) {
        const directory = name.toLowerCase();
        if (!/^[a-zA-Z0-9_-]+$/.test(name) || names.has(directory)) {
            throw new Error(
                `Invalid or conflicting Trousers entry name: ${name}`,
            );
        }
        names.add(directory);
    }
    if (plugins.some((plugin) => plugin.name === 'trousers')) {
        throw new Error(
            'buildEntries adds the Trousers plugin. Pass its settings via the trousers option.',
        );
    }

    return Object.fromEntries(
        await Promise.all(
            entries.map(
                async ([name, entry]) =>
                    [
                        name,
                        await bundle({
                            ...settings,
                            bundle: true,
                            entryPoints: { [name]: entry },
                            outdir: join(outdir, name),
                            plugins: [trousers(options), ...plugins],
                        }),
                    ] as const,
            ),
        ),
    );
}
