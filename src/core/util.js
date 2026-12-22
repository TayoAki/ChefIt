/* Small helpers shared by the server and the browser. */
export const h = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const n = v => { const x = parseFloat(v); return isFinite(x) ? x : 0; };
export const r2 = x => Math.round((x + Number.EPSILON) * 100) / 100;
export const m = x => (x < 0 ? '-' : '') + '$' + Math.abs(r2(x)).toLocaleString('en-US', Number.isInteger(r2(x)) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const pd = s => { const [y, mo, d] = String(s || '').slice(0, 10).split('-').map(Number); return new Date(y || 1970, (mo || 1) - 1, d || 1); };
export const ds = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
export const addD = (s, k) => { const d = pd(s); d.setDate(d.getDate() + k); return ds(d); };
export const gap = s => Math.round((pd(s) - pd(today())) / 864e5);
/** @type {(s: any, o?: Intl.DateTimeFormatOptions) => string} */
export const fd = (s, o = { weekday: 'short', month: 'short', day: 'numeric' }) => s ? pd(s).toLocaleDateString('en-US', o) : 'No date';
export const ft = t => { if (!t) return ''; const [a, b] = t.split(':').map(Number); return (a % 12 || 12) + (b ? ':' + String(b).padStart(2, '0') : '') + (a < 12 ? ' am' : ' pm'); };
export const mt = x => { x = ((x % 1440) + 1440) % 1440; return ft(Math.floor(x / 60) + ':' + Math.round(x % 60)); };
export const tm = t => { const [a, b] = (t || '18:00').split(':').map(Number); return a * 60 + b; };
export const plural = (k, w, ws) => k + ' ' + (k === 1 ? w : ws || w + 's');
export const hrs = x => { x = Math.round(x * 10) / 10; return plural(x, 'hour'); };
export const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 60);
export const list = a => a.length < 2 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);

/* Every date and cut-off runs on Atlanta time, wherever the server or the phone is. */
export const ZONE = 'America/New_York';
let clock = () => new Date();
export const setClock = fn => { clock = fn || (() => new Date()); };
const stamp = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** A moment as Atlanta wall-clock text: 2026-12-22T18:05 */
export const atl = d => { const p = Object.fromEntries(stamp.formatToParts(d instanceof Date ? d : new Date(d)).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; };
export const now = () => atl(clock());
export const today = () => now().slice(0, 10);
export const uid = () => crypto.randomUUID();
export const cents = v => Math.round(n(v) * 100 + (n(v) < 0 ? -1e-7 : 1e-7));
export const isDate = s => /^\d{4}-\d\d-\d\d$/.test(s || '') && ds(pd(s)) === s;
