import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build, context, type BuildOptions, type OutputFile } from 'esbuild';
import { decode } from '@jridgewell/sourcemap-codec';
import { JSDOM } from 'jsdom';
import { act } from 'react';
import type { Root } from 'react-dom/client';

import trousers, { buildEntries, type TrousersProfile } from './index';

const require = createRequire(import.meta.url);
let dir: string;

beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'trousers-test-'));
});

afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
});

function options(overrides: BuildOptions = {}): BuildOptions {
    return {
        bundle: true,
        entryPoints: [join(dir, 'app.tsx')],
        outdir: join(dir, 'dist'),
        write: false,
        format: 'cjs',
        platform: 'node',
        jsx: 'automatic',
        jsxImportSource: '@trousers/react',
        tsconfig: resolve('tsconfig.json'),
        external: [
            'react',
            'react-dom',
            'react-dom/server',
            'react-dom/client',
        ],
        logLevel: 'silent',
        plugins: [trousers()],
        ...overrides,
    };
}

function run(file: OutputFile) {
    const module: { exports: Record<string, unknown> } = { exports: {} };
    new Function('module', 'exports', 'require', file.text)(
        module,
        module.exports,
        require,
    );
    return module.exports;
}

function output(files: OutputFile[], suffix: string) {
    return files.find((file) => file.path.endsWith(suffix))!;
}

describe('Trousers esbuild plugin', () => {
    it('extracts variant choices and selects the same classes through classnames and JSX', async () => {
        await writeFile(
            join(dir, 'app.tsx'),
            `
            import { renderToStaticMarkup } from 'react-dom/server';
            import { css, classnames, styled } from 'trousers';
            const box = css({ display: 'block' }).variant('inset', {
                s: { padding: 4 }, m: { padding: 8 }, l: { padding: 16 },
            }).modifier('raised', { opacity: .5 });
            const StyledBox = styled.div(box);
            export function render(inset, raised) {
                return [
                    <div className={classnames(box, { inset, raised })} />,
                    <div css={box} $inset={inset} $raised={raised} />,
                    <StyledBox $inset={inset} $raised={raised} />,
                ].map((element) => renderToStaticMarkup(element));
            }
        `,
        );
        const { outputFiles } = await build(options());
        const css = output(outputFiles!, '/app.css').text;
        const { render } = run(output(outputFiles!, '/app.js')) as {
            render: (inset?: string, raised?: boolean | string) => string[];
        };
        const [base] = render();
        expect(render('unknown')).toEqual([base, base, base]);
        expect(render(undefined, 'yes')).toEqual([base, base, base]);
        for (const [choice, padding] of [
            ['s', 4],
            ['m', 8],
            ['l', 16],
        ] as const) {
            const [html, jsx, styled] = render(choice, true);
            expect(jsx).toBe(html);
            expect(styled).toBe(html);
            const classes = /class="([^"]+)"/.exec(html)?.[1].split(' ');
            expect(classes).toHaveLength(3);
            expect(css).toMatch(
                new RegExp(
                    '\\.' +
                        classes![2] +
                        '\\s*\\{\\s*padding: ' +
                        padding +
                        'px',
                ),
            );
        }
    });

    it.each([
        ['.variant("inset", {})', 'Expected at least one variant choice'],
        [
            '.variant("inset", { s: "4px" })',
            'Expected a style object for variant choice',
        ],
        [
            '.variant("inset", { s: { padding: true } })',
            'Boolean CSS values are invalid',
        ],
        [
            '.variant("inset", { s: {} }).modifier("inset", {})',
            'already used by a variant',
        ],
        [
            '.modifier("inset", {}).variant("inset", { s: {} })',
            'already used in this style',
        ],
        [
            '.variant("inset", { s: {} }).variant("inset", { m: {} })',
            'already used in this style',
        ],
    ])('rejects invalid variant chains %s', async (chain, message) => {
        await writeFile(
            join(dir, 'app.tsx'),
            `import { css } from 'trousers'; css({})${chain};`,
        );
        await expect(build(options())).rejects.toThrow(message);
    });

    it('bundles complete rules, nested selectors, at-rules, globals, and theme declarations', async () => {
        await writeFile(
            join(dir, 'parts.ts'),
            `
            import base from '@trousers/core';
            export const styles = (base('button', {
                display: ['-webkit-box', 'flex'],
                padding: 8,
                opacity: .6,
                '--BrandTone': 'blue',
                '&:is(:hover, :focus), :active': { color: 'red' },
                'input[title="a,b"]::placeholder': { color: 'gray' },
                '@media (min-width: 420px)': { padding: '12px' },
                '@supports (display: grid)': { display: 'grid' },
                '@keyframes pulse': { from: { opacity: 0 }, to: { opacity: 1 } },
            }))
                .modifier('primary', { color: 'navy' })
                .modifier('disabled', { color: 'black' })
                .theme({ colors: { primary: 'blue' }, spacing: [0, 4] })
                .global({ 'html, body': { margin: 0 } });
        `,
        );
        await writeFile(
            join(dir, 'app.tsx'),
            `
            import { renderToStaticMarkup } from 'react-dom/server';
            import { styles } from './parts';
            export const html = renderToStaticMarkup(
                <button css={styles} $primary $disabled className="external" style={{ width: 42 }}>
                    Click <span>here</span>
                </button>
            );
        `,
        );
        const { outputFiles, metafile, warnings } = await build(
            options({ metafile: true }),
        );
        const { html } = run(output(outputFiles!, '/app.js'));
        const css = output(outputFiles!, '/app.css').text;

        expect(warnings).toEqual([]);
        const classes = String(html)
            .match(/class="([^"]+)"/)![1]
            .split(' ');
        expect(classes).toHaveLength(5);
        expect(html).toContain('style="width:42px"');
        expect(html).toContain('Click <span>here</span>');
        expect(html).not.toMatch(/\$primary|\$disabled|<style>/);
        expect(css).toContain(`.${classes[0]} {`);
        expect(css).toContain(
            'display: -webkit-box;\n  display: flex;\n  padding: 8px;',
        );
        expect(css).toContain('opacity: 0.6;');
        expect(css).toContain('--BrandTone:blue;');
        expect(css).toContain(`.${classes[0]}:is(:hover, :focus),`);
        expect(css).toContain(`.${classes[0]}:active`);
        expect(css).toMatch(/input\[title=["']a,b["']\]::placeholder/);
        expect(css).toContain('@media (min-width: 420px)');
        expect(css).toContain('@supports (display: grid)');
        expect(css).toContain('@keyframes pulse');
        expect(css).toMatch(/html,\s*body\s*{/);
        expect(css).toContain('--colors-primary:blue;');
        expect(css).toContain('--spacing-1:4;');
        expect(css.indexOf('color: navy')).toBeLessThan(
            css.indexOf('color: black'),
        );
        expect(
            Object.values(metafile!.outputs).some((file) => file.cssBundle),
        ).toBe(true);
    });

    it.each([false, true])(
        'preserves the final global rule across repeated declarations (minify: %s)',
        async (minify) => {
            await writeFile(
                join(dir, 'app.tsx'),
                `
                import { css } from 'trousers';
                css({}).global({ p: { color: 'red' } });
                css({}).global({ p: { color: 'blue' } });
                css({}).global({ p: { color: 'red' } });
                `,
            );
            const { outputFiles } = await build(options({ minify }));
            const css = output(outputFiles!, '/app.css').text;
            const dom = new JSDOM(`<style>${css}</style><p>Text</p>`);
            try {
                const paragraph = dom.window.document.querySelector('p')!;
                expect(dom.window.getComputedStyle(paragraph).color).toBe(
                    'rgb(255, 0, 0)',
                );
            } finally {
                dom.window.close();
            }
        },
    );

    it('keeps declarations in cascade order around an equivalent nested selector', async () => {
        await writeFile(
            join(dir, 'app.tsx'),
            `
            import { css } from 'trousers';
            export const styles = css({
                color: 'red',
                '&': { color: 'blue' },
                colorScheme: 'light',
            });
            `,
        );
        const { outputFiles } = await build(options({ minify: true }));
        const { styles } = run(output(outputFiles!, '/app.js'));
        const css = output(outputFiles!, '/app.css').text;
        const [className] = (styles as { classes: string[] }).classes;
        const dom = new JSDOM(
            `<style>${css}</style><div class="${className}"></div>`,
        );
        try {
            const element = dom.window.document.querySelector('div')!;
            expect(dom.window.getComputedStyle(element).color).toBe(
                'rgb(0, 0, 255)',
            );
        } finally {
            dom.window.close();
        }
    });

    it('removes unused declarations through a re-export', async () => {
        await writeFile(
            join(dir, 'app.tsx'),
            `
            export { used } from './styles';
            `,
        );
        await writeFile(
            join(dir, 'styles.ts'),
            `
            import { css } from 'trousers';
            export const used = css({ color: 'purple' })
                .modifier('urgent', { color: 'orange' });
            export const unused = css({ color: 'tomato', backgroundImage: 'url(./missing.png)' });
            `,
        );
        await writeFile(
            join(dir, 'unreachable.ts'),
            `
            import { css } from 'trousers';
            export const unreachable = css({ color: 'khaki' });
            `,
        );
        const { outputFiles } = await build(options({ minify: true }));
        const css = output(outputFiles!, '/app.css').text;
        const javascript = output(outputFiles!, '/app.js').text;

        expect(css).toContain('color:purple');
        expect(css).toContain('color:orange');
        expect(css).not.toContain('tomato');
        expect(css).not.toContain('missing.png');
        expect(css).not.toContain('khaki');
        expect(javascript).not.toMatch(/tomato|purple|khaki|trousers:usage/);
    });

    it.each(['esm', 'cjs', 'iife'] as const)(
        'keeps global rules and reachable styles in %s output',
        async (format) => {
            await writeFile(
                join(dir, 'app.tsx'),
                `
                import './reset';
                import { live } from './styles';
                console.log(live);
            `,
            );
            await writeFile(
                join(dir, 'reset.ts'),
                `
                import { css } from 'trousers';
                css({ color: 'tomato' }).global({ body: { color: 'green' } });
            `,
            );
            await writeFile(
                join(dir, 'styles.ts'),
                `
                import { css } from 'trousers';
                export const live = css({ color: 'purple', animationName: 'pulse' });
                const keyframes = css({
                    '@media (prefers-reduced-motion: no-preference)': {
                        '@keyframes pulse': { from: { opacity: 0 }, to: { opacity: 1 } },
                    },
                });
                const unused = css({ color: 'khaki' });
            `,
            );

            const { outputFiles, metafile } = await build(
                options({ format, metafile: true }),
            );
            const css = output(outputFiles!, '/app.css').text;
            expect(css).toContain('color: green');
            expect(css).toContain('color: purple');
            expect(css.indexOf('color: green')).toBeLessThan(
                css.indexOf('color: purple'),
            );
            expect(css).toContain('@keyframes pulse');
            expect(css).not.toMatch(/tomato|khaki/);
            expect(JSON.stringify(metafile)).not.toContain('trousers:usage');
        },
    );

    it('extracts and tree-shakes styles in plain JavaScript modules', async () => {
        await writeFile(
            join(dir, 'app.js'),
            `
            import { css } from 'trousers';
            const used = css({ color: 'purple' });
            const unused = css({ color: 'tomato' });
            export { used };
        `,
        );

        const { outputFiles } = await build(
            options({ entryPoints: [join(dir, 'app.js')] }),
        );
        const css = output(outputFiles!, '/app.css').text;
        expect(css).toContain('color: purple');
        expect(css).not.toContain('tomato');
        expect(run(output(outputFiles!, '/app.js')).used).toMatchObject({
            classes: [expect.stringMatching(/^tr-/)],
        });
    });

    it('honors the esbuild treeShaking option', async () => {
        await writeFile(
            join(dir, 'app.tsx'),
            `
            import { css } from 'trousers';
            const unused = css({ color: 'tomato' });
        `,
        );
        const shaken = await build(options());
        expect(
            shaken.outputFiles!.some((file) => file.path.endsWith('.css')),
        ).toBe(false);

        const unshaken = await build(options({ treeShaking: false }));
        expect(output(unshaken.outputFiles!, '/app.css').text).toContain(
            'color: tomato',
        );
    });

    it('retains styles when analysis is unavailable', async () => {
        await writeFile(
            join(dir, 'app.tsx'),
            `
            import { css } from 'trousers';
            const unused = css({ color: 'tomato' });
        `,
        );
        const { outputFiles } = await build(
            options({
                plugins: [
                    {
                        name: 'requires-direct-build',
                        setup(build) {
                            if (build.initialOptions.metafile) {
                                throw new Error(
                                    'Metafiles are disabled for this plugin.',
                                );
                            }
                        },
                    },
                    trousers(),
                ],
            }),
        );
        expect(output(outputFiles!, '/app.css').text).toContain(
            'color: tomato',
        );
    });

    it('rejects builds without bundling enabled', async () => {
        await writeFile(join(dir, 'app.tsx'), 'export const value = 1;');
        await expect(build(options({ bundle: false }))).rejects.toMatchObject({
            errors: [
                expect.objectContaining({
                    pluginName: 'trousers',
                    text: expect.stringContaining(
                        'requires esbuild bundle: true',
                    ),
                }),
            ],
        });
    });

    it('applies extracted styles through classnames with the standard React JSX runtime', async () => {
        await writeFile(
            join(dir, 'app.tsx'),
            `
            import { renderToStaticMarkup } from 'react-dom/server';
            import { classnames as resolveFromCore } from '@trousers/core';
            import { css, classnames } from 'trousers';

            const button = css({ color: 'navy' })
                .modifier('primary', { color: 'white' })
                .theme({ accent: 'blue' });
            const unused = css({ color: 'tomato' });

            export function render(primary: boolean) {
                const classes = classnames(button, { primary });
                const coreClasses = resolveFromCore(button, { primary });
                return {
                    coreClasses,
                    html: renderToStaticMarkup(
                        <button className={classes + ' consumer-class'} style={{ width: 42 }}>
                            Save
                        </button>
                    ),
                };
            }
            `,
        );

        const { outputFiles } = await build(
            options({ jsxImportSource: 'react' }),
        );
        const javascript = output(outputFiles!, '/app.js');
        const css = output(outputFiles!, '/app.css').text;
        const render = run(javascript).render as (primary: boolean) => {
            coreClasses: string;
            html: string;
        };
        const active = render(true);
        const inactive = render(false);
        const classes = active.coreClasses.split(' ');

        expect(classes).toHaveLength(3);
        expect(inactive.coreClasses).toBe(classes.slice(0, 2).join(' '));
        expect(active.html).toBe(
            `<button class="${active.coreClasses} consumer-class" style="width:42px">Save</button>`,
        );
        expect(css).toContain(`.${classes[2]} {\n  color: white;`);
        expect(css).toContain('--accent:blue;');
        expect(css).not.toContain('tomato');
        expect(javascript.text).toContain('react/jsx-runtime');
        expect(javascript.text).not.toContain('packages/react/src/jsx-runtime');
    });

    it('handles automatic JSX dev mode and forwards styled refs and attributes', async () => {
        await writeFile(
            join(dir, 'app.tsx'),
            `
            import { createRef } from 'react';
            import { createRoot } from 'react-dom/client';
            import { css as rule, styled } from 'trousers';

            const styles = rule({ color: 'red' }).modifier('on', { color: 'blue' });
            const Button = styled.button(styles);
            const Label = styled('label')(rule({ fontWeight: 600 }));

            export function mount(root) {
                const ref = createRef();
                const instance = createRoot(root);
                instance.render(<><Label htmlFor="target">Label</Label><Button id="target" $on ref={ref}>
                    Click
                </Button></>);
                return { instance, ref };
            }
        `,
        );
        const { outputFiles } = await build(options({ jsxDev: true }));
        const { mount } = run(output(outputFiles!, '/app.js'));
        const dom = new JSDOM('<div id="root"></div>');
        vi.stubGlobal('window', dom.window);
        vi.stubGlobal('document', dom.window.document);
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        const root = document.getElementById('root')!;
        let mounted:
            | { instance: Root; ref: { current: HTMLButtonElement | null } }
            | undefined;
        try {
            await act(() => {
                mounted = (
                    mount as (
                        element: HTMLElement,
                    ) => NonNullable<typeof mounted>
                )(root);
            });
            const button = mounted!.ref.current!;
            expect(button).toBe(root.querySelector('button#target'));
            expect(button.classList).toHaveLength(2);
            expect(button.hasAttribute('$on')).toBe(false);
            expect(root.querySelector('label')?.htmlFor).toBe('target');
        } finally {
            if (mounted) await act(() => mounted!.instance.unmount());
            vi.unstubAllGlobals();
            dom.window.close();
        }
    });

    it('keeps browser and SSR class names in sync when only the browser emits CSS', async () => {
        await writeFile(
            join(dir, 'app.tsx'),
            `
            import { css } from '@trousers/react';
            import { renderToStaticMarkup } from 'react-dom/server';
            const styles = css('9?!', { color: 'var(--tone)' });
            export const html = renderToStaticMarkup(<p css={styles}>Text</p>);
        `,
        );
        const client = await build(options());
        const server = await build(
            options({ plugins: [trousers({ emitCss: false })] }),
        );
        const clientHtml = run(output(client.outputFiles!, '/app.js')).html;
        const serverHtml = run(output(server.outputFiles!, '/app.js')).html;

        expect(clientHtml).toBe(serverHtml);
        expect(clientHtml).toMatch(/class="tr-9--[a-f0-9]+"/);
        expect(server.outputFiles).toHaveLength(1);
    });

    it('hydrates server markup and updates modifiers and inline styles on interaction', async () => {
        await writeFile(
            join(dir, 'app.tsx'),
            `
            import { useState } from 'react';
            import { hydrateRoot } from 'react-dom/client';
            import { renderToString } from 'react-dom/server';
            import { css } from 'trousers';

            const styles = css({ backgroundColor: 'white' })
                .modifier('active', { backgroundColor: 'navy' });

            function App() {
                const [active, setActive] = useState(false);
                return <button css={styles} $active={active}
                    onClick={() => setActive(!active)}
                    style={{ width: active ? 160 : 80 }}>Toggle</button>;
            }

            export const html = () => renderToString(<App />);
            export const mount = (root: Element) => hydrateRoot(root, <App />);
            `,
        );
        const server = await build(
            options({ plugins: [trousers({ emitCss: false })] }),
        );
        const client = await build(options());
        const render = run(output(server.outputFiles!, '/app.js'))
            .html as () => string;
        const mount = run(output(client.outputFiles!, '/app.js')).mount as (
            root: Element,
        ) => Root;
        const css = output(client.outputFiles!, '/app.css').text;
        const dom = new JSDOM(
            `<style>${css}</style><div id="root">${render()}</div>`,
        );
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.stubGlobal('window', dom.window);
        vi.stubGlobal('document', dom.window.document);
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        let hydrated: Root | undefined;
        try {
            const root = document.getElementById('root')!;
            const button = root.querySelector('button')!;
            expect(button.style.width).toBe('80px');
            expect(window.getComputedStyle(button).backgroundColor).toBe(
                'rgb(255, 255, 255)',
            );

            await act(() => {
                hydrated = mount(root);
            });
            expect(root.querySelector('button')).toBe(button);
            expect(error).not.toHaveBeenCalled();

            await act(() => button.click());
            expect(button.style.width).toBe('160px');
            expect(window.getComputedStyle(button).backgroundColor).toBe(
                'rgb(0, 0, 128)',
            );
            expect(button.hasAttribute('$active')).toBe(false);
        } finally {
            if (hydrated) await act(() => hydrated!.unmount());
            error.mockRestore();
            vi.unstubAllGlobals();
            dom.window.close();
        }
    });

    it('maps emitted CSS to the original style objects', async () => {
        const source = [
            "import { css } from 'trousers';",
            'export const style = css({ color: "red" })',
            '    .modifier("active", { color: "blue" });',
        ].join('\n');
        await writeFile(join(dir, 'app.tsx'), source);
        const { outputFiles } = await build(options({ sourcemap: 'external' }));
        const css = output(outputFiles!, '/app.css').text.split('\n');
        const map = JSON.parse(output(outputFiles!, '/app.css.map').text);
        const mappings = decode(map.mappings);
        const sourceLine = (value: string) => {
            const generated = css.findIndex((line) => line.includes(value));
            const [, index, line] = mappings[generated][0] as [
                number,
                number,
                number,
                number,
            ];
            expect(map.sources[index]).toMatch(/app\.tsx$/);
            return line;
        };

        expect(map.sourcesContent).toContain(source);
        expect(sourceLine('color: red')).toBe(1);
        expect(sourceLine('color: blue')).toBe(2);
    });

    it('maps CSS asset resolution failures to the originating style object', async () => {
        const entry = join(dir, 'app.tsx');
        await writeFile(
            entry,
            [
                "import { css } from 'trousers';",
                'export default css({',
                '    backgroundImage: "url(./missing.svg)",',
                '});',
            ].join('\n'),
        );

        await expect(build(options())).rejects.toMatchObject({
            errors: [
                expect.objectContaining({
                    text: expect.stringContaining('missing.svg'),
                    location: expect.objectContaining({
                        file: await realpath(entry),
                        line: 2,
                        column: 19,
                    }),
                }),
            ],
        });
    });

    it('maps generated CSS syntax warnings to the original style block', async () => {
        const entry = join(dir, 'app.tsx');
        await writeFile(
            entry,
            [
                "import { css } from 'trousers';",
                `export default css({ content: '"unterminated' });`,
            ].join('\n'),
        );
        const { warnings } = await build(options());

        expect(warnings).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    text: 'Unterminated string token',
                    location: expect.objectContaining({
                        file: await realpath(entry),
                        line: 2,
                    }),
                }),
            ]),
        );
    });

    it('gives independent entries precise CSS and keeps their lazy styles', async () => {
        await writeFile(
            join(dir, 'shared.ts'),
            `
            import { css } from 'trousers';
            css({}).global({ body: { margin: 0 } });
            export const first = css({ color: 'purple' });
            export const second = css({ color: 'tomato' });
            export const lazy = css({ color: 'lime' });
        `,
        );
        await writeFile(
            join(dir, 'lazy.ts'),
            "export { lazy } from './shared';",
        );
        await writeFile(
            join(dir, 'app.tsx'),
            `
            export { first } from './shared';
            export const load = () => import('./lazy');
        `,
        );
        await writeFile(
            join(dir, 'other.ts'),
            "export { second } from './shared';",
        );

        const settings = options({
            format: 'esm',
            splitting: true,
            metafile: true,
        });
        const builds = await buildEntries({
            absWorkingDir: dir,
            entryPoints: { app: 'app.tsx', other: 'other.ts' },
            outdir: join(dir, 'dist'),
            format: settings.format,
            splitting: settings.splitting,
            metafile: settings.metafile,
            write: false,
        });
        const app = output(builds.app.outputFiles!, '/app/app.css').text;
        const other = output(
            builds.other.outputFiles!,
            '/other/other.css',
        ).text;
        expect(app).toMatch(/color: purple/);
        expect(app).toMatch(/color: lime/);
        expect(app).not.toMatch(/tomato/);
        expect(other).toMatch(/color: tomato/);
        expect(other).not.toMatch(/purple|lime/);
        expect(app).toContain('body');
        expect(other).toContain('body');
    });

    it('reuses parsed styles across rebuilds and invalidates changed sources', async () => {
        const profiles: TrousersProfile[] = [];
        const entry = join(dir, 'app.tsx');
        const write = (color: string) =>
            writeFile(
                entry,
                `import { css } from 'trousers'; export default css({color: '${color}'});`,
            );
        await write('red');
        const compiler = await context(
            options({
                plugins: [
                    trousers({ onProfile: (result) => profiles.push(result) }),
                ],
            }),
        );
        try {
            await compiler.rebuild();
            await compiler.rebuild();
            await write('blue');
            const last = await compiler.rebuild();
            expect(profiles.map((profile) => profile.parsedFiles)).toEqual([
                1, 0, 1,
            ]);
            expect(profiles[1].cacheHits).toBe(2);
            expect(output(last.outputFiles!, '/app.css').text).toContain(
                'color: blue',
            );
        } finally {
            await compiler.dispose();
        }
    });

    it('keeps scoped CSS entry-local and resolves URLs from the style module', async () => {
        await writeFile(
            join(dir, 'logo.svg'),
            '<svg xmlns="http://www.w3.org/2000/svg"/>',
        );
        await writeFile(
            join(dir, 'shared.ts'),
            `
            import { css } from '@trousers/react';
            export default css({ backgroundImage: 'url(./logo.svg)' });
        `,
        );
        await writeFile(
            join(dir, 'app.tsx'),
            'export { default } from "./shared";',
        );
        const other = join(dir, 'other.ts');
        await writeFile(
            other,
            `
            import { css } from 'trousers';
            export default css({ color: 'purple' });
        `,
        );
        const { outputFiles } = await build(
            options({
                entryPoints: [join(dir, 'app.tsx'), other],
                loader: { '.svg': 'file' },
            }),
        );

        expect(output(outputFiles!, '/app.css').text).toMatch(
            /url\(["\']?\.\/logo-[^.]+\.svg["\']?\)/,
        );
        expect(output(outputFiles!, '/app.css').text).not.toContain('purple');
        expect(output(outputFiles!, '/other.css').text).not.toContain('logo');
    });

    it('includes CSS from lazy modules in a split entry bundle', async () => {
        await writeFile(
            join(dir, 'app.tsx'),
            'export const load = () => import("./lazy");',
        );
        await writeFile(
            join(dir, 'lazy.ts'),
            `
            import { css } from 'trousers';
            export default css({ color: 'tomato' });
        `,
        );

        const { outputFiles, metafile } = await build(
            options({
                splitting: true,
                format: 'esm',
                metafile: true,
                sourcemap: 'external',
            }),
        );

        expect(output(outputFiles!, '/app.css').text).toContain(
            'color: tomato;',
        );
        const lazyChunk = Object.entries(metafile!.outputs).find(([, chunk]) =>
            chunk.entryPoint?.endsWith('lazy.ts'),
        )![0];
        const map = output(outputFiles!, `/${lazyChunk.split('/').at(-1)}.map`);
        expect(JSON.parse(map.text).sources[0]).toMatch(/lazy\.ts$/);
    });

    it.each([false, true])(
        'keeps all referenced styles across shared modules (splitting: %s)',
        async (splitting) => {
            const other = join(dir, 'other.ts');
            await writeFile(
                join(dir, 'app.tsx'),
                "export { first } from './shared';",
            );
            await writeFile(other, "export { second } from './shared';");
            await writeFile(
                join(dir, 'shared.ts'),
                `
                import { css } from 'trousers';
                export const first = css({ color: 'purple' });
                export const second = css({ color: 'magenta' });
                export const unreachable = css({ color: 'tomato' });
            `,
            );

            const { outputFiles } = await build(
                options({
                    entryPoints: [join(dir, 'app.tsx'), other],
                    format: 'esm',
                    splitting,
                }),
            );

            expect(output(outputFiles!, '/app.css').text).toContain(
                'color: purple',
            );
            expect(output(outputFiles!, '/other.css').text).toContain(
                'color: magenta',
            );
            expect(
                outputFiles!
                    .filter((file) => file.path.endsWith('.css'))
                    .map((file) => file.text)
                    .join(''),
            ).not.toContain('tomato');
        },
    );

    it('tracks changed usage across rebuilds without editing the style module', async () => {
        const entry = join(dir, 'app.tsx');
        await writeFile(
            join(dir, 'styles.ts'),
            `
            import { css } from 'trousers';
            export const red = css({ color: 'red' });
            export const blue = css({ color: 'blue' });
        `,
        );
        await writeFile(entry, "export { red } from './styles';");
        const compiler = await context(options());
        try {
            const initial = await compiler.rebuild();
            const firstCss = output(initial.outputFiles!, '/app.css').text;
            expect(firstCss).toContain('color: red');
            expect(firstCss).not.toContain('blue');

            await writeFile(entry, "export { blue } from './styles';");
            const rebuilt = await compiler.rebuild();
            const nextCss = output(rebuilt.outputFiles!, '/app.css').text;
            expect(nextCss).toContain('color: blue');
            expect(nextCss).not.toContain('red');
        } finally {
            await compiler.dispose();
        }
    });

    it('refreshes CSS on rebuild and drops CSS when the last declaration disappears', async () => {
        const file = join(dir, 'app.tsx');
        const write = (value: string) =>
            writeFile(
                file,
                `
            import { css } from 'trousers';
            export default css({ color: '${value}' });
        `,
            );
        await write('red');
        const compiler = await context(options());
        try {
            const first = await compiler.rebuild();
            expect(output(first.outputFiles!, '/app.css').text).toContain(
                'color: red',
            );
            await write('blue');
            const next = await compiler.rebuild();
            expect(output(next.outputFiles!, '/app.css').text).toContain(
                'color: blue',
            );
            expect(output(next.outputFiles!, '/app.css').text).not.toContain(
                'color: red',
            );
            await writeFile(file, 'export default null;');
            const last = await compiler.rebuild();
            expect(last.outputFiles!.map((file) => file.path)).toEqual([
                join(dir, 'dist/app.js'),
            ]);
        } finally {
            await compiler.dispose();
        }
    });

    it.each([
        ['css({ color: true })', 'Boolean CSS values', 'true'],
        [
            'css({ color: false as unknown as string })',
            'Boolean CSS values',
            'false',
        ],
        ['css({ display: ["grid", false] })', 'Boolean CSS values', 'false'],
        ['css({ "&:hover": { opacity: true } })', 'Boolean CSS values', 'true'],
        [
            'css({}).modifier("primary", { padding: () => 4 })',
            'Function CSS values',
            '() => 4',
        ],
        [
            'css({}).global({ body: { margin: function () { return 0; } } })',
            'Function CSS values',
            'function () { return 0; }',
        ],
        [
            'css({}).theme({ colors: { accent: false } })',
            'Boolean CSS values',
            'false',
        ],
        [
            'css({ color() { return "red"; } })',
            'Function CSS values',
            'color() { return "red"; }',
        ],
        [
            'css({ get color() { return "red"; } })',
            'Function CSS values',
            'get color() { return "red"; }',
        ],
    ])(
        'reports invalid static CSS in %s',
        async (expression, diagnostic, value) => {
            const entry = `export default ${expression};`;
            await writeFile(
                join(dir, 'app.tsx'),
                `import { css } from 'trousers';\n${entry}\n`,
            );

            await expect(build(options())).rejects.toMatchObject({
                errors: [
                    expect.objectContaining({
                        pluginName: 'trousers',
                        text: expect.stringContaining(diagnostic),
                        location: expect.objectContaining({
                            line: 2,
                            column: entry.indexOf(
                                value,
                                'export default '.length,
                            ),
                            length: value.length,
                        }),
                    }),
                ],
            });
        },
    );

    it('validates JavaScript declarations in a server build without CSS output', async () => {
        const entry = join(dir, 'app.js');
        await writeFile(
            entry,
            `
            import { css } from 'trousers';
            export default css({ width: () => 10 });
        `,
        );
        await expect(
            build(
                options({
                    entryPoints: [entry],
                    plugins: [trousers({ emitCss: false })],
                }),
            ),
        ).rejects.toThrow('Function CSS values are invalid');
    });

    it.each([
        'css({ width: getWidth() })',
        'css({ width })',
        'css({}).global({ color: "red" })',
        'css({ display: [{ color: "red" }] })',
        'css({ width: 1e999 })',
        'css({ color: `red` })',
        'css({ ...rules })',
        'css(rules)',
        'css({ color: "red" }).modifier("active", { color: color })',
        'css.bind(null)',
    ])(
        'reports unsupported styles at the source for %s',
        async (expression) => {
            await writeFile(
                join(dir, 'app.tsx'),
                `import { css } from 'trousers';\nexport default ${expression};\n`,
            );
            await expect(build(options())).rejects.toMatchObject({
                errors: [
                    expect.objectContaining({
                        pluginName: 'trousers',
                        location: expect.objectContaining({ line: 2 }),
                    }),
                ],
            });
        },
    );

    it('preserves package re-exports of the marker while compiling direct calls', async () => {
        await writeFile(
            join(dir, 'app.tsx'),
            `
            import { default as marker } from '@trousers/core';
            export { marker as css };
            export const styles = marker({ color: 'red' });
        `,
        );
        const { outputFiles } = await build(options());
        const { css, styles } = run(output(outputFiles!, '/app.js'));
        expect(css).toBeTypeOf('function');
        expect(styles).toMatchObject({
            classes: [expect.stringMatching(/^tr-/)],
        });
        expect(output(outputFiles!, '/app.css').text).toContain('color: red;');
    });

    it('respects shadowed names and accepts CSS at any JSX depth', async () => {
        await writeFile(
            join(dir, 'app.tsx'),
            `
            import { css as makeStyle } from 'trousers';
            import { renderToStaticMarkup } from 'react-dom/server';
            const other = (makeStyle) => makeStyle('runtime');
            export const result = other(value => value.toUpperCase());
            export const html = renderToStaticMarkup(
                <div><span css={makeStyle({ color: 'green' })}>Label</span></div>,
            );
        `,
        );
        const { outputFiles } = await build(options());
        const { html, result } = run(output(outputFiles!, '/app.js'));
        expect(result).toBe('RUNTIME');
        expect(html).toMatch(
            /^<div><span class="tr-[^"]+">Label<\/span><\/div>$/,
        );
    });
});
