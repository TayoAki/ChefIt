/* The person who runs the site: open new kitchens, set their addresses, keep the tax rates current. */
import { addD, ds, fd, gap, h, pd, plural, today } from '../core/util.js';
import { S, all } from '../core/state.js';
import { CHART, TAX } from '../core/facts.js';
import { periods, taxEnd } from '../core/maths.js';
import { go } from '../core/routes.js';
import { V } from './v.js';
import { F, av, btn, ed, errBox, ico, more, siteUrl, sure, topBack, v } from './draw.js';

V.owner = () => {
  const cs = all('chefs'), rv = all('reviews'), wait = cs.filter(c => !c.approved), open = cs.filter(c => c.approved), end = taxEnd();
  const card = c => `<section class="card"><div class="row nw">${av(c.name)}<div class="s6" style="gap:0;flex:1"><h3>${h(c.name)}</h3><small>${h(c.tag || 'No description yet')}</small></div></div><div class="row">${c.approved ? '<span class="tag ok">Open</span>' : '<span class="tag no">Waiting</span>'}${c.hidden ? '<span class="tag">Hidden by the chef</span>' : ''}</div>${c.approved ? `<p><a href="${h(siteUrl(c))}">${h(siteUrl(c).replace(/^https?:\/\//, ''))}</a></p>` : `<p>${h(c.bio || 'No bio yet.')}</p><small>${h(c.areas)}</small>`}${more('o' + c.id, 'Web address', `${F('o_s_' + c.id, 'Name in the address', c.slug)}${F('o_d_' + c.id, 'Their own domain, optional', c.domain, { ph: 'chefnia.com', hint: 'Add it in Vercel first, then here.' })}${btn('domain:' + c.id, 'Save address', 'sm')}`)}<div>${c.approved ? sure(`openchef:${c.id}:`, 'Close this kitchen', 'Tap again to close') : btn(`openchef:${c.id}:1`, 'Approve and open', 'sm')}</div></section>`;
  return `<h1>Owner</h1>${errBox()}<a class="it" href="${go('rates')}"><span class="ic">${ico('cash')}</span><div><b>Sales tax rates</b><small>Confirmed through ${fd(end, { month: 'long', day: 'numeric', year: 'numeric' })}</small></div>${ico('next')}</a>${wait.length ? `<section class="s12"><h2>${plural(wait.length, 'kitchen')} waiting</h2><div class="grid">${wait.map(card).join('')}</div></section>` : ''}<section class="s12"><h2>Open kitchens</h2><div class="grid">${open.map(card).join('') || '<p>None yet.</p>'}</div></section>${rv.length ? `<section class="s12"><h2>Newest reviews</h2>${rv.map(r => `<div class="box"><b>${r.stars} of 5 for ${h(S.d.chefs[r.chefId]?.name)}, from ${h(r.name)}</b><p>${h(r.text || 'No words')}</p><div>${sure('delreview:' + r.id, 'Take down', 'Tap again to take down')}</div></div>`).join('')}</section>` : ''}`;
};
V.rates = () => {
  const end = taxEnd(), a = addD(end, 1), b = pd(a), z = ds(new Date(b.getFullYear(), b.getMonth() + 3, 0)), D = d => fd(d, { month: 'short', day: 'numeric', year: 'numeric' }), last = periods().at(-1); S.barN = 1;
  S.bar = `<div class="p"><b>${D(v('t_from', a))}</b><small>to ${D(v('t_to', z))}</small></div>${btn('saverates', 'I checked these')}`;
  return `<div class="narrow s20">${topBack('owner')}<h1>Sales tax rates</h1>${errBox()}<div class="${gap(end) < 21 ? 'alert' : 'good'}"><b>Confirmed through ${fd(end, { month: 'long', day: 'numeric', year: 'numeric' })}</b><p>Georgia posts new rates every quarter. Quotes for later dates wait until you check them here.</p></div><p>Open the <a href="${CHART}">state rate chart</a>, pick the general chart for the dates below, and change anything that moved.</p><div class="g2">${F('t_from', 'From', a, { t: 'date' })}${F('t_to', 'To', z, { t: 'date' })}</div><div>${Object.entries(TAX).map(([k, x]) => ed('t_r_' + k, h(x[0]), last.r[k])).join('')}</div>${more('tp', 'Rates already saved', periods().map(p => `<div class="row sp"><span>${D(p.from)} to ${D(p.to)}</span><b class="num">Atlanta ${p.r.atlF}%</b></div>`).join('') + (last.from > '2027-01-01' && last.from > today() ? btn('droprates', 'Remove the last one I added', 'alt sm') : ''))}</div>`;
};
