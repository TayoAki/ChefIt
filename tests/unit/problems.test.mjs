/* What is taken out of an error before it is kept. */
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../src/server/problems.ts', import.meta.url), 'utf8').match(/export const clean = (.*);\n/)[1].replace('x: unknown', 'x'), clean = (0, eval)(src);
test('personal details do not reach a saved error', () => {
  for (const [a, b] of [['/x/jo%40example.com', '/x/[email]'], ['invalid input syntax for type numeric: "Jo Smith, 12 Oak St"', 'invalid input syntax for type numeric: [value]'], ['call 404-555-0199 now', 'call [number] now'], ['/bookings?email=jo', '/bookings'], ["Cannot read properties of undefined (reading 'name')", "Cannot read properties of undefined (reading 'name')"], ['column "foo" does not exist', 'column "foo" does not exist']]) assert.equal(clean(a), b);
});
test('long or hostile text is quick', () => { for (const x of ['a'.repeat(2e5), '1 '.repeat(1e5), 'a@'.repeat(1e5), ': "'.repeat(1e5)]) { const t = performance.now(); clean(x); assert.ok(performance.now() - t < 100); } });
