import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const packages = fileURLToPath(new URL('./packages/', import.meta.url));

export default defineConfig({
    resolve: {
        alias: Object.fromEntries(
            readdirSync(packages).map((name) => [
                name === 'trousers' ? name : `@trousers/${name}`,
                `${packages}${name}/src`,
            ]),
        ),
    },
    test: { globals: true },
});
