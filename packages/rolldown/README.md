# @trousers/rolldown

Extract static Trousers style objects in Rolldown using the same Rust compiler as the esbuild adapter.

```js
import { defineConfig } from 'rolldown';
import trousers from '@trousers/rolldown';

export default defineConfig({
    input: 'src/main.tsx',
    output: { dir: 'dist', format: 'es' },
    transform: {
        jsx: { runtime: 'automatic', importSource: '@trousers/react' },
    },
    plugins: [trousers()],
});
```

Load `trousers.css` in the page with a stylesheet link. You can set `cssFileName` to change its path or use `emitCss: false` for an SSR build that uses the client stylesheet. With the standard React JSX runtime, apply compiled styles with `classnames` and `className`.

The plugin emits one stylesheet containing the live scoped styles and retained global rules across the build's entries and lazy chunks. Generated CSS is emitted as an asset. Serve referenced URLs from their final location or process the stylesheet with a separate CSS pipeline for asset resolution and minification. Enable Rolldown's output `sourcemap` option to map the CSS and JavaScript back to the source.

Requires Rolldown 1.3.4 or later in the 1.x series and Node.js 20.19+ or 22.12+.
When using an older TypeScript target, include `ESNext.Disposable` in your TypeScript `lib` setting for Rolldown's types.
