const {
    copyFile,
    mkdir,
    readFile,
    rm,
    writeFile,
} = require('node:fs/promises');
const { dirname, join, posix, resolve } = require('node:path');
const MarkdownIt = require('markdown-it');
const hljs = require('highlight.js/lib/core');
const { JSDOM } = require('jsdom');
const { buildApi } = require('./api.cjs');

const root = resolve(__dirname, '../..');
const out = join(root, 'docs/dist');
const base =
    '/' +
    (process.env.DOCS_BASE_PATH ?? '').split('/').filter(Boolean).join('/');
const url = (path = '') => base.replace(/\/$/, '') + '/' + path;
const repository = 'https://github.com/danieldelcore/trousers';
const guides = [
    {
        id: 'start',
        label: 'Get started',
        note: 'Install and configure your first build.',
    },
    {
        id: 'styling',
        label: 'Styling',
        note: 'Modifiers, named variants, and themes.',
    },
    {
        id: 'jsx',
        label: 'JSX and the CSS prop',
        note: 'Set up the JSX runtime and use the per-file pragma.',
    },
    {
        id: 'bundlers',
        label: 'Bundlers and SSR',
        note: 'Build with esbuild or Rolldown.',
    },
    {
        id: 'nextjs',
        label: 'Next.js',
        note: 'Use extracted CSS in an App Router project.',
    },
    {
        id: 'motivation',
        label: 'Motivation',
        note: 'Static styles, the cascade, and runtime values.',
    },
];

hljs.registerLanguage(
    'typescript',
    require('highlight.js/lib/languages/typescript'),
);
hljs.registerLanguage(
    'javascript',
    require('highlight.js/lib/languages/javascript'),
);
hljs.registerLanguage('xml', require('highlight.js/lib/languages/xml'));
hljs.registerLanguage('bash', require('highlight.js/lib/languages/bash'));
hljs.registerAliases(['tsx'], { languageName: 'typescript' });

const md = new MarkdownIt({
    highlight(source, language) {
        return language && hljs.getLanguage(language)
            ? hljs.highlight(source, { language }).value
            : '';
    },
});
const escape = md.utils.escapeHtml;
const fence = md.renderer.rules.fence;
md.renderer.rules.fence = (tokens, index, options, env, renderer) => {
    const language = tokens[index].info.trim().split(/\s+/)[0] || 'text';
    return `<div class="snippet"><div class="snippet-bar"><span>${escape(
        language,
    )}</span></div>${fence(tokens, index, options, env, renderer)}</div>`;
};

function renderMarkdown(source) {
    const tokens = md.parse(source, {});
    const headings = [];
    for (let index = 0; index < tokens.length; index++) {
        const token = tokens[index];
        if (token.type !== 'heading_open' || token.tag === 'h1') continue;
        const title = tokens[index + 1].content;
        const slug = title
            .toLowerCase()
            .replace(/[^a-z0-9 ]/g, '')
            .trim()
            .replace(/\s+/g, '-');
        let id = slug;
        for (
            let suffix = 2;
            headings.some((entry) => entry.id === id);
            suffix++
        )
            id = slug + '-' + suffix;
        token.attrSet('id', id);
        headings.push({ title, id });
    }
    return { html: md.renderer.render(tokens, md.options, {}), headings };
}

async function authored(name) {
    const source = await readFile(
        join(root, 'docs/content', name + '.md'),
        'utf8',
    );
    const match = /^# (.+)\r?\n+/.exec(source);
    if (!match)
        throw new Error(`${name}.md must start with a top-level heading`);
    return {
        title: match[1],
        ...renderMarkdown(source.slice(match[0].length)),
    };
}

function link(label, path, active) {
    return `<a href="${url(path)}"${
        active ? ' aria-current="page"' : ''
    }>${escape(label)}</a>`;
}

function layout({ title, route, version }, body) {
    const activeGuide = guides.some(({ id }) => route === id + '/');
    return `<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="description" content="Trousers turns typed style objects into static CSS at build time.">
    <title>${
        title === 'Trousers'
            ? title + ' — Static CSS. A better fit.'
            : escape(title) + ' — Trousers'
    }</title>
    <link rel="icon" href="${url('assets/favicon.png')}" type="image/png" sizes="48x48">
    <link rel="stylesheet" href="${url('assets/site.css')}">
    <script src="${url('assets/site.js')}" defer></script>
</head>
<body>
    <a class="skip" href="#main">Skip to content</a>
    <header class="masthead">
        <div class="wrap masthead-inner">
            <a class="wordmark" href="${url()}"><img src="${url(
        'assets/trousers.svg',
    )}" alt="" width="26" height="28">Trousers</a>
            <nav aria-label="Main navigation">
                ${link('Guides', 'start/', activeGuide)}
                ${link('API reference', 'api/', route.startsWith('api/'))}
                <a class="github" href="${repository}">GitHub <span aria-hidden="true">↗</span></a>
            </nav>
        </div>
    </header>
    ${body}
    <footer class="wrap footer">
        <a class="wordmark" href="${url()}"><img src="${url(
        'assets/trousers.svg',
    )}" alt="" width="22" height="24">Trousers</a>
        <a href="https://www.npmjs.com/package/trousers">v${escape(
            version,
        )} on npm</a>
        <a href="https://danieldelcore.github.io/trousers/">Storybook <span aria-hidden="true">↗</span></a>
        <a href="https://danieldelcore.github.io/precursor/docs/">Precursor <span aria-hidden="true">↗</span></a>
        <a href="${repository}/blob/master/LICENSE">MIT license</a>
        <a href="https://github.com/danieldelcore">daniel del core</a>
    </footer>
</body>
</html>`;
}

function cards(items) {
    return items
        .map(
            ({ label, id, note }) => `<a class="card" href="${url(id + '/')}">
        <span class="card-title">${escape(
            label,
        )} <span aria-hidden="true">↗</span></span>
        <span>${escape(note)}</span>
    </a>`,
        )
        .join('\n');
}

function home({ title, html }, example) {
    return `<main id="main" class="wrap">
        <section class="hero" aria-labelledby="hero-heading">
            <div class="hero-content">
                <span class="kicker">Build-time CSS-in-JS</span>
                <h1 id="hero-heading">${escape(title)}</h1>
                <div class="intro">${html}</div>
                <div class="actions"><a class="button" href="${url(
                    'start/',
                )}">Get started <span aria-hidden="true">↗</span></a><a class="text-link" href="${url(
        'api/',
    )}">Explore the API <span aria-hidden="true">→</span></a></div>
            </div>
            <div class="logo-panel"><img src="${url(
                'assets/trousers.svg',
            )}" alt="The smiling Trousers mascot" width="164" height="174"></div>
        </section>
        <section class="example" aria-labelledby="example-heading">
            <div>
                <h2 id="example-heading">One style.<br>Three fits.</h2>
                <p>Define spacing once, then let a prop choose the fit. Each option becomes a CSS rule at build time.</p>
                <a class="text-link" href="${url(
                    'styling/#named-variants',
                )}">Named variants <span aria-hidden="true">→</span></a>
            </div>
            ${example}
        </section>
        <nav class="cards" aria-label="Documentation guides">${cards(
            guides,
        )}</nav>
    </main>`;
}

function docsPage(title, route, content, headings, api, description = '') {
    const current = route === 'api/' || route.startsWith('api/');
    const nav = [
        ...guides.map(({ id, label }) =>
            link(label, id + '/', route === id + '/'),
        ),
        link('API reference', 'api/', route === 'api/'),
        ...(current
            ? api.map(({ slug, name }) =>
                  link(
                      name,
                      'api/' + slug + '/',
                      route === 'api/' + slug + '/',
                  ),
              )
            : []),
    ];
    return `<main id="main" class="wrap docs">
        <nav class="sidebar" aria-label="Documentation navigation">${nav.join(
            '',
        )}</nav>
        <article class="prose">
            <h1>${escape(title)}</h1>
            ${
                description
                    ? `<p class="page-intro">${escape(description)}</p>`
                    : ''
            }
            ${content}
        </article>
        ${
            headings.length
                ? `<nav class="contents" aria-label="On this page"><strong>On this page</strong>${headings
                      .map(
                          ({ title: text, id }) =>
                              `<a href="#${escape(id)}">${escape(text)}</a>`,
                      )
                      .join('')}</nav>`
                : ''
        }
    </main>`;
}

function typedSnippet(code) {
    return md.render('```ts\n' + code + '\n```');
}

function apiContent(pkg) {
    const headings = [];
    const sections = pkg.modules.map(({ name, exports }) => {
        const entries = exports.map(
            ({
                name: key,
                id,
                signature,
                description,
                examples,
                members,
                source,
            }) => {
                const title = key === 'default' ? 'Default export' : key;
                headings.push({ title, id });
                const code = typedSnippet(signature);
                const memberNotes = members.map(
                    ({ name, description }) =>
                        `<dt><code>${escape(name)}</code></dt><dd>${md.render(description)}</dd>`,
                );
                return `<section class="api-entry">
                <div class="api-title"><h3 id="${escape(id)}">${escape(
                    title,
                )}</h3><a href="${escape(
                    source,
                )}">Source <span aria-hidden="true">↗</span></a></div>
                ${description ? md.render(description) : ''}
                ${
                    signature.length > 900
                        ? `<details><summary>Show full signature</summary>${code}</details>`
                        : code
                }
                ${memberNotes.length ? `<dl class="api-members">${memberNotes.join('')}</dl>` : ''}
                ${examples.length ? `<p><strong>Example</strong></p>${examples.map(typedSnippet).join('')}` : ''}
            </section>`;
            },
        );
        return `<section class="api-module"><h2><code>${escape(
            name,
        )}</code></h2>${entries.join('')}</section>`;
    });
    return { headings, html: sections.join('\n') };
}

async function main() {
    const api = await buildApi(root, process.env.GITHUB_SHA || 'master');
    const version = api[0].version;
    await rm(out, { recursive: true, force: true });
    await mkdir(join(out, 'assets'), { recursive: true });
    await Promise.all([
        copyFile(
            join(root, 'assets/trousers-logo.svg'),
            join(out, 'assets/trousers.svg'),
        ),
        ...['favicon.png', 'site.css', 'site.js'].map((file) =>
            copyFile(
                join(root, 'docs/static', file),
                join(out, 'assets', file),
            ),
        ),
        ...['fraunces', 'dm-sans'].flatMap((font) => {
            const fontRoot = dirname(
                require.resolve(`@fontsource-variable/${font}/package.json`),
            );
            return [
                copyFile(
                    join(fontRoot, 'files', `${font}-latin-wght-normal.woff2`),
                    join(out, 'assets', `${font}.woff2`),
                ),
                copyFile(
                    join(fontRoot, 'LICENSE'),
                    join(out, 'assets', `${font}-license.txt`),
                ),
            ];
        }),
    ]);

    const pages = new Map();
    const page = (route, title, body) =>
        pages.set(route, layout({ title, route, version }, body));
    const landing = await authored('home');
    page(
        '',
        'Trousers',
        home(
            landing,
            md.render(
                await readFile(join(root, 'docs/content/example.md'), 'utf8'),
            ),
        ),
    );
    for (const { id } of guides) {
        const { title, html, headings } = await authored(id);
        page(id + '/', title, docsPage(title, id + '/', html, headings, api));
    }
    page(
        'api/',
        'API reference',
        docsPage(
            'API reference',
            'api/',
            `<div class="cards api-cards">${cards(
                api.map(({ slug, name, modules }) => ({
                    id: 'api/' + slug,
                    label: name,
                    note:
                        modules.length === 1
                            ? 'Exports and types'
                            : 'Exports, types and JSX runtimes',
                })),
            )}</div>`,
            [],
            api,
            'Signatures, types, and source links generated from the public TypeScript entry points.',
        ),
    );
    for (const pkg of api) {
        const route = 'api/' + pkg.slug + '/';
        const { html, headings } = apiContent(pkg);
        page(route, pkg.name, docsPage(pkg.name, route, html, headings, api));
    }
    await Promise.all(
        [...pages].map(async ([route, html]) => {
            const folder = join(out, route);
            await mkdir(folder, { recursive: true });
            await writeFile(join(folder, 'index.html'), html);
        }),
    );
    await writeFile(join(out, 'api.json'), JSON.stringify(api, null, 2) + '\n');
    await checkLinks(pages);
    console.log(
        `Built ${pages.size} pages with ${
            api
                .flatMap((pkg) => pkg.modules)
                .flatMap((module) => module.exports).length
        } API exports in docs/dist`,
    );
}

async function checkLinks(pages) {
    const origin = 'https://docs.invalid';
    const documents = new Map(
        [...pages].map(([route, html]) => [route, new JSDOM(html).window]),
    );
    try {
        for (const [route, window] of documents) {
            for (const element of window.document.querySelectorAll(
                '[href], [src]',
            )) {
                const target = new URL(
                    element.getAttribute('href') ?? element.getAttribute('src'),
                    origin + url(route),
                );
                if (target.origin !== origin) continue;
                if (!target.pathname.startsWith(url()))
                    throw new Error(
                        `Link outside documentation base: ${target.pathname}`,
                    );
                const path = target.pathname.slice(url().length);
                const document = documents.get(path)?.document;
                if (
                    document &&
                    (!target.hash ||
                        document.getElementById(
                            decodeURIComponent(target.hash.slice(1)),
                        ))
                )
                    continue;
                if (path.startsWith('assets/') && !target.hash) {
                    await readFile(join(out, posix.normalize(path)));
                    continue;
                }
                throw new Error(
                    `Broken link in ${route || '/'}: ${target.pathname}${
                        target.hash
                    }`,
                );
            }
        }
    } finally {
        for (const window of documents.values()) window.close();
    }
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
