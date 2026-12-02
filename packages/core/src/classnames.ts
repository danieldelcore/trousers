import type { CompiledStyles } from './css';

/** Resolve a compiled style and its active modifiers into a className string. */
export default function classnames(
    styles: CompiledStyles | false | null | undefined,
    modifiers?: Readonly<Record<string, boolean | undefined>>,
): string {
    if (!styles) return '';
    if (!modifiers || styles.modifiers.length === 0)
        return styles.classes.join(' ');

    const classes = [...styles.classes];
    for (const [prop, className] of styles.modifiers) {
        // Compiled modifier names carry the prefix used by the JSX runtime.
        const name = prop.slice(1);
        if (
            Object.prototype.hasOwnProperty.call(modifiers, name) &&
            modifiers[name]
        ) {
            classes.push(className);
        }
    }
    return classes.join(' ');
}
