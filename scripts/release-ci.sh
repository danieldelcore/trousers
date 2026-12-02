#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${NODE_AUTH_TOKEN:-}" ]]; then
    echo '::error::Set the NPM_TOKEN Actions secret before publishing to npm.'
    exit 1
fi

export NPM_CONFIG_USERCONFIG
NPM_CONFIG_USERCONFIG=$(mktemp)
trap 'rm -f "$NPM_CONFIG_USERCONFIG"' EXIT
printf '%s\n' '//registry.npmjs.org/:_authToken=${NODE_AUTH_TOKEN}' > "$NPM_CONFIG_USERCONFIG"

if ! npm whoami --registry https://registry.npmjs.org >/dev/null; then
    echo '::error::npm authentication failed. Check whether the NPM_TOKEN Actions secret is valid.'
    exit 1
fi

yarn release
