import type { CompiledStyles, VariantOptions, VariantSelection } from './css';

type VariantSelections<Styles> = Styles extends CompiledStyles<infer Variants>
    ? { [Name in keyof Variants]?: Variants[Name] | undefined }
    : never;

/**
 * Resolve compiled styles and active selections into a string for `className`.
 * Use selection keys without the `$` prefix. Boolean modifiers activate on
 * `true`, and named variants activate when the value matches a choice.
 *
 * @example
 * classnames(button, { primary: true, size: 'm' });
 */
export default function classnames<
    Styles extends CompiledStyles<VariantOptions>,
>(
    styles: Styles | false | null | undefined,
    selections?: Readonly<Record<string, VariantSelection>> &
        VariantSelections<Styles>,
): string {
    if (!styles) return '';
    if (!selections || (!styles.modifiers.length && !styles.variants?.length))
        return styles.classes.join(' ');

    const classes = [...styles.classes];
    const values: Readonly<Record<string, VariantSelection>> = selections;
    const selected = (name: string) =>
        Object.prototype.hasOwnProperty.call(values, name)
            ? values[name]
            : undefined;
    for (const [prop, className] of styles.modifiers) {
        // Compiled modifier names carry the prefix used by the JSX runtime.
        if (selected(prop.slice(1)) === true) classes.push(className);
    }
    for (const [prop, choice, className] of styles.variants ?? []) {
        if (selected(prop.slice(1)) === choice) classes.push(className);
    }
    return classes.join(' ');
}
