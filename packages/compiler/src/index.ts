import native from '#trousers-native';

/** Source edits and extracted styles returned by the Rust compiler. */
export interface CompiledModule {
    imports: { start: number; end: number; replacement: string }[];
    styles: {
        start: number;
        end: number;
        value: string;
        marker: string;
        rules: { css: string; retain: boolean; start: number }[];
    }[];
}

interface Diagnostic {
    start: number;
    end: number;
    message: string;
}

/** Compiler diagnostic with the source range that triggered it. */
export class CompileError extends Error {
    constructor(readonly diagnostic: Diagnostic) {
        super(diagnostic.message);
    }
}

/** Create a lookup from source offsets to zero-based lines and columns. */
export function sourcePositions(source: string) {
    const starts = [0];
    for (const newline of source.matchAll(/\r\n|[\r\n\u2028\u2029]/g)) {
        starts.push(newline.index + newline[0].length);
    }
    return (offset: number) => {
        let low = 0;
        let high = starts.length;
        while (low + 1 < high) {
            const middle = Math.floor((low + high) / 2);
            if (starts[middle] > offset) high = middle;
            else low = middle;
        }
        return { line: low, character: offset - starts[low] };
    };
}

/** Compile one JavaScript or TypeScript module. Returns `undefined` when it has no Trousers imports. */
export function analyzeStyles(file: string, source: string, loader?: string) {
    const result = native.compile(file, source, loader);
    if (result == null) return;
    const compiled = JSON.parse(result) as
        | CompiledModule
        | { diagnostic: Diagnostic };
    if ('diagnostic' in compiled) throw new CompileError(compiled.diagnostic);

    return compiled;
}
