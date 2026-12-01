import css from '@trousers/core';

export const GlobalStyles = () => {
    const globals = css('global-reset', {}).global({
        '[data-global-story="plain"] *': {
            color: '#f95b5b',
        },
    });

    const styles = css('block', {
        backgroundColor: '#eaf2fd',
        color: 'blue',
        padding: '20px',
        border: 'none',
        borderRadius: '6px',
        letterSpacing: '1px',
        fontFamily: 'sans-serif',
        textAlign: 'center',
    });

    const TextBlock = () => (
        <div css={globals} data-global-story="plain">
            <div css={styles}>
                <h2>Global Styles!</h2>
                <p className="some-class">I should be red!</p>
            </div>
        </div>
    );

    return <TextBlock />;
};

export const GlobalStylesWithTheme = () => {
    const globals = css('themed-reset', {})
        .global({
            '[data-global-story="theme"] *': {
                color: 'var(--color)',
            },
        })
        .theme({
            color: '#ff5d9e',
        });

    const styles = css('block', {
        backgroundColor: '#eaf2fd',
        color: 'blue',
        padding: '20px',
        border: 'none',
        borderRadius: '6px',
        letterSpacing: '1px',
        fontFamily: 'sans-serif',
        textAlign: 'center',
    });

    const TextBlock = () => (
        <div css={globals} data-global-story="theme">
            <div css={styles}>
                <h2>Global Styles!</h2>
                <p className="some-class">I should use the theme color!</p>
            </div>
        </div>
    );

    return <TextBlock />;
};
