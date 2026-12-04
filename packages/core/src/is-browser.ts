/** Check whether the current environment provides a browser document. */
export default function isBrowser() {
    return !!(
        typeof window !== 'undefined' &&
        window.document &&
        window.document.createElement
    );
}
