import { useState } from 'react';
import { classnames, css, styled } from 'trousers';

const buttonStyles = css({ backgroundColor: 'white' }).modifier('active', {
    backgroundColor: 'navy',
});
const labelStyles = css({ fontWeight: 600 }).variant('inset', {
    s: { padding: 4 },
    m: { padding: 8 },
});
const Label = styled.span(labelStyles);

export function Consumer() {
    const [active, setActive] = useState(false);
    return (
        <button
            css={buttonStyles}
            $active={active}
            onClick={() => setActive((value) => !value)}
            style={{ width: active ? 160 : 80 }}
        >
            <Label $inset={active ? 'm' : 's'}>Toggle</Label>
        </button>
    );
}

export function checkVariantTypes() {
    classnames(labelStyles, { inset: 's' });
    // @ts-expect-error A declared variant only accepts its choices.
    classnames(labelStyles, { inset: 'xl' });
    // @ts-expect-error A styled element infers its $ variant prop.
    return <Label $inset="xl" />;
}
