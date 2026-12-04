/** Convert a camel-cased property to CSS syntax, preserving custom properties. */
function hyphenate(property: string) {
    if (property.startsWith('--')) return property;

    return property
        .replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
        .replace(/^ms-/, '-ms-');
}

export default hyphenate;
