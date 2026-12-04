# Bundlers and SSR

Both adapters use the same Rust compiler. Use the adapter for your build tool and load the stylesheet it emits.

## Rolldown

```sh
npm install -D rolldown @trousers/rolldown
```

```js
import { defineConfig } from 'rolldown';
import trousers from '@trousers/rolldown';

export default defineConfig({
    input: 'src/app.tsx',
    output: { dir: 'dist', format: 'es' },
    transform: {
        jsx: { runtime: 'automatic', importSource: '@trousers/react' },
    },
    plugins: [trousers()],
});
```

Rolldown emits one `trousers.css` asset for the live styles across the build. Use `cssFileName` to choose a different output path. Asset URL resolution and CSS minification can be handled by your CSS pipeline.

## Server rendering

For separate client and server builds, run the Trousers adapter for both. Set `emitCss: false` on the server build and include the client stylesheet in your HTML. With the same style source, the generated class names match across both builds.

## Multiple esbuild entries

Read the entry's `cssBundle` field from esbuild's metafile when generating HTML. Use the [`buildEntries`](../api/esbuild/#buildentries) helper to build independent entry-specific stylesheets. Enable `sourcemap` to map emitted rules back to the style objects.

[esbuild API](../api/esbuild/) · [Rolldown API](../api/rolldown/)
