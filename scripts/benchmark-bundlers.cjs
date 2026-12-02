const assert = require('node:assert/strict');
const {
    mkdtemp,
    mkdir,
    readFile,
    realpath,
    rm,
    writeFile,
} = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { performance } = require('node:perf_hooks');
const esbuild = require('esbuild');
const { default: trousersEsbuild } = require('@trousers/esbuild');
const { default: trousersRolldown } = require('@trousers/rolldown');

function styledSource(index, version = 0) {
    return `
import { css as style } from 'trousers';
const caption = 'Module ${index}';
export const live = style('card-${index}', {
    display: ['block', 'grid'], padding: ${index + version + 1}, gap: 8,
    ':hover': { color: 'blue' },
    '& > :is(h2, p)': { margin: 0 },
    '@media (min-width: 480px)': { gridTemplateColumns: '1fr 1fr' },
}).modifier('selected', {
    backgroundColor: 'navy', color: 'white', ':focus-visible': { outline: '2px solid cyan' },
}).theme({ color: { foreground: 'white', background: 'navy' } });
export const unused = style('unused-${index}', {
    margin: ${index + 1}, ':focus-visible': { outline: '2px solid lime' },
}).modifier('dimmed', { opacity: 0.4 });
export const title = <span>{caption}</span>;
`;
}

function entrySource(count, suffix = 'initial') {
    return [
        ...Array.from(
            { length: count },
            (_, i) =>
                `export { live as style${i}, title as title${i} } from './style-${i}.tsx';`,
        ),
        ...Array.from(
            { length: Math.ceil(count / 2) },
            (_, i) => `export { value as util${i} } from './util-${i}.ts';`,
        ),
        `export const revision = "${suffix}";`,
    ].join('\n');
}

function esbuildOptions(directory) {
    return {
        entryPoints: [join(directory, 'entry.ts')],
        outdir: join(directory, 'esbuild'),
        absWorkingDir: directory,
        bundle: true,
        jsx: 'automatic',
        format: 'esm',
        external: ['react/jsx-runtime'],
        plugins: [trousersEsbuild()],
    };
}

function rolldownOptions(directory) {
    return {
        input: join(directory, 'entry.ts'),
        cwd: directory,
        transform: { jsx: 'react-jsx' },
        external: ['react/jsx-runtime'],
        plugins: [trousersRolldown()],
    };
}

async function coldEsbuild(directory) {
    const start = performance.now();
    const result = await esbuild.build({
        ...esbuildOptions(directory),
        write: false,
    });
    return {
        ms: performance.now() - start,
        css: result.outputFiles.find((file) => file.path.endsWith('.css')).text,
    };
}

async function coldRolldown(directory, rolldown) {
    const start = performance.now();
    const bundle = await rolldown(rolldownOptions(directory));
    try {
        const { output } = await bundle.generate({ format: 'es' });
        return {
            ms: performance.now() - start,
            css: output.find((file) => file.fileName === 'trousers.css').source,
        };
    } finally {
        await bundle.close();
    }
}

async function watchEsbuild(directory, edit) {
    const context = await esbuild.context(esbuildOptions(directory));
    try {
        await context.rebuild();
        await edit();
        const start = performance.now();
        await context.rebuild();
        return {
            ms: performance.now() - start,
            css: await readFile(
                join(directory, 'esbuild', 'entry.css'),
                'utf8',
            ),
        };
    } finally {
        await context.dispose();
    }
}

async function watchRolldown(directory, watch, edit) {
    const output = join(directory, 'rolldown');
    const watcher = watch({
        ...rolldownOptions(directory),
        output: { dir: output, format: 'es' },
        watch: { watcher: { usePolling: true, pollInterval: 25 } },
    });
    try {
        const ms = await new Promise((resolve, reject) => {
            let started;
            let elapsed;
            let edited = false;
            const timeout = setTimeout(
                () => reject(new Error('Rolldown watch timed out')),
                60_000,
            );
            watcher.on('event', async (event) => {
                try {
                    if (event.code === 'BUNDLE_START')
                        started = performance.now();
                    if (event.code === 'BUNDLE_END') {
                        elapsed = performance.now() - started;
                        await event.result.close();
                    }
                    if (event.code === 'ERROR') {
                        await event.result.close();
                        throw event.error;
                    }
                    if (event.code !== 'END') return;
                    if (!edited) {
                        edited = true;
                        await edit();
                    } else {
                        clearTimeout(timeout);
                        resolve(elapsed);
                    }
                } catch (error) {
                    clearTimeout(timeout);
                    reject(error);
                }
            });
        });
        return {
            ms,
            css: await readFile(join(output, 'trousers.css'), 'utf8'),
        };
    } finally {
        await watcher.close();
    }
}

async function canonicalCss(css) {
    return (
        await esbuild.transform(css, { loader: 'css', minify: true })
    ).code.trim();
}

function median(values) {
    return [...values]
        .sort((a, b) => a - b)
        [Math.floor(values.length / 2)].toFixed(1);
}

async function measure(directory, count, { rolldown, watch }) {
    await mkdir(directory);
    const entry = join(directory, 'entry.ts');
    await writeFile(entry, entrySource(count));
    for (let index = 0; index < count; index += 100) {
        await Promise.all(
            Array.from(
                { length: Math.min(100, count - index) },
                (_, offset) => {
                    const module = index + offset;
                    return writeFile(
                        join(directory, `style-${module}.tsx`),
                        styledSource(module),
                    );
                },
            ),
        );
    }
    await Promise.all(
        Array.from({ length: Math.ceil(count / 2) }, (_, index) =>
            writeFile(
                join(directory, `util-${index}.ts`),
                `export const value = ${index};\n`,
            ),
        ),
    );
    const editStyle = (version) =>
        writeFile(join(directory, 'style-0.tsx'), styledSource(0, version));
    const esbuildAdapter = {
        name: 'esbuild',
        cold: () => coldEsbuild(directory),
        edit: () => watchEsbuild(directory, () => editStyle(10000)),
        coldTimes: [],
        editTimes: [],
    };
    const rolldownAdapter = {
        name: 'Rolldown',
        cold: () => coldRolldown(directory, rolldown),
        edit: () => watchRolldown(directory, watch, () => editStyle(10000)),
        coldTimes: [],
        editTimes: [],
    };

    let original;
    let changed;
    for (let run = 0; run < 3; run++) {
        const adapters =
            run % 2
                ? [rolldownAdapter, esbuildAdapter]
                : [esbuildAdapter, rolldownAdapter];
        for (const adapter of adapters) {
            await editStyle(0);
            const cold = await adapter.cold();
            const rebuilt = await adapter.edit();
            const css = await canonicalCss(cold.css);
            const editedCss = await canonicalCss(rebuilt.css);
            assert.ok(
                css.includes('padding:1px'),
                'The original style must be emitted',
            );
            assert.ok(
                editedCss.includes('padding:10001px'),
                'The edited style must be emitted',
            );
            assert.ok(
                !css.includes('tr-unused-'),
                'Unused declarations must be removed',
            );
            original ??= css;
            changed ??= editedCss;
            assert.ok(
                css === original,
                `Cold CSS differs in ${adapter.name} at ${count} modules`,
            );
            assert.ok(
                editedCss === changed,
                `Rebuilt CSS differs in ${adapter.name} at ${count} modules`,
            );
            adapter.coldTimes.push(cold.ms);
            adapter.editTimes.push(rebuilt.ms);
        }
    }
    return [esbuildAdapter, rolldownAdapter].map((adapter) => ({
        'Styled modules': count,
        Bundler: adapter.name,
        'Cold (ms)': median(adapter.coldTimes),
        'Style edit (ms)': median(adapter.editTimes),
        'Normalized CSS bytes': Buffer.byteLength(original),
    }));
}

async function main() {
    const counts =
        process.argv.length > 2
            ? process.argv.slice(2).map(Number)
            : [200, 1000, 2500];
    assert.ok(
        counts.every((count) => Number.isSafeInteger(count) && count > 0),
        'Provide positive module counts',
    );
    const rolldown = await import('rolldown');
    const directory = await realpath(
        await mkdtemp(join(tmpdir(), 'trousers-bundlers-')),
    );
    try {
        await esbuild.transform('export const warm = true');
        const warm = await rolldown.rolldown({
            input: 'warm',
            plugins: [
                {
                    name: 'warm',
                    resolveId: (id) => id,
                    load: () => 'export const warm = true',
                },
            ],
        });
        try {
            await warm.generate();
        } finally {
            await warm.close();
        }

        console.log(
            `Node ${process.version}, ${process.platform}-${process.arch}, esbuild ${esbuild.version}, Rolldown ${rolldown.VERSION}`,
        );
        for (const [index, count] of counts.entries()) {
            console.table(
                await measure(join(directory, String(index)), count, rolldown),
            );
        }
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
