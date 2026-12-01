# @trousers/esbuild

Extracts static Trousers style objects from JavaScript and TypeScript into esbuild's CSS output. See the [setup guide](../../README.md#setup) for the esbuild configuration and stylesheet loading.

The plugin requires `bundle: true` and processes filesystem modules. Run it before any other esbuild plugin that loads the same source files. Set `emitCss: false` for a separate server build whose HTML uses the client build's stylesheet.

With esbuild tree shaking enabled, the plugin uses an analysis pass to omit scoped style declarations unused across the build. Global rules and blocks containing document-level at-rules retain their source order. Shared style modules retain the union of styles used across entries.

Set esbuild's `treeShaking: false` to keep all styles in bundled modules and skip the analysis pass. Separate server builds using `emitCss: false` also skip analysis.

The plugin reports source-located errors for function and boolean values in style and theme objects. Use boolean modifier flags for predefined variants and the `style` prop for values computed at runtime.
