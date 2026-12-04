# Styling

Define styles with `css()`. An optional name makes generated classes easier to recognise in devtools.

## JSX and the css prop

Add `@trousers/react` as a direct dependency and set it as the JSX import source so JSX elements can accept `css={styles}` and `$` props. With TypeScript, configure the automatic JSX runtime in `tsconfig.json`.

```json
{
    "compilerOptions": {
        "jsx": "react-jsx",
        "jsxImportSource": "@trousers/react"
    }
}
```

If your bundler transforms JSX, give it the same import source. The [bundler guide](../bundlers/) shows both configurations. To opt in one file at a time, use `/** @jsxImportSource @trousers/react */` at the top of each JSX module that uses the `css` prop, with the bundler and TypeScript set to automatic JSX.

```tsx
import { css } from 'trousers';

const label = css({ fontWeight: 600 });

export function Status() {
    return <span css={label}>Ready</span>;
}
```

The JSX runtime applies the compiled class names. The bundler adapter extracts the CSS, and the app must load the resulting stylesheet. With the standard React JSX runtime, use [`classnames`](#using-classname).

## Boolean modifiers

```tsx
const button = css('button', { color: '#243141' })
    .modifier('primary', { backgroundColor: '#f95b5b' });

<button css={button} $primary={isPrimary}>Save</button>
```

A modifier is off until its flag is `true`. A bare `$primary` is shorthand for `$primary={true}`. When rules have equal specificity, later declarations in the style chain take precedence.

## Named variants

A variant selects one choice. For a box with optional inner spacing, make `inset` the variant and pass it through.

```tsx
import { css, styled, classnames } from 'trousers';

const box = css({ minHeight: 20 }).variant('inset', {
    s: { padding: 4 },
    m: { padding: 8 },
    l: { padding: 16 },
});

const Box = styled.div(box);

<Box $inset={inset} style={{ width }}>Content</Box>
<div css={box} $inset={inset}>Content</div>
<div className={classnames(box, { inset })}>Content</div>
```

Omit `inset` for the base styles. `styled` and `classnames` infer the choices `'s' | 'm' | 'l'`. With regular elements using the Trousers JSX runtime, `$` props accept string choices and boolean flags.

## Using className

Use `classnames` with standard React JSX or another renderer. Keep the bundler adapter configured and include its stylesheet. Pass keys without the `$` prefix.

```tsx
<button className={classnames(button, { primary: isPrimary })}>Save</button>
```

## Selectors and themes

A leading pseudo-selector attaches to the current selector. Use `&` to position that selector explicitly or a plain selector to address descendants.

```tsx
const link = css({
    color: 'var(--color-accent)',
    ':hover': { textDecoration: 'underline' },
    '& > svg': { marginInlineStart: 4 },
    '@media (min-width: 768px)': { fontSize: 18 },
});

const theme = css({}).theme({ color: { accent: '#1456b7' } });
```

Apply the theme style to an ancestor to make its CSS variables available to descendants. Use `.global()` for rules such as a page reset. Lengths use pixels for nonzero numbers unless the property is unitless. Provide a string for other units.

See the [generated API reference](../api/trousers/) for signatures and types.
