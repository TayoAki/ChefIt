/* The records a screen is drawn from. The server swaps a fresh set in for each request with withState; the browser keeps one. */
export const COLS = ['chefs', 'menus', 'recipes', 'jobs', 'receipts', 'messages', 'reviews', 'dates', 'orders'];
export const blank = () => ({ d: Object.fromEntries(COLS.map(c => [c, {}])), tax: [], user: null, me: '', site: null, cfg: {}, f: {}, jt: 'overview', per: 'all', wk: 0, ai: {}, err: '', op: {}, ph: {}, bs: 0, sheet: null, cm: '', bar: '', barN: 0 });
export let S = blank();
/** Run a synchronous function against its own records. Never await inside fn. */
export function withState(part, fn) { const old = S; S = { ...blank(), ...part, d: { ...blank().d, ...(part.d || {}) } }; try { return fn(S); } finally { S = old; } }
export const all = (c, fn = () => true) => Object.entries(S.d[c]).map(([id, v]) => ({ id, ...v })).filter(fn);
export const chef = id => S.d.chefs[id] ? { id, ...S.d.chefs[id] } : null;
export const me = () => chef(S.me);
export const myJobs = () => all('jobs', j => j.chefId === S.me).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
export const job = id => S.d.jobs[id] ? { id, ...S.d.jobs[id] } : null;
