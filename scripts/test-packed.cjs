const { execFileSync } = require('node:child_process');
const { cp, mkdtemp, mkdir, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');

const versions = {
    17: ['17.0.2', '17.0.94', '17.0.26'],
    18: ['18.3.1', '18.3.31', '18.3.7'],
    19: ['19.3.1', '19.3.3', '19.3.0'],
};

async function main() {
    const major = process.argv[2] ?? '19';
    const [react, reactTypes, reactDomTypes] = Object.hasOwn(versions, major)
        ? versions[major]
        : [];
    if (!react)
        throw new Error('Choose React 17, 18, or 19 for the packed test.');

    const dir = await mkdtemp(join(tmpdir(), 'trousers-packed-'));
    const tarballs = join(dir, 'tarballs');
    const consumer = join(dir, 'consumer');
    try {
        await mkdir(tarballs);
        await cp(resolve('tests/packed'), consumer, { recursive: true });
        const packages = [
            'core',
            'react',
            'styled',
            'trousers',
            'compiler',
            'esbuild',
            'rolldown',
        ];
        const dependencies = packages.map((name) => {
            const pkg = resolve('packages', name);
            const [packed] = JSON.parse(
                execFileSync(
                    'npm',
                    ['pack', pkg, '--json', '--pack-destination', tarballs],
                    { encoding: 'utf8' },
                ),
            );
            return [packed.name, `file:${join(tarballs, packed.filename)}`];
        });
        await writeFile(
            join(consumer, 'package.json'),
            JSON.stringify({
                private: true,
                dependencies: {
                    ...Object.fromEntries(dependencies),
                    react,
                    'react-dom': react,
                    '@types/react': reactTypes,
                    '@types/react-dom': reactDomTypes,
                    esbuild: require('esbuild/package.json').version,
                    rolldown: require('rolldown/package.json').version,
                    jsdom: require('jsdom/package.json').version,
                    typescript: require('typescript/package.json').version,
                },
            }),
        );
        execFileSync(
            'npm',
            ['install', '--no-audit', '--no-fund', '--package-lock=false'],
            { cwd: consumer, stdio: 'inherit' },
        );
        execFileSync(
            process.execPath,
            [
                'node_modules/typescript/lib/tsc',
                '--noEmit',
                '--strict',
                '--target',
                'es2020',
                '--lib',
                'es2020,dom,esnext.disposable',
                '--module',
                'nodenext',
                '--jsx',
                'react-jsx',
                '--jsxImportSource',
                '@trousers/react',
                'consumer.tsx',
                'bundlers.mts',
                'bundlers.cts',
            ],
            { cwd: consumer, stdio: 'inherit' },
        );
        execFileSync(process.execPath, ['run.cjs'], {
            cwd: consumer,
            stdio: 'inherit',
        });
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
