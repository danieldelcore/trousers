import './global-types';
import { jsxDEV as reactJsxDEV } from 'react/jsx-dev-runtime';
import { ElementType, Key, ReactElement } from 'react';

import styleProps from './style-props';
import { TrousersProps } from './types';

export { Fragment } from 'react';
export type { JSX } from 'react/jsx-dev-runtime';

/** Development JSX runtime that resolves Trousers props and forwards React's debugging metadata. */
export function jsxDEV(
    type: ElementType,
    props: TrousersProps,
    key: Key | undefined,
    isStaticChildren: boolean,
    source: Parameters<typeof reactJsxDEV>[4],
    self: unknown,
): ReactElement {
    return reactJsxDEV(
        type,
        'css' in props ? styleProps(props) : props,
        key,
        isStaticChildren,
        source,
        self,
    );
}
