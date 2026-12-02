import { classnames, type VariantSelection } from '@trousers/core';

import { TrousersProps } from './types';

export default function styleProps<Props extends TrousersProps>(props: Props) {
    const { css, ...styled } = props;
    let selections: Record<string, VariantSelection> | undefined;

    for (const key of Object.keys(styled)) {
        if (!key.startsWith('$')) continue;
        if (css) {
            selections ??= Object.create(null) as Record<
                string,
                VariantSelection
            >;
            selections[key.slice(1)] = props[key as `$${string}`];
        }
        delete styled[key as keyof typeof styled];
    }

    const classes = classnames(css, selections);
    if (classes) {
        (styled as TrousersProps).className = props.className
            ? `${classes} ${props.className}`
            : classes;
    }

    return styled;
}
