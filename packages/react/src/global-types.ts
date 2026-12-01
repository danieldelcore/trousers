import { TrousersProps } from './types';

declare module 'react' {
    interface DOMAttributes<T> extends TrousersProps {}
    namespace JSX {
        interface IntrinsicAttributes extends TrousersProps {}
    }
}

declare global {
    namespace JSX {
        interface IntrinsicAttributes extends TrousersProps {}
    }
}
