const { join } = require('node:path');

const libc =
    process.platform === 'linux'
        ? process.report.getReport().header.glibcVersionRuntime
            ? '-gnu'
            : '-musl'
        : '';
const platform = `${process.platform}-${process.arch}${libc}`;
const binary = join(__dirname, 'dist', 'native', `${platform}.node`);

try {
    module.exports = require(binary);
} catch (error) {
    throw new Error(
        `Could not load the Trousers Rust compiler for ${platform}. Build it from a Trousers checkout with yarn build:native.`,
        { cause: error },
    );
}
