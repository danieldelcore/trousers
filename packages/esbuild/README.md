# @trousers/esbuild

Extracts static Trousers style objects from JavaScript and TypeScript into esbuild's CSS output. See the [setup guide](../../README.md#setup) for the esbuild configuration and stylesheet loading.

The plugin requires `bundle: true` and processes filesystem modules. Run it before any other esbuild plugin that loads the same source files. Set `emitCss: false` for a separate server build whose HTML uses the client build's stylesheet.

With esbuild tree shaking enabled, the plugin uses an analysis pass to omit scoped style declarations unused across the build. Global rules and blocks containing document-level at-rules retain their source order. Shared style modules retain the union of styles used across entries.

Set esbuild's `treeShaking: false` to keep all styles in bundled modules and skip the analysis pass. Separate server builds using `emitCss: false` also skip analysis.

The plugin reports source-located errors for function and boolean values in style and theme objects. Use boolean modifier flags for predefined variants and the `style` prop for values computed at runtime.

Enable esbuild's `sourcemap` option for generated CSS mappings to the originating style object. CSS errors and warnings in the build result also carry mapped source locations.

Use the named `buildEntries` export for independent entry-specific stylesheets. Each named entry is built with the plugin in its own output directory and can split its own lazy imports. See the [entry-specific build example](../../README.md#entry-specific-stylesheets).

The `onProfile` option receives analysis and total build times, parse counts, and cache hits. A watch context reuses compiled styles for unchanged sources.

The plugin uses a Rust Node-API addon. The release pipeline packages prebuilt binaries for macOS, glibc Linux, and Windows on x64 and arm64. To build the addon from this repository, install Rust 1.94 or newer and run `yarn build:native`.
