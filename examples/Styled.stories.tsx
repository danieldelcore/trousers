import type { Meta } from '@storybook/react-vite';

import logoUrl from '../assets/trousers-logo.png?url';

import {
    ElementsAndModifiers as ElementsAndModifiersExample,
    ModifiersAndState as ModifiersAndStateExample,
    MediaQueries as MediaQueriesExample,
    KeyframeAnimations as KeyframeAnimationsExample,
} from './dist/storybook/styled.js';

import './dist/storybook/styled.css';

export default { title: 'Styled' } satisfies Meta;

export const ElementsAndModifiers = {
    name: 'Elements and modifiers',
    render: ElementsAndModifiersExample,
};

export const ModifiersAndState = {
    name: 'Modifiers and state',
    render: ModifiersAndStateExample,
};

export const MediaQueries = {
    name: 'Media queries',
    render: MediaQueriesExample,
};

export const KeyframeAnimations = {
    name: 'Keyframe animations',
    args: { logoUrl },
    render: KeyframeAnimationsExample,
};
