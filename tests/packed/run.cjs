const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');
const { build } = require('esbuild');
const { createElement, version, act: reactAct } = require('react');
const { renderToString } = require('react-dom/server');
const { default: trousers } = require('@trousers/esbuild');

async function main() {
    const { classnames } = await import('trousers');
    assert.equal(typeof classnames, 'function');
    assert.equal(typeof require('trousers').classnames, 'function');

    const options = {
        entryPoints: ['consumer.tsx'],
        platform: 'node',
        format: 'cjs',
        bundle: true,
        packages: 'external',
        jsx: 'automatic',
        jsxImportSource: '@trousers/react',
    };
    await build({
        ...options,
        outfile: 'server.cjs',
        plugins: [trousers({ emitCss: false })],
    });
    await build({ ...options, outfile: 'client.cjs', plugins: [trousers()] });

    const { rolldown } = await import('rolldown');
    const { default: trousersRolldown } = await import('@trousers/rolldown');
    assert.equal(typeof require('@trousers/rolldown').default, 'function');
    const rolled = await rolldown({
        input: 'consumer.tsx',
        platform: 'node',
        external: /^(?:react|trousers|@trousers\/react)(?:\/|$)/,
        transform: {
            jsx: { runtime: 'automatic', importSource: '@trousers/react' },
        },
        plugins: [trousersRolldown()],
    });
    try {
        await rolled.write({ file: 'rolldown/client.cjs', format: 'cjs' });
    } finally {
        await rolled.close();
    }

    const server = require('./server.cjs');
    const client = require('./rolldown/client.cjs');
    const esbuildClient = require('./client.cjs');
    const css = readFileSync('rolldown/trousers.css', 'utf8');
    assert.equal(
        renderToString(createElement(client.Consumer)),
        renderToString(createElement(esbuildClient.Consumer)),
    );
    const html = renderToString(createElement(server.Consumer));
    const react17 = version.startsWith('17.');
    const reactDom = react17
        ? require('react-dom')
        : require('react-dom/client');
    const act = reactAct ?? require('react-dom/test-utils').act;
    const dom = new JSDOM(`<style>${css}</style><main>${html}</main>`, {
        pretendToBeVisual: true,
    });
    global.window = dom.window;
    global.document = dom.window.document;
    global.IS_REACT_ACT_ENVIRONMENT = true;

    const root = document.querySelector('main');
    const button = root.querySelector('button');
    const errors = [];
    const logError = console.error;
    let hydrated;
    console.error = (...args) => errors.push(args);
    try {
        assert.equal(
            window.getComputedStyle(button).backgroundColor,
            'rgb(255, 255, 255)',
        );
        assert.equal(
            window.getComputedStyle(button.querySelector('span')).padding,
            '4px',
        );
        await act(async () => {
            if (react17) {
                reactDom.hydrate(createElement(client.Consumer), root);
            } else {
                hydrated = reactDom.hydrateRoot(
                    root,
                    createElement(client.Consumer),
                    {
                        onRecoverableError: (error) => errors.push(error),
                    },
                );
            }
        });
        assert.equal(root.querySelector('button'), button);
        await act(async () => button.click());
        assert.equal(button.style.width, '160px');
        assert.equal(
            window.getComputedStyle(button.querySelector('span')).padding,
            '8px',
        );
        assert.equal(
            window.getComputedStyle(button).backgroundColor,
            'rgb(0, 0, 128)',
        );
    } finally {
        await act(async () => {
            if (react17) reactDom.unmountComponentAtNode(root);
            else hydrated?.unmount();
        });
        console.error = logError;
        dom.window.close();
    }
    assert.deepEqual(errors, []);
    console.log(`Packed consumer hydrated and updated with React ${version}.`);
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
