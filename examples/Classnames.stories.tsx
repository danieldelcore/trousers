import type { Meta } from '@storybook/react-vite';

import {
    ComposingStyleBlocks as BlocksExample,
    ComposingThemes as ThemesExample,
} from './dist/storybook/classnames.js';
import './dist/storybook/classnames.css';

export default { title: 'Classnames' } satisfies Meta;

export const ComposingStyleBlocks = {
    name: 'Composing style blocks',
    render: BlocksExample,
};
export const ComposingThemes = {
    name: 'Composing themes',
    render: ThemesExample,
};
