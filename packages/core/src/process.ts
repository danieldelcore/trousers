import namespace from './namespace';
import hyphenate from './hyphenate';
import prefix from './prefix';
import { CSSObject } from './types';

type ProcessedRuleSet = Record<string, string>;

function stringify(styles: CSSObject): string {
    return Object.entries(styles).reduce((accum, [key, properties]) => {
        if (properties == null) return accum;
        if (Array.isArray(properties)) {
            return (
                accum +
                properties
                    .map((value) => prefix(hyphenate(key), String(value)))
                    .join('')
            );
        }
        if (typeof properties === 'object') {
            return `${accum}${key}{${stringify(properties as CSSObject)}}`;
        }

        return accum + prefix(hyphenate(key), String(properties));
    }, '');
}

/** Serialise a style object into a map of selectors and CSS declaration strings. */
function process(id: string, styles: CSSObject) {
    return Object.entries(namespace(id, styles)).reduce<ProcessedRuleSet>(
        (accum, [key, value]) => {
            accum[key] = stringify(value);
            return accum;
        },
        {},
    );
}

export default process;
