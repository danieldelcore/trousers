import { renderToStaticMarkup } from 'react-dom/server';

import type { CollectorReturn } from '@trousers/core';
import jsx from './jsx';

const styles = {
    classes: ['base', 'theme'],
    modifiers: [['$primary', 'primary']],
} as unknown as CollectorReturn;

describe('classic JSX factory', () => {
    it('preserves the inline style and className and strips modifier props', () => {
        const element = jsx(
            'div',
            {
                css: styles,
                className: 'external',
                $primary: true,
                style: { width: 24 },
            },
            'Buy',
        );

        expect(renderToStaticMarkup(element)).toBe(
            '<div class="base theme primary external" style="width:24px">Buy</div>',
        );
    });

    it('accepts absent conditional styles', () => {
        expect(
            renderToStaticMarkup(
                jsx('div', { css: false, className: 'external' }),
            ),
        ).toBe('<div class="external"></div>');
    });
});
