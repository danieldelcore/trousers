import { FC, ReactNode, Fragment } from 'react';

import css from '@trousers/core';

const lightTheme = css('theme-light', {}).theme({
    backgroundColor: '#f3f3f3',
    hoverColor: '#dcdcdc',
    textColor: '#6f6f6f',
    borderColor: '#cacaca',
});

const darkTheme = css('theme-dark', {}).theme({
    backgroundColor: '#585858',
    hoverColor: '#484848',
    textColor: 'white',
    borderColor: '#333',
});

interface ButtonProps {
    children: ReactNode;
}

const buttonStyles = css('button', {
    backgroundColor: 'var(--background-color)',
    borderRadius: '6px',
    border: 'none',
    boxShadow: 'inset 0 -4px var(--border-color)',
    color: 'var(--text-color)',
    cursor: 'pointer',
    display: 'inline-block',
    fontFamily: 'sans-serif',
    fontSize: '20px',
    fontWeight: 'normal',
    letterSpacing: '1px',
    margin: '5px 10px',
    outline: 'none',
    padding: '10px 20px 14px 20px',
    textDecoration: 'none',
    transition: 'background-color 300ms, color 300ms',
    ':hover': {
        backgroundColor: 'var(--hover-color)',
    },
    ':active': {
        backgroundColor: 'var(--border-color)',
    },
});

const Button: FC<ButtonProps> = (props) => (
    <button css={buttonStyles}>{props.children}</button>
);

export const Default = () => (
    <span css={lightTheme}>
        <Button>Themed Button!</Button>
    </span>
);

export const SiblingThemes = () => (
    <Fragment>
        <span css={lightTheme}>
            <Button>Light Theme</Button>
        </span>
        <span css={darkTheme}>
            <Button>Dark Theme</Button>
        </span>
    </Fragment>
);

export const NestedThemes = () => (
    <span css={lightTheme}>
        <Button>Light Theme</Button>
        <span css={darkTheme}>
            <Button>Nested Dark Theme</Button>
        </span>
    </span>
);

export const NoThemeInContext = () => <Button>No theme OMG!</Button>;
