import { encode } from '@jridgewell/sourcemap-codec';
import { analyzeStyles, sourcePositions } from '@trousers/compiler';
import MagicString from 'magic-string';

export const usagePrefix = 'trousers:usage/';
export const stylesheetImport = 'trousers:stylesheet';

export interface RenderOptions {
    emitCss: boolean;
    sourceMap?: boolean;
    analyze?: boolean;
    live?: ReadonlySet<string>;
}

export default function compile(file: string, source: string, loader?: string) {
    const compiled = analyzeStyles(file, source, loader);
    if (!compiled) return;

    const position = sourcePositions(source);
    const edits = new MagicString(source);
    for (const { start, end, replacement } of compiled.imports) {
        edits.overwrite(start, end, replacement);
    }
    return {
        render({ emitCss, sourceMap, analyze, live }: RenderOptions) {
            const output = edits.clone();
            const css: string[] = [];
            const origins: { line: number; character: number }[] = [];
            for (const style of compiled.styles) {
                let value = `(${style.value})`;
                if (
                    analyze &&
                    style.rules.some((rule) => rule.css && !rule.retain)
                ) {
                    let binding = `__trousers_style_${style.start}`;
                    while (source.includes(binding)) binding += '_';
                    output.append(
                        `\nimport ${binding} from ${JSON.stringify(
                            style.marker,
                        )};\n`,
                    );
                    value = binding;
                }
                output.overwrite(style.start, style.end, value);
                if (emitCss) {
                    const keepScoped =
                        !analyze && (!live || live.has(style.marker));
                    for (const rule of style.rules) {
                        if (!rule.css || (!rule.retain && !keepScoped))
                            continue;
                        css.push(rule.css);
                        const origin = position(rule.start);
                        for (
                            let index = rule.css.indexOf('\n');
                            index !== -1;
                            index = rule.css.indexOf('\n', index + 1)
                        ) {
                            origins.push(origin);
                        }
                    }
                }
            }

            // Append after the application imports to preserve stylesheet dependency order.
            let stylesheet = css.join('');
            if (stylesheet && sourceMap) {
                const map = {
                    version: 3,
                    sources: [file],
                    sourcesContent: [source],
                    names: [],
                    mappings: encode(
                        origins.map(({ line, character }) => [
                            [0, 0, line, character],
                        ]),
                    ),
                };
                stylesheet += `/*# sourceMappingURL=data:application/json;base64,${Buffer.from(
                    JSON.stringify(map),
                ).toString('base64')} */\n`;
            }
            if (stylesheet)
                output.append(
                    `\nimport ${JSON.stringify(stylesheetImport)};\n`,
                );
            if (sourceMap) {
                const map = output.generateMap({
                    source: file,
                    includeContent: true,
                    hires: 'boundary',
                });
                output.append(`\n//# sourceMappingURL=${map.toUrl()}`);
            }
            return { contents: output.toString(), css: stylesheet, origins };
        },
    };
}
