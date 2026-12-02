import * as CSS from 'csstype';

type CSSProperties = CSS.Properties<number | string>;
type CSSPropertiesWithFallbacks = {
    [K in keyof CSSProperties]?:
        | CSSProperties[K]
        | readonly NonNullable<CSSProperties[K]>[]
        | null;
};

type CSSPseudos = { [K in CSS.Pseudos]?: CSSObject };

interface CSSOthersObject {
    [key: string]:
        | string
        | number
        | null
        | undefined
        | CSSObject
        | readonly (string | number | null)[];
}

export interface CSSObject
    extends CSSPropertiesWithFallbacks,
        CSSPseudos,
        CSSOthersObject {}

export interface Definition {
    id: string;
    type: 'element' | 'modifier' | 'theme' | 'global';
    className: string;
    styles: CSSObject;
}

export type ThemeValue =
    | string
    | number
    | null
    | ThemeObject
    | readonly ThemeValue[];

export interface ThemeObject {
    [key: string]: ThemeValue;
}
