const { copyFile, mkdir } = require('node:fs/promises');
const esbuild = require('esbuild');
const { default: trousers } = require('@trousers/esbuild');

async function main() {
    const outdir = 'examples/dist';
    const options = {
        entryPoints: ['examples/app.tsx'],
        bundle: true,
        outdir,
        jsx: 'automatic',
        jsxImportSource: '@trousers/react',
        plugins: [trousers()],
    };

    if (process.argv.includes('--storybook')) {
        await esbuild.build({
            ...options,
            entryPoints: {
                basic: 'examples/Basic.tsx',
                classnames: 'examples/Classnames.tsx',
                demo: 'examples/Demo.tsx',
                'edge-cases': 'examples/EdgeCases.tsx',
                globals: 'examples/Globals.tsx',
                performance: 'examples/Performance.tsx',
                styled: 'examples/Styled.tsx',
                theme: 'examples/Theme.tsx',
            },
            outdir: `${outdir}/storybook`,
            format: 'esm',
            external: ['react', 'react-dom'],
        });
        return;
    }

    await mkdir(outdir, { recursive: true });
    await copyFile('examples/index.html', `${outdir}/index.html`);
    if (process.argv.includes('--serve')) {
        const context = await esbuild.context(options);
        await context.watch();
        const { port } = await context.serve({
            servedir: outdir,
            host: '127.0.0.1',
            port: 9000,
        });
        console.log(`Demo running at http://127.0.0.1:${port}`);
    } else {
        await esbuild.build(options);
    }
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
