import type { Meta } from '@storybook/react-vite';

import {
    ManyOfTheSameNodes as ManyOfTheSameNodesExample,
    ManyNodesWithDifferentNodes as ManyNodesWithDifferentNodesExample,
} from './dist/storybook/performance.js';

import './dist/storybook/performance.css';

export default { title: 'Performance' } satisfies Meta;

export const ManyOfTheSameNodes = {
    name: 'Many of the same nodes',
    render: ManyOfTheSameNodesExample,
};

export const ManyNodesWithDifferentNodes = {
    name: 'Many nodes with different nodes',
    render: ManyNodesWithDifferentNodesExample,
};
