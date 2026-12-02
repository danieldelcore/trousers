const { mkdtemp, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { context } = require('esbuild');
const { default: trousers } = require('@trousers/esbuild');

async function main() {
    const dir = await mkdtemp(join(tmpdir(), 'trousers-benchmark-'));
    const profiles = [];
    let build;

    try {
        const count = 200;
        const sources = Array.from(
            { length: count },
            (_, index) => `style-${index}`,
        );
        await Promise.all(
            sources.map((name, index) =>
                writeFile(
                    join(dir, `${name}.js`),
                    `
                import { css } from 'trousers';
                export const live = css({ padding: ${index + 1} });
                export const dead = css({ margin: ${index + 1} });
            `,
                ),
            ),
        );
        const source = sources
            .map(
                (name, index) =>
                    `export { live as style${index} } from './${name}.js';`,
            )
            .join('\n');
        const entry = join(dir, 'index.js');
        await writeFile(entry, source);
        build = await context({
            entryPoints: [entry],
            bundle: true,
            write: false,
            outdir: join(dir, 'dist'),
            format: 'esm',
            minify: true,
            plugins: [
                trousers({ onProfile: (profile) => profiles.push(profile) }),
            ],
        });
        const initial = await build.rebuild();
        await writeFile(entry, source.replace('as style199', 'as renamed'));
        await build.rebuild();

        const css = initial.outputFiles.find((file) =>
            file.path.endsWith('.css'),
        );
        console.table(
            profiles.map((profile, index) => ({
                build: index === 0 ? 'Cold' : 'Entry edit',
                'Total (ms)': Number(profile.totalMs.toFixed(1)),
                'Analysis (ms)': Number(profile.analysisMs.toFixed(1)),
                'Parsed modules': profile.parsedFiles,
                'Cache hits': profile.cacheHits,
            })),
        );
        console.log(
            `CSS: ${css.contents.length} bytes across ${count} live styles.`,
        );
    } finally {
        await build?.dispose();
        await rm(dir, { recursive: true, force: true });
    }
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
