#!/bin/bash
# Starts the stand-ins and a test copy of the built app on port 4322. Needs: npm run db, and a build made with ADAPTER=node.
cd "$(dirname "$0")/.." && D=${TMPDIR:-/tmp}/ladle-test && mkdir -p "$D"
docker inspect ladle-stripe-mock >/dev/null 2>&1 || docker run -d --rm --name ladle-stripe-mock -p 12111:12111 stripe/stripe-mock >/dev/null
for p in fakes app; do [ -f "$D/$p.pid" ] && kill "$(cat "$D/$p.pid")" 2>/dev/null; done; sleep .3
nohup node tests/fakes.mjs >"$D/fakes.log" 2>&1 & echo $! >"$D/fakes.pid"
set -a; . ./.env; . tests/test.env; set +a # beats anything already set, so no test call can reach a real service
nohup node dist/server/entry.mjs >"$D/app.log" 2>&1 & echo $! >"$D/app.pid"
for i in $(seq 60); do curl -sf localhost:4322/terms >/dev/null && curl -sf localhost:4400/__log >/dev/null && echo "test app up" && exit 0; sleep .1; done; tail "$D"/*.log; exit 1
