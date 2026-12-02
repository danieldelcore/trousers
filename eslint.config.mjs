import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
    { ignores: ['**/dist/**', 'storybook-static/**', 'coverage/**'] },
    {
        files: ['**/*.{js,cjs,mjs,ts,mts,tsx}'],
        languageOptions: { parser: tseslint.parser },
        plugins: {
            '@typescript-eslint': tseslint.plugin,
            'react-hooks': reactHooks,
        },
        rules: {
            'no-debugger': 'error',
            'no-duplicate-imports': [
                'error',
                { allowSeparateTypeImports: true },
            ],
            'no-unreachable': 'error',
            '@typescript-eslint/no-unused-vars': [
                'error',
                {
                    argsIgnorePattern: '^_',
                    varsIgnorePattern: '^_',
                    ignoreRestSiblings: true,
                },
            ],
            'react-hooks/rules-of-hooks': 'error',
            'react-hooks/exhaustive-deps': 'error',
        },
    },
];
