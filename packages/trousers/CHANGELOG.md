# trousers

## 4.1.0

### Minor Changes

-   21b770e: Add named style variants with `.variant(name, choices)`. Select a precompiled choice using `classnames(styles, { inset })` or a `$inset={inset}` JSX prop. Boolean modifiers can be used alongside variants.

### Patch Changes

-   Updated dependencies [21b770e]
    -   @trousers/core@4.1.0
    -   @trousers/react@4.1.0
    -   @trousers/styled@4.1.0

## 4.0.0

### Major Changes

-   849174b: Compile Trousers style objects with `@trousers/esbuild`. The plugin emits regular CSS bundles through esbuild, and the React JSX runtime applies the generated class names in the browser and during server rendering.

    Replace the Babel macro with the esbuild plugin and load the generated stylesheet in the app. Move runtime CSS values to React's `style` prop. Modifiers, themes, global rules, and styled components use the same static object authoring API.

    Repeated global declarations retain their order through CSS bundling.

    Tree-shake unused scoped styles at the declaration level using esbuild’s build metadata. Live modifiers and global rules retain their behavior.

    Use `classnames(styles, modifiers?)` to apply compiled styles through a regular `className` prop with your existing JSX runtime.

    Report function and boolean style values as build errors with source locations and guidance for moving values to modifiers or inline styles.

    Map generated CSS and build diagnostics to style objects, cache unchanged compiler transforms across rebuilds, and add `buildEntries` for entry-specific CSS.

    Use a Rust compiler to parse and bind source, validate static declarations, and generate CSS and stable class names. The bundler plugins share a prebuilt Node-API addon from `@trousers/compiler`.

    Use `@trousers/rolldown` to compile Trousers styles in Rolldown. The adapter emits a stylesheet from live declarations after Rolldown tree shakes the JavaScript bundle.

### Patch Changes

-   Updated dependencies [849174b]
    -   @trousers/core@4.0.0
    -   @trousers/react@4.0.0
    -   @trousers/styled@4.0.0

## 3.0.2

### Patch Changes

-   Updated dependencies [16fd640]
    -   @trousers/collector@3.0.2
    -   @trousers/core@3.0.2
    -   @trousers/utils@3.0.2
    -   @trousers/server@3.0.2

## 3.0.1

### Patch Changes

-   @trousers/core@3.0.1
-   @trousers/server@3.0.1

## 3.0.0

### Major Changes

-   e6a3323: # Version 3 🎉

    This is Trousers' biggest update yet!

    Including:

    -   Support for the CSS prop 👩‍🎤
    -   Mono-repo setup and decomposition 📦
    -   Object notation CSS 🍞
    -   Theme CSS var package 🎨
    -   insertRule 🏹
    -   Smaller bundles 🐭
    -   Custom style collectors 🕺
    -   Trousers package with all exports for backwards compatibility

    ## Removed

    -   withStyles HOC (please use css prop for class components)

    ### Developer experience

    -   Adds [storybook-addon-performance](https://github.com/atlassian-labs/storybook-addon-performance)
    -   Adds [react-stable-ref](https://github.com/danieldelcore/react-stable-ref) to test for re-renders
    -   Adds [atlassian/changesets](https://github.com/atlassian/changesets)
    -   Adds [manypkg](https://github.com/Thinkmill/manypkg)

-   c9c8187: **Trousers v3!**

    -   CSS prop 👩‍🎤
    -   Mono-repo setup and decomposition 📦
    -   Object notation CSS 🍞
    -   Theme CSS var package 🎨
    -   prod mode support for `insertRule` 🏹
    -   Smaller bundles 🐭
    -   Support for custom style collectors 🕺
    -   Trousers package with all exports for backwards compatibility

    **Dev**

    -   Adds [storybook-addon-performance](https://github.com/atlassian-labs/storybook-addon-performance)
    -   Adds [react-stable-ref](https://github.com/danieldelcore/react-stable-ref) to test for re-renders
    -   Adds [atlassian/changesets](https://github.com/atlassian/changesets)

### Patch Changes

-   Updated dependencies [e6a3323]
-   Updated dependencies [c9c8187]
    -   @trousers/collector@3.0.0
    -   @trousers/core@3.0.0
    -   @trousers/server@3.0.0
    -   @trousers/theme@3.0.0
    -   @trousers/utils@3.0.0
