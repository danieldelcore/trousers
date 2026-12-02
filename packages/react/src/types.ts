import type { CollectorReturn, VariantSelection } from '@trousers/core';

export type TrousersProps = {
    css?: CollectorReturn | false | null;
    className?: string;
    [selection: `$${string}`]: VariantSelection;
};
