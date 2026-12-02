import type { Meta } from '@storybook/react-vite';

import {
    ClassnamesAndModifierPrecedence as ClassnamesExample,
    InlineVariablesAndPseudoElements as InlineVariablesExample,
    ContainerQueriesAndFallbacks as ContainerQueriesExample,
    CascadeLayersAndClassOrder as CascadeLayersExample,
} from './dist/storybook/edge-cases.js';

import './dist/storybook/edge-cases.css';

export default { title: 'Edge cases' } satisfies Meta;

export const ClassnamesAndModifierPrecedence = { render: ClassnamesExample };
export const InlineVariablesAndPseudoElements = {
    render: InlineVariablesExample,
};
export const ContainerQueriesAndFallbacks = { render: ContainerQueriesExample };
export const CascadeLayersAndClassOrder = { render: CascadeLayersExample };
