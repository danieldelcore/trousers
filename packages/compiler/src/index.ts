import native from '#trousers-native';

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

export class CompileError extends Error {
    constructor(readonly diagnostic: Diagnostic) {
        super(diagnostic.message);
    }
}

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

export function analyzeStyles(file: string, source: string, loader?: string) {
    const result = native.compile(file, source, loader);
    if (result == null) return;
    const compiled = JSON.parse(result) as
        | CompiledModule
        | { diagnostic: Diagnostic };
    if ('diagnostic' in compiled) throw new CompileError(compiled.diagnostic);

    return compiled;
}
