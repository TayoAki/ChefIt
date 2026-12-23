/* Screens and their web addresses. go() turns a screen name into a link; match() turns an address back into a screen. */
import { S } from './state.js';
const KITCHEN = { today: '/kitchen', jobs: '/kitchen/jobs', menus: '/kitchen/menus', money: '/kitchen/money', inbox: '/kitchen/inbox', profile: '/kitchen/profile' };
const KITCHEN_ID = { job: '/kitchen/jobs/', menu: '/kitchen/menus/', recipe: '/kitchen/recipes/', draft: '/kitchen/draft/', reply: '/kitchen/inbox/', receipt: '/kitchen/receipts/' };
const PLAIN = { bookings: '/bookings', messages: '/messages', signin: '/signin', account: '/account', start: '/start', help: '/help', terms: '/terms', privacy: '/privacy' };
const OWNER = { owner: '/owner', rates: '/owner/rates' };
const flip = o => Object.fromEntries(Object.entries(o).map(([a, b]) => [b, a]));
const PATHS = flip({ ...KITCHEN, ...PLAIN, ...OWNER });
const ID = '([0-9a-zA-Z-]{1,64})';

export function go(r, q = '') {
  const i = r.indexOf('-'), a = i < 0 ? r : r.slice(0, i), b = i < 0 ? '' : r.slice(i + 1), home = S.cfg.home || '', t = q ? '?' + q : '';
  if (KITCHEN[a] && !b) return home + KITCHEN[a] + t;
  if (a === 'profile' && b === 'new') return home + '/kitchen/profile' + t;
  if (KITCHEN_ID[a]) return home + KITCHEN_ID[a] + encodeURIComponent(b || 'new') + t;
  if (OWNER[a]) return home + OWNER[a] + t;
  if (PLAIN[a]) return PLAIN[a] + t;
  if (a === 'booking') return '/bookings/' + b + t;
  if (a === 'chat') return '/bookings/' + b + '/chat' + t;
  if (a === 'chef' || a === 'book') {
    const slug = S.d.chefs[b]?.slug || b;
    if (S.site === b) return (a === 'chef' ? '/' : '/book') + t;
    return (S.site ? home : '') + (a === 'chef' ? '/chefs/' : '/book/') + slug + t;
  }
  return '/' + t;
}

/** site is the chef id when the address belongs to one chef. Returns [screen, id] or null. */
export function match(path, site) {
  const p = path.length > 1 ? path.replace(/\/+$/, '') : path; let x;
  if (p === '/') return site ? ['chef', site] : ['explore', ''];
  if (PATHS[p]) return [PATHS[p], ''];
  if (site && p === '/book') return ['book', site];
  if ((x = p.match(/^\/(chefs|book)\/([a-z0-9-]+)$/))) return [x[1] === 'chefs' ? 'chef' : 'book', x[2]];
  if ((x = p.match(new RegExp(`^/bookings/${ID}(/chat)?$`)))) return [x[2] ? 'chat' : 'booking', x[1]];
  for (const [k, base] of Object.entries(KITCHEN_ID)) if (p.startsWith(base) && (x = p.slice(base.length).match(new RegExp(`^${ID}$`)))) return [k, x[1]];
  return null;
}
export const SIDE = v => ['today', 'jobs', 'menus', 'money', 'inbox', 'profile', ...Object.keys(KITCHEN_ID)].includes(v) ? 'chef' : OWNER[v] ? 'owner' : 'client';
