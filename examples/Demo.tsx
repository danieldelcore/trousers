import { useState } from 'react';
import { css, styled } from 'trousers';

const page = css('page', {
    display: 'grid',
    gap: 16,
    justifyItems: 'start',
}).global({
    body: { fontFamily: 'system-ui', padding: 32 },
});

const theme = css({}).theme({ color: { accent: '#1456b7' } });

const Button = styled.button(
    css('button', {
        backgroundColor: '#ecf2fa',
        color: '#202833',
        border: 0,
        borderRadius: 6,
        padding: '8px 16px',
        cursor: 'pointer',
        ':hover': { textDecoration: 'underline' },
        '@media (min-width: 768px)': { padding: '12px 20px' },
    }).modifier('active', {
        backgroundColor: 'var(--color-accent)',
        color: 'white',
    }),
);

export function Demo() {
    const [active, setActive] = useState(false);
    const [width, setWidth] = useState(160);

    return (
        <section css={theme}>
            <div css={page}>
                <h1>Trousers v4</h1>
                <Button
                    $active={active}
                    aria-pressed={active}
                    onClick={() => setActive(!active)}
                    style={{ width }}
                >
                    Toggle accent
                </Button>
                <label>
                    Button width
                    <input
                        type="range"
                        min="140"
                        max="300"
                        value={width}
                        onChange={(event) =>
                            setWidth(Number(event.currentTarget.value))
                        }
                    />
                </label>
            </div>
        </section>
    );
}
