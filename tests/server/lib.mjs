/* Talks to the running app the way a browser does, as real signed-in people. Each run uses new people, so nothing is wiped. */
import postgres from 'postgres';
import { randomUUID, createHash } from 'node:crypto';
import { today, addD } from '../../src/core/util.js';
export const BASE = process.env.BASE || 'http://localhost:4322', HOST = new URL(BASE).host, FAKES = 'http://127.0.0.1:4400';
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL || '')) throw Error('Tests only run against a local database.');
export const sql = postgres(process.env.DATABASE_URL, { max: 4, onnotice() {}, types: { date: { to: 1082, from: [1082], serialize: x => x, parse: x => x } } });
export const tag = randomUUID().slice(0, 6), inDays = k => addD(today(), k), uid = randomUUID;
export { today, addD };
export const hash = x => createHash('sha256').update(x).digest('hex');
const mark = hash(HOST).slice(0, 6); export const COOKIE = 'ladle_' + mark, ASK = 'ladle_ask_' + mark, BROWSER = 'b'.repeat(43);
/** Put a known code in the database, as if it had been emailed to someone using this browser. */
export const giveCode = (email, code, mins = 10, browser = BROWSER) => sql`insert into auth.codes (email, ask, hash, expires_at) values (${email}, ${hash(browser)}, ${hash(email + ':' + code)}, now() + ${mins} * interval '1 minute') on conflict (email, ask) do update set hash = excluded.hash, tries = 0, sent_at = now(), expires_at = excluded.expires_at`;
/** Past the app: ask the database the way the server does for this person, so only its own privacy rules decide. 'table?column=eq.value' */
export const door = id => async (q, { method = 'GET', body } = {}) => {
  const [t, qs = ''] = q.split('?'), p = [...new URLSearchParams(qs)], x = body ? JSON.parse(body) : null, cols = p.find(a => a[0] === 'select')?.[1].split(',') || ['*'], role = id ? 'authenticated' : 'anon';
  try { return { status: 200, body: await sql.begin(async tx => {
    await tx`select set_config('role', ${role}, true), set_config('request.jwt.claims', ${JSON.stringify({ sub: id || undefined, role })}, true)`;
    const w = p.filter(a => a[0] !== 'select').reduce((q, [k, v]) => tx`${q} and ${tx(k)}::text = ${v.replace(/^eq\./, '')}`, tx``), what = cols[0] === '*' ? tx`*` : tx(cols);
    if (method === 'POST') return [...await tx`insert into ${tx(t)} ${tx(x)} returning *`]; if (method === 'PATCH') return [...await tx`update ${tx(t)} set ${tx(x)} where true ${w} returning *`];
    return [...method === 'DELETE' ? await tx`delete from ${tx(t)} where true ${w} returning *` : await tx`select ${what} from ${tx(t)} where true ${w}`];
  }) }; } catch (e) { if (e.code !== '42501') throw e; return { status: 403, body: { message: e.message } }; } // Any other error means the test itself is wrong.
};
/** A signed-in person: the code goes through the app's own sign-in, and the cookies are the app's own. */
export async function person(name, email = `${name}-${tag}@example.com`) {
  await giveCode(email, '246810');
  const jar = new Map([[ASK, BROWSER]]), save = r => { for (const c of r.headers.getSetCookie()) { const [a, b] = c.split(';')[0].split(/=(.*)/s); b ? jar.set(a, b) : jar.delete(a); } return r; };
  const go = async (path, o = {}) => save(await fetch((o.base || BASE) + path, { redirect: 'manual', ...o, headers: { origin: o.base || BASE, cookie: [...jar].map(x => x.join('=')).join('; '), ...o.headers } }));
  const r = await go('/api/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, code: '246810' }) }); if (r.status >= 400 || !jar.has(COOKIE)) throw Error('Sign-in failed ' + r.status + ' ' + (await r.text()).slice(0, 200));
  const act = async (action, args = {}, path = '/') => { const x = await go('/api/do', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, args, path }) }); return { status: x.status, ...(await x.json().catch(() => ({}))) }; };
  const page = async path => (await go('/api/page?path=' + encodeURIComponent(path))).json();
  const [u] = await sql`select id from auth.users where email = ${email}`;
  return { id: u.id, email, go, act, page, rest: door(u.id), jar };
}
export const ok = r => { if (r.error || r.status >= 400) throw Error(`${r.status} ${r.error}`); return r; };
export const CHEF = { name: '', tag: 'Test food', areas: 'Atlanta', bio: '', services: ['dinner', 'prep'], cuisines: ['Southern'], color: 'leaf', from: 100, min: 500, prepFrom: 20, prepMin: 200, travel: 30, rushFee: 75, rushHours: 48, depositPct: 40, balanceDays: 2, cancelDays: 7, target: 50, mileCost: .7, pay: 'Zelle me', payLink: '', phone: '', smsOk: false, blocked: [], mins: { shop: 60, prep: 60, drive: 30, cook: 120, serve: 60, clean: 30 }, photo: '' };
/** A chef with one recipe, one dinner menu and one meal prep menu, approved. */
export async function kitchen(name, more = {}) {
  const p = await person(name); ok(await p.act('chef', { ...CHEF, name: `${name} ${tag}`, ...more })); const [c] = await sql`select id, slug from chefs where user_id = ${p.id}`; p.chef = c.id; p.slug = c.slug; await sql`update chefs set approved = true where id = ${c.id}`;
  ok(await p.act('recipe', { id: 'new', name: 'Herb chicken', course: 'Main', serves: 4, allergens: [], steps: 'Cook.', ing: [{ q: 2, u: 'lb', n: 'chicken thighs', a: 'Meat and fish', c: 12 }, { q: 1, u: 'qt', n: 'vegetable stock', a: 'Pantry', c: 4 }] })); [{ id: p.recipe }] = await sql`select id from recipes where chef_id = ${c.id}`;
  for (const service of ['dinner', 'prep']) { ok(await p.act('menu', { id: 'new', name: service + ' menu', service, price: service === 'prep' ? 20 : 100, desc: '', hidden: false, recipeIds: [p.recipe], img: 'chicken', photo: '' })); [{ id: p[service] }] = await sql`select id from menus where chef_id = ${c.id} and service = ${service}`; }
  return p;
}
export const ask = (c, o = {}) => ({ id: uid(), chefId: c.chef, service: 'dinner', date: inDays(30), time: '18:30', guests: 8, meals: 1, weeks: 1, menuId: c.dinner, name: 'Test Client', phone: '404-555-0100', address: '1 Test St', area: 'atlF', allergies: [], other: '', severe: false, diet: '', equip: ['Oven'], food: 'chef', gear: 'host', occasion: 'Birthday', budget: 1000, notes: '', sms: false, ...o });
export const row = async id => (await sql`select * from bookings where id = ${id}`)[0];
/** Request and quote, ready to sign. */
export async function quoted(client, c, o = {}) { const a = ask(c, o); ok(await client.act('book', a)); ok(await c.act('sendq', { id: a.id, q: {} }, '/kitchen/jobs/' + a.id)); return a.id; }
export const totals = async (client, id) => { const p = await client.page('/bookings/' + id), { withState, job } = await import('../../src/core/state.js'), { calc } = await import('../../src/core/maths.js'); return withState(p.state, () => calc(job(id))); };
export async function signed(client, c, o) { const id = await quoted(client, c, o), t = await totals(client, id); ok(await client.act('approve', { id, name: 'Test Client', allergies: true, total: t.total })); return { id, t }; }
export async function booked(client, c, o) { const x = await signed(client, c, o); ok(await client.act('sent', { id: x.id, kind: 'deposit', amount: x.t.dep, method: 'Zelle' })); const [p] = await sql`select id from payments where booking_id = ${x.id}`; ok(await c.act('conf', { id: x.id, pay: p.id })); return x; }
export const fakes = async (path, body) => (await fetch(FAKES + path, body ? { method: 'POST', body: JSON.stringify(body) } : {})).json();
export const until = async (fn, what = 'it') => { for (let i = 0; i < 60; i++) { const x = await fn(); if (x) return x; await new Promise(r => setTimeout(r, 100)); } throw Error('Waited too long for ' + what); };
/** Say this person proved the number is theirs, without typing the code. */
export const proved = (p, phone) => sql`insert into phones (user_id, phone, verified_at) values (${p.id}, ${'+1' + phone.replace(/\D/g, '')}, now()) on conflict (user_id, phone) do update set verified_at = now()`;
