const { execFileSync } = require('node:child_process');
const { copyFileSync, mkdirSync } = require('node:fs');
const { join, resolve } = require('node:path');

const requested = process.argv[2] ?? process.env.CARGO_BUILD_TARGET;
const target =
    requested ??
    execFileSync('rustc', ['-vV'], { encoding: 'utf8' }).match(
        /^host: (\S+)$/m,
    )[1];
const arch = target.startsWith('aarch64-')
    ? 'arm64'
    : target.startsWith('x86_64-')
      ? 'x64'
      : undefined;
const environment = target.includes('-apple-darwin')
    ? ['darwin', 'libtrousers_node.dylib']
    : target.includes('-linux-gnu')
      ? ['linux', 'libtrousers_node.so', '-gnu']
      : target.includes('-linux-musl')
        ? ['linux', 'libtrousers_node.so', '-musl']
        : target.includes('-windows-msvc')
          ? ['win32', 'trousers_node.dll']
          : undefined;

if (!environment || !arch)
    throw new Error(`Unsupported Trousers native target: ${target}`);
const [platform, library, libc = ''] = environment;
const cargo = ['build', '--locked', '--release', '--package', 'trousers-node'];
if (requested) cargo.push('--target', target);
execFileSync('cargo', cargo, { stdio: 'inherit' });

const targetDir = resolve(process.env.CARGO_TARGET_DIR ?? 'target');
const output = 'packages/compiler/dist/native';
mkdirSync(output, { recursive: true });
copyFileSync(
    join(targetDir, requested ? target : '', 'release', library),
    join(output, `${platform}-${arch}${libc}.node`),
);
