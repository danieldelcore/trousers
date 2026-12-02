const { execFileSync } = require('node:child_process');
const {
    cp,
    mkdir,
    mkdtemp,
    readFile,
    readdir,
    rm,
    writeFile,
} = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { build } = require('esbuild');

async function main() {
    const declarations = await mkdtemp(path.join(tmpdir(), 'trousers-types-'));
    try {
        execFileSync(
            process.execPath,
            [
                require.resolve('typescript/lib/tsc'),
                '--noEmit',
                'false',
                '--declaration',
                '--emitDeclarationOnly',
                '--module',
                'esnext',
                '--moduleResolution',
                'bundler',
                '--rootDir',
                'packages',
                '--outDir',
                declarations,
            ],
            { stdio: 'inherit' },
        );

        for (const directory of await readdir('packages')) {
            const root = path.join('packages', directory);
            const pkg = require(path.resolve(root, 'package.json'));
            const dist = path.join(root, 'dist');
            await mkdir(dist, { recursive: true });
            const types = path.join(declarations, directory, 'src');
            await cp(types, dist, { recursive: true });
            for (const declaration of await readdir(types, {
                recursive: true,
            })) {
                if (!declaration.endsWith('.d.ts')) continue;
                const source = await readFile(
                    path.join(types, declaration),
                    'utf8',
                );
                // NodeNext resolves ESM declaration imports by their runtime extensions.
                const esm = source.replace(
                    /(from\s+|import\s+)(["'])(\.[^"']+)\2/g,
                    (_, keyword, quote, specifier) =>
                        `${keyword}${quote}${specifier}.mjs${quote}`,
                );
                await writeFile(
                    path.join(dist, declaration.replace(/\.d\.ts$/, '.d.mts')),
                    esm,
                );
            }

            for (const [subpath, files] of Object.entries(pkg.exports)) {
                const entry = path.join(
                    root,
                    'src',
                    subpath === '.' ? 'index' : subpath,
                );
                const isBuildTool = [
                    'compiler',
                    'esbuild',
                    'rolldown',
                ].includes(directory);
                const settings = {
                    entryPoints: [`${entry}.ts`],
                    bundle: true,
                    packages: 'external',
                    external:
                        directory === 'compiler' ? ['#trousers-native'] : [],
                    tsconfigRaw: { compilerOptions: {} },
                    platform: isBuildTool ? 'node' : 'neutral',
                    target: isBuildTool ? 'node20' : 'es2020',
                    sourcemap: true,
                };
                await Promise.all([
                    build({
                        ...settings,
                        format: 'cjs',
                        outfile: path.join(root, files.require.default),
                    }),
                    build({
                        ...settings,
                        format: 'esm',
                        outfile: path.join(root, files.import.default),
                    }),
                ]);
            }
        }
    } finally {
        await rm(declarations, { recursive: true, force: true });
    }
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
