#!/bin/bash
# Build, start a test copy with stand-ins for outside services, and run everything.
set -e; cd "$(dirname "$0")/.."; ADAPTER=node npx astro build >/tmp/ladle-build.log 2>&1 || { tail -40 /tmp/ladle-build.log; exit 1; }
tests/up.sh; E="node --env-file=.env --env-file=tests/test.env"; export BASE=http://localhost:4322
$E --test tests/unit/*.test.mjs tests/server/*.test.mjs; $E --test tests/e2e/journey.test.mjs; $E --test tests/e2e/baker.test.mjs; $E tests/e2e/screens.mjs dark; $E tests/e2e/screens.mjs light
