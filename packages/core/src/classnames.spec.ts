import type { CompiledStyles } from './css';
import classnames from './classnames';

const button = {
    classes: ['button', 'theme'],
    modifiers: [
        ['$primary', 'primary'],
        ['$disabled', 'disabled'],
        ['$constructor', 'constructor-modifier'],
    ],
} satisfies CompiledStyles;

describe('classnames', () => {
    it('returns both base and theme classes when modifiers are absent or off', () => {
        expect(classnames(button)).toBe('button theme');
        expect(
            classnames(button, { primary: false, disabled: undefined }),
        ).toBe('button theme');
    });

    it('uses declaration order and leaves the compiled styles reusable', () => {
        expect(
            classnames(button, {
                disabled: true,
                primary: true,
                unrelated: true,
            }),
        ).toBe('button theme primary disabled');
        expect(classnames(button, { disabled: true })).toBe(
            'button theme disabled',
        );
        expect(classnames(button)).toBe('button theme');
    });

    it('requires modifier flags to be own properties', () => {
        const inherited = Object.create({ disabled: true }) as Record<
            string,
            boolean
        >;
        expect(classnames(button, inherited)).toBe('button theme');
        expect(classnames(button, { constructor: true })).toBe(
            'button theme constructor-modifier',
        );
    });

    it('returns an empty string for conditional styles and global-only styles', () => {
        expect(classnames(false, { primary: true })).toBe('');
        expect(classnames(null)).toBe('');
        expect(classnames(undefined)).toBe('');
        expect(classnames({ classes: [], modifiers: [] })).toBe('');
    });

    it('resolves active modifiers even when there is no base class', () => {
        const styles: CompiledStyles = {
            classes: [],
            modifiers: [['$active', 'active']],
        };
        expect(classnames(styles, { active: true })).toBe('active');
    });
});
