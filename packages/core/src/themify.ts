import { ThemeObject, ThemeValue } from './types';
import hyphenate from './hyphenate';

/** Flatten nested theme tokens into a map of CSS custom properties. */
function themify(
    theme: ThemeObject | readonly ThemeValue[],
    prefix = '',
): Record<string, string | number> {
    return Object.entries(theme).reduce<Record<string, string | number>>(
        (accum, [key, value]) => {
            if (value === null) return accum;
            if (typeof value === 'object') {
                return {
                    ...accum,
                    ...themify(value, prefix + hyphenate(key) + '-'),
                };
            }

            accum[`--${prefix}${hyphenate(key)}`] = value;

            return accum;
        },
        {},
    );
}

export default themify;
