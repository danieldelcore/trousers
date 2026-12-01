/** @jsxImportSource react */
import { useState, type CSSProperties } from 'react';
import { classnames, css } from 'trousers';

const button = css('preview-button', {
    backgroundColor: '#ecf2fa',
    color: '#1b314f',
    border: '1px solid currentColor',
    borderRadius: 6,
    padding: '8px 16px',
    ':focus-visible': { outline: '3px solid #1456b7', outlineOffset: 3 },
})
    .modifier('primary', { backgroundColor: '#1456b7', color: 'white' })
    .modifier('muted', { backgroundColor: '#e1e4e8', color: '#424a53' });

export function ClassnamesAndModifierPrecedence() {
    const [primary, setPrimary] = useState(true);
    const [muted, setMuted] = useState(false);

    return (
        <>
            <fieldset>
                <legend>Button modifiers</legend>
                <label>
                    <input
                        type="checkbox"
                        checked={primary}
                        onChange={(event) =>
                            setPrimary(event.currentTarget.checked)
                        }
                    />
                    Primary
                </label>
                <label>
                    <input
                        type="checkbox"
                        checked={muted}
                        onChange={(event) =>
                            setMuted(event.currentTarget.checked)
                        }
                    />
                    Muted
                </label>
            </fieldset>
            <p>Enable both modifiers to see the later declaration win.</p>
            <button
                type="button"
                className={`${classnames(button, { primary, muted })} consumer-button`}
            >
                Preview button
            </button>
        </>
    );
}

const meter = css('meter', {
    width: 'min(100%, 400px)',
    minHeight: 20,
    backgroundColor: '#e1e4e8',
    borderRadius: 10,
    overflow: 'hidden',
    '::before': {
        content: '""',
        display: 'block',
        height: 20,
        width: 'var(--fill, 0%)',
        backgroundColor: '#1456b7',
    },
});

export function InlineVariablesAndPseudoElements() {
    const [progress, setProgress] = useState(40);
    const inlineStyle: CSSProperties & { '--fill': string } = {
        '--fill': `${progress}%`,
    };

    return (
        <>
            <label>
                Progress
                <input
                    type="range"
                    min="0"
                    max="100"
                    value={progress}
                    onChange={(event) =>
                        setProgress(event.currentTarget.valueAsNumber)
                    }
                />
            </label>
            <output> {progress}%</output>
            <div
                className={classnames(meter)}
                style={inlineStyle}
                role="progressbar"
                aria-label="Completion"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
            />
        </>
    );
}

const resizable = css('resizable-preview', {
    containerType: 'inline-size',
    width: 'min(100%, 440px)',
    minWidth: 190,
    maxWidth: '100%',
    resize: 'horizontal',
    overflow: 'auto',
    border: '1px solid #a2b1c6',
});

const tiles = css('tiles', {
    display: ['block', 'grid'],
    gridTemplateColumns: '1fr',
    gap: 8,
    padding: 12,
    '& > :is(h3, p)': { margin: 0, padding: 8, backgroundColor: '#ecf2fa' },
    '& > [data-example="a,b"]': { borderInlineStart: '4px solid #1456b7' },
    '@container (min-width: 320px)': {
        gridTemplateColumns: '1fr 1fr',
        '& > h3': { gridColumn: '1 / -1' },
    },
});

export function ContainerQueriesAndFallbacks() {
    return (
        <>
            <p>
                Drag the panel’s resize handle to switch between one and two
                columns.
            </p>
            <div className={classnames(resizable)}>
                <div className={classnames(tiles)}>
                    <h3>Resizable panel</h3>
                    <p data-example="a,b">An attribute value with a comma</p>
                    <p>A regular tile</p>
                </div>
            </div>
        </>
    );
}

const layerDefaults = css('layer-defaults', {
    '@layer trousers-story-defaults': {
        backgroundColor: '#ecf2fa',
        border: '1px solid #a2b1c6',
        color: '#1b314f',
        padding: 12,
    },
});

const layerOverride = css('layer-override', {
    '@layer trousers-story-overrides': {
        backgroundColor: '#1456b7',
        color: 'white',
    },
});

export function CascadeLayersAndClassOrder() {
    const [reverse, setReverse] = useState(false);
    const classes = [classnames(layerDefaults), classnames(layerOverride)];
    if (reverse) classes.reverse();

    return (
        <>
            <label>
                <input
                    type="checkbox"
                    checked={reverse}
                    onChange={(event) =>
                        setReverse(event.currentTarget.checked)
                    }
                />
                Reverse class names
            </label>
            <p className={classes.join(' ')}>
                The overrides layer wins in either order.
            </p>
        </>
    );
}
