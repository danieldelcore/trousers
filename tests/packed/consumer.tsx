import { useState } from 'react';
import { classnames, css, styled } from 'trousers';

const buttonStyles = css({ backgroundColor: 'white' }).modifier('active', {
    backgroundColor: 'navy',
});
const labelStyles = css({ fontWeight: 600 });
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
            <Label className={classnames(labelStyles)}>Toggle</Label>
        </button>
    );
}
