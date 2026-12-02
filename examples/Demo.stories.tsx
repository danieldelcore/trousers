import type { Meta, StoryObj } from '@storybook/react-vite';

import { Demo } from './dist/storybook/demo.js';
import './dist/storybook/demo.css';

const meta = {
    title: 'Basic/Static styles',
    // Preserve links shared before the story moved under Basic.
    id: 'trousers-static-styles',
    component: Demo,
} satisfies Meta<typeof Demo>;

export default meta;

export const Interactive: StoryObj<typeof meta> = {};
