import { TrousersProps } from './types';

declare module 'react' {
    // Match the type parameter in React’s declaration.
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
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
