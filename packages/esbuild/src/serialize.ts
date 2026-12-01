import unitless from '@emotion/unitless';
import { hyphenate } from '@trousers/core';
import selectorParser from 'postcss-selector-parser';

export type StaticValue = string | number | null | StaticObject | StaticValue[];

export interface StaticObject {
    [key: string]: StaticValue;
}

function scopeSelector(selector: string, parent: string) {
    const parsedParent = selectorParser().astSync(parent);
    const parentNodes =
        parsedParent.nodes.length === 1 &&
        !parsedParent.nodes[0].nodes.some((node) => node.type === 'combinator')
            ? parsedParent.nodes[0].nodes
            : selectorParser().astSync(`:is(${parent})`).nodes[0].nodes;

    return selectorParser((selectors) => {
        selectors.each((child) => {
            let hasNesting = false;
            child.walkNesting((nesting) => {
                nesting.replaceWith(...parentNodes.map((node) => node.clone()));
                hasNesting = true;
            });
            if (hasNesting) return;

            const startsWithPseudo = child.first?.type === 'pseudo';
            const ancestors = parentNodes.map((node) => node.clone());
            if (!startsWithPseudo && child.first?.type !== 'combinator') {
                ancestors.push(selectorParser.combinator({ value: ' ' }));
            }
            for (const ancestor of ancestors.reverse()) child.prepend(ancestor);
        });
    }).processSync(selector, { lossless: false });
}

const declarationAtRule =
    /^@(?:font-face|font-palette-values|counter-style|property|page)(?:\s|$)/;
const keyframesAtRule = /^@(?:-\w+-)?keyframes\s/;
const scopedAtRule = /^@(?:media|supports|container|starting-style)(?:[\s(]|$)/;

export default function serialize(
    selector: string,
    styles: StaticObject,
    retain: () => void,
    declarationsOnly = false,
): string {
    let output = '';
    let declarations = '';

    const flush = () => {
        if (!declarations) return;
        if (!selector && !declarationsOnly) {
            throw new Error(
                'Global declarations need a selector such as ":root".',
            );
        }
        output += selector ? `${selector}{${declarations}}\n` : declarations;
        declarations = '';
    };

    for (const [key, value] of Object.entries(styles)) {
        if (value === null) continue;
        if (typeof value === 'object' && !Array.isArray(value)) {
            flush();
            // Keyframes, descriptors, and layer ordering can affect other style blocks.
            if (key.startsWith('@') && !scopedAtRule.test(key)) retain();
            if (declarationsOnly && !key.startsWith('@')) {
                throw new Error(`Expected declarations inside "${key}".`);
            }
            if (
                declarationAtRule.test(key) ||
                (declarationsOnly && key.startsWith('@'))
            ) {
                output += `${key}{${serialize('', value, retain, true)}}\n`;
            } else if (keyframesAtRule.test(key)) {
                output += `${key}{${serialize('', value, retain)}}\n`;
            } else if (key.startsWith('@')) {
                output += `${key}{${serialize(selector, value, retain)}}\n`;
            } else {
                output += serialize(
                    selector ? scopeSelector(key, selector) : key,
                    value,
                    retain,
                );
            }
            continue;
        }

        const property = hyphenate(key);
        const camelCase = property
            .replace(/^-ms-/, 'ms-')
            .replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
        const acceptsLength =
            !property.startsWith('--') &&
            !Object.prototype.hasOwnProperty.call(unitless, camelCase);
        const values = Array.isArray(value) ? value : [value];
        for (const fallback of values) {
            if (fallback === null) continue;
            if (typeof fallback === 'object') {
                throw new Error(
                    `Expected a string or number in the fallback list for "${key}".`,
                );
            }
            const needsUnit =
                acceptsLength && typeof fallback === 'number' && fallback !== 0;
            declarations += `${property}:${fallback}${needsUnit ? 'px' : ''};`;
        }
    }

    flush();
    return output;
}
