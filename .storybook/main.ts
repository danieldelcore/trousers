import type { StorybookConfig } from '@storybook/react-vite';

export default {
    framework: '@storybook/react-vite',
    stories: ['../examples/*.stories.tsx'],
    typescript: { reactDocgen: false },
    core: { disableTelemetry: true },
} satisfies StorybookConfig;
