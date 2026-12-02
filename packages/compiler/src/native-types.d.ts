declare module '#trousers-native' {
    const native: {
        compile(
            file: string,
            source: string,
            loader?: string,
        ): string | null | undefined;
    };
    export default native;
}
