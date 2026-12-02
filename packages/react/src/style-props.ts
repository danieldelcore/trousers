import { classnames } from '@trousers/core';

import { TrousersProps } from './types';

export default function styleProps<Props extends TrousersProps>(props: Props) {
    const { css, ...styled } = props;
    let modifiers: Record<string, boolean | undefined> | undefined;

    for (const key of Object.keys(styled)) {
        if (!key.startsWith('$')) continue;
        if (css) {
            modifiers ??= Object.create(null) as Record<
                string,
                boolean | undefined
            >;
            modifiers[key.slice(1)] = props[key as `$${string}`];
        }
        delete styled[key as keyof typeof styled];
    }

    const classes = classnames(css, modifiers);
    if (classes) {
        (styled as TrousersProps).className = props.className
            ? `${classes} ${props.className}`
            : classes;
    }

    return styled;
}
