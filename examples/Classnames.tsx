/** @jsxImportSource react */
import { useState } from 'react';
import { classnames, css } from 'trousers';

const base = css('badge', {
    display: 'inline-block',
    padding: '6px 10px',
    border: '1px solid currentColor',
    borderRadius: 6,
    color: '#21415f',
}).modifier('selected', {
    backgroundColor: '#21415f',
    color: 'white',
});

const compact = css('compact', {
    marginInlineStart: 8,
    fontSize: '0.875rem',
});

export function ComposingStyleBlocks() {
    const [selected, setSelected] = useState(false);
    const [dense, setDense] = useState(true);
    const classes = [
        'consumer-badge',
        classnames(base, { selected }),
        classnames(dense && compact),
    ]
        .filter(Boolean)
        .join(' ');

    return (
        <>
            <label>
                <input
                    type="checkbox"
                    checked={selected}
                    onChange={(event) =>
                        setSelected(event.currentTarget.checked)
                    }
                />
                Selected
            </label>{' '}
            <label>
                <input
                    type="checkbox"
                    checked={dense}
                    onChange={(event) => setDense(event.currentTarget.checked)}
                />
                Compact
            </label>
            <p>
                <span className={classes}>Preview badge</span>
            </p>
            <code>{classes}</code>
        </>
    );
}

const light = css({}).theme({ text: '#1b314f', surface: '#ecf2fa' });
const dark = css({}).theme({ text: '#f2f6fb', surface: '#233b55' });
const themed = css('themed-card', {
    color: 'var(--text)',
    backgroundColor: 'var(--surface)',
    padding: 16,
    borderRadius: 6,
});

export function ComposingThemes() {
    const [night, setNight] = useState(false);
    return (
        <>
            <label>
                <input
                    type="checkbox"
                    checked={night}
                    onChange={(event) => setNight(event.currentTarget.checked)}
                />
                Dark theme
            </label>
            <section className={classnames(night ? dark : light)}>
                <p className={classnames(themed)}>
                    Theme values inherit through ordinary HTML elements.
                </p>
            </section>
        </>
    );
}
