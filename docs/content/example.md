```tsx
const box = css({ minHeight: 20 })
    .variant('inset', {
        s: { padding: 4 },
        m: { padding: 8 },
        l: { padding: 16 },
    });

const Box = styled.div(box);

<Box $inset="m">Room to breathe.</Box>
```
