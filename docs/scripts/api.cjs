const { readFile } = require('node:fs/promises');
const { join, relative, resolve } = require('node:path');
const ts = require('typescript');

const packages = [
    'trousers',
    'core',
    'react',
    'styled',
    'esbuild',
    'rolldown',
    'compiler',
];
const printer = ts.createPrinter({ removeComments: true });

async function buildApi(root, sourceRef) {
    const config = ts.readConfigFile(
        join(root, 'tsconfig.check.json'),
        ts.sys.readFile,
    );
    if (config.error) report([config.error]);
    const options = ts.parseJsonConfigFileContent(
        config.config,
        ts.sys,
        root,
        undefined,
        join(root, 'tsconfig.check.json'),
    );
    const program = ts.createProgram(options.fileNames, options.options);
    report([...options.errors, ...ts.getPreEmitDiagnostics(program)]);
    const checker = program.getTypeChecker();

    return Promise.all(
        packages.map(async (directory) => {
            const manifest = JSON.parse(
                await readFile(
                    join(root, 'packages', directory, 'package.json'),
                    'utf8',
                ),
            );
            const modules = Object.keys(manifest.exports).map((key) => {
                const name =
                    key === '.' ? manifest.name : manifest.name + key.slice(1);
                const file = program.getSourceFile(
                    resolve(
                        root,
                        'packages',
                        directory,
                        'src',
                        key === '.' ? 'index.ts' : key.slice(2) + '.ts',
                    ),
                );
                const symbol = file && checker.getSymbolAtLocation(file);
                if (!symbol)
                    throw new Error(
                        `Could not resolve TypeScript exports for ${name}`,
                    );
                const exports = checker
                    .getExportsOfModule(symbol)
                    .map((entry) =>
                        describe(entry, checker, root, sourceRef, key),
                    )
                    .filter(Boolean)
                    .sort((a, b) =>
                        a.name === 'default'
                            ? -1
                            : b.name === 'default'
                            ? 1
                            : a.name.localeCompare(b.name),
                    );
                return { name, exports };
            });
            return {
                slug: directory,
                name: manifest.name,
                version: manifest.version,
                modules,
            };
        }),
    );
}

function report(diagnostics) {
    if (!diagnostics.length) return;
    throw new Error(
        ts.formatDiagnosticsWithColorAndContext(diagnostics, {
            getCanonicalFileName: (file) => file,
            getCurrentDirectory: ts.sys.getCurrentDirectory,
            getNewLine: () => '\n',
        }),
    );
}

function describe(entry, checker, root, sourceRef, subpath) {
    const target =
        entry.flags & ts.SymbolFlags.Alias
            ? checker.getAliasedSymbol(entry)
            : entry;
    const declarations = target.getDeclarations() ?? [];
    const declaration = declarations[0];
    if (!declaration || declarations.some(hasInternalTag)) return;
    const external = declaration.getSourceFile().isDeclarationFile;
    const location = external ? entry.getDeclarations()?.[0] : declaration;
    if (!location) return;
    const file = location.getSourceFile();
    const path = relative(root, file.fileName).replaceAll('\\', '/');
    if (!path.startsWith('packages/'))
        throw new Error(
            `Unresolved API declaration for ${entry.name}: ${path}`,
        );
    const line =
        file.getLineAndCharacterOfPosition(location.getStart()).line + 1;
    const flags =
        ts.TypeFormatFlags.NoTruncation |
        ts.TypeFormatFlags.MultilineObjectLiterals;
    const publicName =
        entry.name === 'default'
            ? declaration.name?.getText() ?? 'value'
            : entry.name;
    const type = checker.getTypeOfSymbolAtLocation(target, declaration);
    const signature =
        external && ts.isExportSpecifier(location)
            ? location.parent.parent.getText()
            : declarations.every(ts.isFunctionDeclaration)
            ? type
                  .getCallSignatures()
                  .map(
                      (sig) =>
                          `function ${publicName}${checker.signatureToString(
                              sig,
                              declaration,
                              flags,
                          )};`,
                  )
                  .join('\n')
            : declarations
                  .filter(
                      (node) =>
                          ts.isInterfaceDeclaration(node) ||
                          ts.isTypeAliasDeclaration(node),
                  )
                  .map((node) => formatType(node))
                  .join('\n\n') ||
              `const ${publicName}: ${checker.typeToString(
                  type,
                  declaration,
                  flags,
              )};`;
    return {
        name: entry.name,
        id:
            (subpath === '.' ? '' : subpath.slice(2) + '-') +
            entry.name.toLowerCase(),
        description: ts.displayPartsToString(
            target.getDocumentationComment(checker),
        ),
        examples: target
            .getJsDocTags(checker)
            .filter(({ name }) => name === 'example')
            .map(({ text }) => ts.displayPartsToString(text).trim())
            .filter(Boolean),
        members: declarations
            .filter(ts.isInterfaceDeclaration)
            .flatMap(({ members }) =>
                members
                    .filter((member) => member.name && !hasInternalTag(member))
                    .map(({ name }) => ({
                        name: name.getText(),
                        description: ts.displayPartsToString(
                            checker.getSymbolAtLocation(name)
                                ?.getDocumentationComment(checker),
                        ),
                    }))
                    .filter(({ description }) => description),
            ),
        signature: publicTypeReferences(signature, root),
        source: `https://github.com/danieldelcore/trousers/blob/${sourceRef}/${path}#L${line}`,
    };
}

function publicTypeReferences(signature, root) {
    const result = signature.replace(
        /import\("([^"\n]+)"\)/g,
        (original, specifier) => {
            const path = specifier.replaceAll('\\', '/');
            if (!path.includes('/node_modules/')) return original;
            const [first, second] = path
                .split('/node_modules/')
                .at(-1)
                .split('/');
            const name =
                first === '@types'
                    ? second
                    : first.startsWith('@')
                    ? first + '/' + second
                    : first;
            return `import(${JSON.stringify(name)})`;
        },
    );
    if (result.includes(root))
        throw new Error('A generated type references the local checkout');
    return result;
}

function hasInternalTag(node) {
    return ts.getJSDocTags(node).some((tag) => tag.tagName.text === 'internal');
}

function formatType(node) {
    const visible = ts.isInterfaceDeclaration(node)
        ? ts.factory.updateInterfaceDeclaration(
              node,
              node.modifiers,
              node.name,
              node.typeParameters,
              node.heritageClauses,
              node.members.filter((member) => !hasInternalTag(member)),
          )
        : node;
    return printer.printNode(
        ts.EmitHint.Unspecified,
        visible,
        node.getSourceFile(),
    );
}

module.exports = { buildApi };
