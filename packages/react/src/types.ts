import type { CollectorReturn, VariantSelection } from '@trousers/core';

/** Styling props accepted by Trousers JSX, including `$` modifier flags and variant choices. */
export type TrousersProps = {
    css?: CollectorReturn | false | null;
    className?: string;
    [selection: `$${string}`]: VariantSelection;
};
