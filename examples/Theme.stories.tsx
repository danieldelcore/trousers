import type { Meta } from '@storybook/react-vite';

import {
    Default as DefaultExample,
    SiblingThemes as SiblingThemesExample,
    NestedThemes as NestedThemesExample,
    NoThemeInContext as NoThemeInContextExample,
} from './dist/storybook/theme.js';

import './dist/storybook/theme.css';

export default { title: 'Theme' } satisfies Meta;

export const Default = { name: 'Default', render: DefaultExample };

export const SiblingThemes = {
    name: 'Sibling themes',
    render: SiblingThemesExample,
};

export const NestedThemes = {
    name: 'Nested themes',
    render: NestedThemesExample,
};

export const NoThemeInContext = {
    name: 'No theme in context',
    render: NoThemeInContextExample,
};
