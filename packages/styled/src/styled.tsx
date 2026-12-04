import {
    ComponentPropsWithoutRef,
    ComponentRef,
    forwardRef,
    RefAttributes,
    ForwardRefExoticComponent,
    JSX,
} from 'react';
import jsx, { type TrousersProps } from '@trousers/react';
import type {
    Collector,
    CollectorReturn,
    VariantOptions,
} from '@trousers/core';

type Elements = keyof JSX.IntrinsicElements;
const domElements = [
    'a',
    'abbr',
    'address',
    'area',
    'article',
    'aside',
    'audio',
    'b',
    'base',
    'bdi',
    'bdo',
    'big',
    'blockquote',
    'body',
    'br',
    'button',
    'canvas',
    'caption',
    'cite',
    'code',
    'col',
    'colgroup',
    'data',
    'datalist',
    'dd',
    'del',
    'details',
    'dfn',
    'dialog',
    'div',
    'dl',
    'dt',
    'em',
    'embed',
    'fieldset',
    'figcaption',
    'figure',
    'footer',
    'form',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'head',
    'header',
    'hgroup',
    'hr',
    'html',
    'i',
    'iframe',
    'img',
    'input',
    'ins',
    'kbd',
    'keygen',
    'label',
    'legend',
    'li',
    'link',
    'main',
    'map',
    'mark',
    'menu',
    'menuitem',
    'meta',
    'meter',
    'nav',
    'noscript',
    'object',
    'ol',
    'optgroup',
    'option',
    'output',
    'p',
    'param',
    'picture',
    'pre',
    'progress',
    'q',
    'rp',
    'rt',
    'ruby',
    's',
    'samp',
    'script',
    'section',
    'select',
    'small',
    'source',
    'span',
    'strong',
    'style',
    'sub',
    'summary',
    'sup',
    'table',
    'tbody',
    'td',
    'textarea',
    'tfoot',
    'th',
    'thead',
    'time',
    'title',
    'tr',
    'track',
    'u',
    'ul',
    'var',
    'video',
    'wbr',
    'circle',
    'clipPath',
    'defs',
    'ellipse',
    'foreignObject',
    'g',
    'image',
    'line',
    'linearGradient',
    'marker',
    'mask',
    'path',
    'pattern',
    'polygon',
    'polyline',
    'radialGradient',
    'rect',
    'stop',
    'svg',
    'text',
    'tspan',
] as const satisfies readonly Elements[];

type StyledProps<Tag extends Elements, Variants extends VariantOptions> = Omit<
    ComponentPropsWithoutRef<Tag>,
    'css'
> &
    Omit<TrousersProps, 'css'> & {
        [Name in keyof Variants & string as `$${Name}`]?:
            | Variants[Name]
            | undefined;
    };

type CollectorHOC<Tag extends Elements> = <Variants extends VariantOptions>(
    css: CollectorReturn<Variants>,
) => ForwardRefExoticComponent<
    StyledProps<Tag, Variants> & RefAttributes<ComponentRef<Tag>>
>;

type ElementMap = {
    [Tag in (typeof domElements)[number]]: CollectorHOC<Tag>;
};

type Styled = ElementMap &
    (<Tag extends Elements>(tag: Tag) => CollectorHOC<Tag>);

const styledBase = (tag: Elements) => (css: ReturnType<Collector>) =>
    forwardRef<Element, Omit<TrousersProps, 'css'>>((props, ref) =>
        jsx(tag, { ...props, css, ref }),
    );

/**
 * Create a React component from an HTML or SVG element and compiled styles.
 * The component accepts the element's props and ref, plus `$` modifiers and
 * named variants inferred from the style definition.
 *
 * @example
 * const Button = styled.button(buttonStyles);
 */
const styled = Object.assign(
    styledBase,
    Object.fromEntries(domElements.map((tag) => [tag, styledBase(tag)])),
) as unknown as Styled;

export default styled;
