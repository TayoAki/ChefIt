/* The new money and allergy code must give the same answers as the prototype for the same booking. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { withState } from '../../src/core/state.js';
import * as M from '../../src/core/maths.js';
import * as F from '../../src/core/safety.js';
import { termLines } from '../../src/core/words.js';
import { setClock, cents, r2 } from '../../src/core/util.js';
import { AL, TAX } from '../../src/core/facts.js';

const T0 = new Date('2026-12-22T17:00:00Z'); setClock(() => T0);
const src = readFileSync(new URL('../../prototype/source/app.js', import.meta.url), 'utf8').split('\n'), end = src.findIndex((l, i) => i > src.findIndex(x => x.startsWith('function groceries')) && l === '}') + 1;
const el = new Proxy(function () {}, { get: (_, k) => k === Symbol.toPrimitive ? () => '' : el, apply: () => el, set: () => true });
class D extends Date { constructor(...a) { a.length ? super(...a) : super(T0); } }
const box = vm.createContext({ document: { querySelector: () => el, documentElement: el }, window: {}, location: { hash: '' }, localStorage: { getItem: () => null, setItem() {} }, Date: D, console, addEventListener() {} });
vm.runInContext(src.slice(0, end > 0 ? end : 175).join('\n') + '\nthis.P={S,calc,profit,risks,groceries,quote,owedBack,detect:typeof detect==="function"?detect:null};}', box);
const P = box.P, sample = JSON.parse(readFileSync(new URL('../../prototype/source/sample.json', import.meta.url), 'utf8'));
let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)], some = (a, p) => a.filter(() => rnd() < p), int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const RATE = [['2026-10-01', '2026-12-31', 1], ['2027-01-01', '2027-03-31', 2]].map(([from, to, i]) => ({ from, to, r: Object.fromEntries(Object.entries(TAX).map(([k, v]) => [k, v[i]])) }));
const plain = x => JSON.parse(JSON.stringify(x));
const make = i => { const prep = rnd() < .4, menus = Object.keys(sample.menus).filter(k => sample.menus[k].chefId === 'nia' && (sample.menus[k].service === 'prep') === prep);
  return { ...sample.jobs.dana, status: 'approved', signed: { name: 'x', at: '2026-12-20T10:00' }, service: prep ? 'prep' : 'dinner', guests: int(1, 40), meals: prep ? int(1, 10) : undefined, weeks: prep ? int(1, 8) : undefined, date: `2027-0${int(1, 1)}-${String(int(1, 28)).padStart(2, '0')}`, createdAt: '2026-12-' + int(10, 22) + 'T10:00', area: pick(Object.keys(TAX)), food: pick(['chef', 'host']), menuId: pick(menus), miles: int(0, 60), allergies: some(AL, .25), other: pick(['', 'mustard', 'kiwi and celery']),
    quote: { price: r2(rnd() * 200 + 10), min: int(0, 900), travel: int(0, 90), helper: pick([0, 160, 333.33]), rush: pick([0, 75]), discount: pick([0, 25, 99.99]), gmode: pick(['in', 'cost']), gest: r2(rnd() * 400), taxOn: rnd() < .8, rate: pick(['', '', 7.123]), depPct: pick([0, 20, 33, 40, 100]) },
    payments: some([{ kind: 'deposit', amt: 100, ok: true, method: 'Zelle' }, { kind: 'balance', amt: 50.5, ok: false, method: 'Check' }, { kind: 'tip', amt: 20, ok: true, method: 'Cash' }], .5) }; };

test('prices, profit, allergies and groceries match the prototype on 3,000 random bookings', () => {
  assert.ok(P.calc && P.risks && P.groceries);
  for (let i = 0; i < 3000; i++) {
    const j = make(i), d = { ...sample, jobs: { t: j } }; P.S.d = structuredClone(d); if ('tax' in P.S) P.S.tax = structuredClone(RATE);
    const a = plain({ c: P.calc({ id: 't', ...j }), p: P.profit({ id: 't', ...j }), r: P.risks({ id: 't', ...j }), g: P.groceries({ id: 't', ...j }), b: P.owedBack({ id: 't', ...j }, 'client') });
    const b = plain(withState({ d, tax: RATE, me: 'nia' }, () => { const x = { id: 't', ...j }; return { c: M.calc(x), p: M.profit(x), r: F.risks(x), g: F.groceries(x), b: M.owedBack(x, 'client') }; }));
    for (const k of ['sub', 'tax', 'total', ...(j.food === 'host' ? [] : ['dep']), 'paid', 'due', 'pend', 'tip']) assert.ok(Math.abs((a.c[k] ?? 0) - (b.c[k] ?? 0)) < .0101, `${k}: prototype ${a.c[k]}, now ${b.c[k]} for ${JSON.stringify(j)}`);
    // The prototype still counted the chef's grocery cost when the host buys the food.
    if (j.food !== 'host') { assert.ok(Math.abs(a.p.net - b.p.net) < .02, `net ${a.p.net} ${b.p.net}`); assert.ok(Math.abs(a.b - b.b) < .0101); }
    const key = x => [x.dish, x.a, x.ing].join('|').toLowerCase();
    assert.deepEqual(b.r.clash.map(key).sort(), a.r.clash.map(key).sort()); assert.deepEqual(b.r.may.map(x => x.k).sort(), a.r.may.map(x => x.k).sort());
    assert.deepEqual(b.g.map(x => [x.k, r2(x.q)]).sort(), a.g.map(x => [x.k, r2(x.q)]).sort());
  }
});
test('the total is always the sum of its lines, to the cent', () => {
  for (let i = 0; i < 2000; i++) { const j = make(i), c = withState({ d: { ...sample, jobs: { t: j } }, tax: RATE, me: 'nia' }, () => M.calc({ id: 't', ...j })); assert.equal(cents(c.sub) + cents(c.tax), cents(c.total)); assert.ok(cents(c.dep) <= cents(c.total) && c.dep >= 0); }
});
test('a sent quote does not move when the chef changes prices or the tax changes', () => {
  const j = { id: 't', ...sample.jobs.dana, status: 'quoted' }, d = { ...structuredClone(sample), jobs: { t: j } };
  const before = withState({ d, tax: RATE }, () => { const q = M.freeze(j); return { q, t: M.calc({ ...j, quote: q }), w: termLines({ ...j, quote: q }) }; });
  d.chefs.nia = { ...d.chefs.nia, min: 9999, depositPct: 90, cancelDays: 60, balanceDays: 30, travel: 500 };
  const after = withState({ d, tax: [{ ...RATE[0], r: Object.fromEntries(Object.keys(TAX).map(k => [k, 10])) }] }, () => { const y = { ...j, quote: before.q }; return { t: M.calc(y), w: termLines(y) }; });
  assert.deepEqual([after.t.total, after.t.dep, after.w], [before.t.total, before.t.dep, before.w]);
});
test('dates past the confirmed tax rates are flagged', () => { const j = { id: 't', ...sample.jobs.dana, date: '2027-06-01', quote: { ...sample.jobs.dana.quote, rate: '' } }; assert.ok(withState({ d: { ...sample, jobs: { t: j } }, tax: RATE }, () => M.calc(j).miss)); });
