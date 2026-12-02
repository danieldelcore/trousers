import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
    rolldown,
    watch,
    type OutputAsset,
    type OutputOptions,
} from 'rolldown';
import { describe, expect, it } from 'vitest';
import trousers from './index';

async function fixture(run: (directory: string) => Promise<void>) {
    const directory = await mkdtemp(join(tmpdir(), 'trousers-rolldown-test-'));
    try {
        await run(directory);
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
}

function asset(output: { type: string; fileName: string }[], fileName: string) {
    const file = output.find(
        (file): file is OutputAsset =>
            file.type === 'asset' && file.fileName === fileName,
    );
    return typeof file?.source === 'string' ? file.source : undefined;
}

describe('Rolldown plugin', () => {
    it('extracts live declarations and preserves globals in dependency and declaration order', () =>
        fixture(async (directory) => {
            const entry = join(directory, 'entry.ts');
            await writeFile(
                entry,
                `
                import { live } from './styles';
                import './globals';
                import { css } from 'trousers';
                export const entry = css({ borderWidth: 2 });
                export { live };
            `,
            );
            await writeFile(
                join(directory, 'styles.ts'),
                `
                import { css as rule } from 'trousers';
                import './globals';
                export const dead = rule({ color: 'magenta' })
                    .global({ ':root': { '--second': 'yes' } });
                export const live = rule('button', { color: 'blue' })
                    .modifier('active', { fontWeight: 600 });
            `,
            );
            await writeFile(
                join(directory, 'globals.ts'),
                `
                import { css } from 'trousers';
                css({}).global({ ':root': { '--first': 'yes' } });
            `,
            );
            const build = await rolldown({
                input: entry,
                plugins: [trousers()],
            });
            try {
                const { output } = await build.generate({
                    minify: true,
                    sourcemap: true,
                });
                const css = asset(output, 'trousers.css')!;
                expect(css).toContain('color:blue');
                expect(css).toContain('font-weight:600');
                expect(css).toContain('border-width:2px');
                expect(css).not.toContain('magenta');
                expect(css.indexOf('--first')).toBeGreaterThanOrEqual(0);
                expect(css.indexOf('--first')).toBeLessThan(
                    css.indexOf('--second'),
                );
                expect(css.indexOf('--second')).toBeLessThan(
                    css.indexOf('color:blue'),
                );
                expect(css.indexOf('color:blue')).toBeLessThan(
                    css.indexOf('border-width'),
                );
                const map = JSON.parse(asset(output, 'trousers.css.map')!);
                expect(map.sources).toEqual([
                    expect.stringContaining('globals.ts'),
                    expect.stringContaining('styles.ts'),
                    expect.stringContaining('entry.ts'),
                ]);
            } finally {
                await build.close();
            }
        }));

    it('keeps lazy chunk styles and suppresses CSS for an SSR build with stable classes', () =>
        fixture(async (directory) => {
            const entry = join(directory, 'entry.tsx');
            await writeFile(
                entry,
                `
                import { css } from 'trousers';
                import { createElement } from 'react';
                const style = css('card', { padding: 4 });
                export const view = () => createElement('div', { className: style.classes.join(' ') }, 'Hello');
                export const lazy = () => import('./lazy');
            `,
            );
            await writeFile(
                join(directory, 'lazy.ts'),
                `
                import { css } from 'trousers';
                export default css({ color: 'coral' });
            `,
            );
            const config = {
                input: entry,
                external: ['react'],
                platform: 'node' as const,
            };
            const generate = async (
                emitCss: boolean,
                format: OutputOptions['format'],
            ) => {
                const build = await rolldown({
                    ...config,
                    plugins: [trousers({ emitCss })],
                });
                try {
                    return (await build.generate({ format, dir: directory }))
                        .output;
                } finally {
                    await build.close();
                }
            };
            const client = await generate(true, 'es');
            const server = await generate(false, 'cjs');
            const css = asset(client, 'trousers.css')!;
            expect(css).toContain('color:coral');
            expect(asset(server, 'trousers.css')).toBeUndefined();
            const chunk = server.find(
                (file) => file.type === 'chunk' && file.isEntry,
            );
            if (!chunk || chunk.type !== 'chunk')
                throw new Error('Expected a server chunk');
            const require = createRequire(import.meta.url);
            const exports: { view?: () => unknown } = {};
            new Function('require', 'exports', chunk.code)(require, exports);
            const html = require('react-dom/server').renderToString(
                exports.view!(),
            );
            const className = /class="([^"]+)"/.exec(html)?.[1];
            expect(className).toMatch(/^tr-card-/);
            expect(css).toContain(`.${className}{padding:4px;}`);
        }));

    it('reports non-static values at the CSS object', () =>
        fixture(async (directory) => {
            const entry = join(directory, 'entry.ts');
            await writeFile(
                entry,
                "import { css } from 'trousers';\nexport const style = css({ color: true });",
            );
            const build = await rolldown({
                input: entry,
                plugins: [trousers()],
            });
            try {
                await expect(build.generate()).rejects.toThrow(
                    /Boolean CSS values are invalid/,
                );
            } finally {
                await build.close();
            }
        }));

    it('refreshes edited styles while preserving unchanged styles in watch mode', () =>
        fixture(async (directory) => {
            const input = join(directory, 'entry.ts');
            const file = join(directory, 'edit.ts');
            const output = join(directory, 'dist');
            const style = (name: string, color: string) =>
                `import { css } from 'trousers'; export const ${name} = css({ color: '${color}' });`;
            await writeFile(
                input,
                "export { edit } from './edit'; export { keep } from './keep';",
            );
            await writeFile(file, style('edit', 'purple'));
            await writeFile(
                join(directory, 'keep.ts'),
                style('keep', 'orange'),
            );
            const watcher = watch({
                input,
                output: { dir: output },
                plugins: [trousers()],
                watch: { watcher: { usePolling: true, pollInterval: 25 } },
            });
            async function nextBuild(edit?: () => Promise<void>) {
                await new Promise<void>((resolve, reject) => {
                    const timer = setTimeout(
                        () => reject(new Error('Watch build timed out')),
                        3000,
                    );
                    watcher.clear('event');
                    watcher.on('event', async (event) => {
                        if (
                            event.code === 'BUNDLE_END' ||
                            event.code === 'ERROR'
                        ) {
                            await event.result.close();
                        }
                        if (event.code === 'ERROR' || event.code === 'END') {
                            clearTimeout(timer);
                            if (event.code === 'ERROR') reject(event.error);
                            else resolve();
                        }
                    });
                    edit?.().catch((error) => {
                        clearTimeout(timer);
                        reject(error);
                    });
                });
                return readFile(join(output, 'trousers.css'), 'utf8');
            }
            try {
                const initial = await nextBuild();
                expect(initial).toContain('color:purple');
                expect(initial).toContain('color:orange');
                const updated = await nextBuild(() =>
                    writeFile(file, style('edit', 'green')),
                );
                expect(updated).toContain('color:green');
                expect(updated).toContain('color:orange');
                expect(updated).not.toContain('color:purple');
            } finally {
                await watcher.close();
            }
        }));
});
