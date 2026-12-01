import type { Meta } from '@storybook/react-vite';

import {
    GlobalStyles as GlobalStylesExample,
    GlobalStylesWithTheme as GlobalStylesWithThemeExample,
} from './dist/storybook/globals.js';

import './dist/storybook/globals.css';

export default { title: 'Globals' } satisfies Meta;

export const GlobalStyles = {
    name: 'Global styles',
    render: GlobalStylesExample,
};

export const GlobalStylesWithTheme = {
    name: 'Global styles with theme',
    render: GlobalStylesWithThemeExample,
};
