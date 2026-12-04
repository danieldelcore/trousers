import './global-types';
import { jsx as reactJsx, jsxs as reactJsxs } from 'react/jsx-runtime';
import { ElementType, Key, ReactElement } from 'react';

import styleProps from './style-props';
import { TrousersProps } from './types';

export { Fragment } from 'react';
export type { JSX } from 'react/jsx-runtime';

/** Create an element through the automatic JSX runtime and resolve its Trousers props. */
export function jsx(
    type: ElementType,
    props: TrousersProps,
    key?: Key,
): ReactElement {
    return reactJsx(type, 'css' in props ? styleProps(props) : props, key);
}

/** Create an element with static children through the automatic Trousers JSX runtime. */
export function jsxs(
    type: ElementType,
    props: TrousersProps,
    key?: Key,
): ReactElement {
    return reactJsxs(type, 'css' in props ? styleProps(props) : props, key);
}
