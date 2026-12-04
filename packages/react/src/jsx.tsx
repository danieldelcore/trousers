import './global-types';
import { createElement, ElementType, ReactNode } from 'react';

import styleProps from './style-props';
import { TrousersProps } from './types';

/** Classic React JSX factory that resolves the `css` and `$` selection props before creating an element. */
export default function jsx<Props extends TrousersProps>(
    type: ElementType,
    props: Props | null,
    ...children: ReactNode[]
) {
    const resolved = props && 'css' in props ? styleProps(props) : props;
    return createElement(type, resolved, ...children);
}
