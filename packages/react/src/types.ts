import { CollectorReturn } from '@trousers/core';

export type TrousersProps = {
    css?: CollectorReturn | false | null;
    className?: string;
    [modifier: `$${string}`]: boolean | undefined;
};
