/* Local stand-ins for Stripe, Claude and Twilio, so tests never reach a real account.
   Stripe calls that create something are first checked by Stripe's own mock (docker stripe/stripe-mock) when it is running, so a wrong parameter fails here too. */
import http from 'node:http';
const MOCK = process.env.STRIPE_MOCK || 'http://127.0.0.1:12111', log = [], things = new Map(), keys = new Map(); const no = new Set(); let k = 0, mode = {};
const id = p => `${p}_${Date.now().toString(36)}${(++k).toString(36)}`;
const DRAFT = { name: 'Winter citrus supper', desc: 'Bright plates for a cold night.', dishes: [
  { name: 'Citrus and fennel salad', course: 'Starter', steps: 'Slice and dress.', ing: [{ q: 2, u: 'each', n: 'fennel', a: 'Produce', c: 5 }, { q: 4, u: 'each', n: 'oranges', a: 'Produce', c: 4 }] },
  { name: 'Roast chicken with herbs', course: 'Main', steps: 'Roast to 165°F.', ing: [{ q: 6, u: 'lb', n: 'chicken thighs', a: 'Meat and fish', c: 24 }, { q: 0.5, u: 'cup', n: 'olive oil', a: 'Pantry', c: 4 }] }] };
const send = (r, s, x, h = {}) => { r.writeHead(s, { 'content-type': 'application/json', ...h }); r.end(typeof x === 'string' ? x : JSON.stringify(x)); };
async function stripe(q, r, path, body) {
  const acct = q.headers['stripe-account'] || '', ik = q.headers['idempotency-key'];
  if (q.method === 'POST') {
    if (ik && keys.has(ik)) return send(r, 200, keys.get(ik));
    if (acct && (mode.lost || []).includes(acct)) return send(r, 403, { error: { type: 'invalid_request_error', code: 'account_invalid', message: 'No access to that account' } });
    let base = {}; try { const x = await fetch(MOCK + path, { method: 'POST', headers: { authorization: 'Bearer sk_test_123', 'content-type': 'application/x-www-form-urlencoded', ...(acct ? { 'stripe-account': acct } : {}) }, body }); base = await x.json(); if (!x.ok && !/expire/.test(path)) return send(r, x.status, base); } catch { base = {}; }
    const f = Object.fromEntries(new URLSearchParams(body)), meta = Object.fromEntries(Object.entries(f).filter(([a]) => a.startsWith('metadata[')).map(([a, b]) => [a.slice(9, -1), b])); let o;
    if (path === '/v1/checkout/sessions') { const s = id('cs_test'); o = { ...base, id: s, object: 'checkout.session', status: 'open', payment_status: 'unpaid', amount_total: +f['line_items[0][price_data][unit_amount]'], metadata: meta, payment_intent: null, success_url: f.success_url, cancel_url: f.cancel_url, url: 'http://127.0.0.1:4400/pay/' + s, acct }; }
    else if (/\/expire$/.test(path)) { o = things.get(path.split('/')[4]); if (!o) return send(r, 404, { error: { message: 'No such session' } }); o.status = 'expired'; }
    else if (path === '/v1/refunds') { if (no.has(ik) || mode.refund) { no.add(ik); return send(r, 400, { error: { type: 'invalid_request_error', message: 'Insufficient funds' } }); } /* like Stripe, the same key gets the same answer again */ o = { id: id('re'), object: 'refund', status: 'succeeded', amount: +f.amount, payment_intent: f.payment_intent }; }
    else if (path === '/v1/accounts') o = { ...base, id: id('acct'), object: 'account', charges_enabled: true, details_submitted: true, metadata: meta };
    else if (path === '/v1/account_links') o = { object: 'account_link', url: f.return_url };
    else return send(r, 404, { error: { message: 'Not faked: ' + path } });
    things.set(o.id, o); if (ik) keys.set(ik, o); return send(r, 200, o);
  }
  const o = things.get(path.split('/').at(-1)); if (o?.acct && o.acct !== acct) return send(r, 404, { error: { message: 'Wrong account' } }); return o ? send(r, 200, o) : send(r, 404, { error: { message: 'No such thing' } });
}
function claude(r, body) {
  const a = JSON.parse(body), flags = /hidden sources/.test(a.messages[0].content), text = mode.claude === 'junk' ? '{"name":"x","dishes":[]}' : JSON.stringify(flags ? { flags: [{ ing: 'vegetable stock', a: 'celery', why: 'Most stock is made with celery.' }, { ing: 'made up thing', a: 'milk', why: 'x' }] } : DRAFT);
  if (mode.claude === 'busy') return send(r, 529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } });
  r.writeHead(200, { 'content-type': 'text/event-stream' }); const ev = (t, x) => r.write(`event: ${t}\ndata: ${JSON.stringify({ type: t, ...x })}\n\n`), stop = mode.claude === 'refusal' ? 'refusal' : 'end_turn';
  ev('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: a.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } });
  ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }); if (stop === 'end_turn') for (let i = 0; i < text.length; i += 40) ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: text.slice(i, i + 40) } });
  ev('content_block_stop', { index: 0 }); ev('message_delta', { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 50 } }); ev('message_stop', {}); r.end();
}
http.createServer(async (q, r) => {
  let body = ''; for await (const c of q) body += c; const u = new URL(q.url, 'http://x'), p = u.pathname;
  if (p === '/__log') return send(r, 200, log.filter(x => !u.searchParams.get('p') || x.path.includes(u.searchParams.get('p'))));
  if (p === '/__mode') { mode = { ...mode, ...JSON.parse(body) }; return send(r, 200, mode); }
  if (p === '/__paid') { const x = JSON.parse(body), o = things.get(x.id); Object.assign(o, { status: 'complete', payment_status: x.status || 'paid', payment_intent: o.payment_intent || id('pi') }); return send(r, 200, o); }
  if (p.startsWith('/pay/')) { r.writeHead(200, { 'content-type': 'text/html' }); return r.end('<title>Stand-in payment page</title><h1>Stand-in payment page</h1>'); }
  log.push({ path: p, method: q.method, headers: q.headers, body });
  if (p === '/v1/messages') return claude(r, body);
  if (p.startsWith('/v1/')) return stripe(q, r, p, body);
  if (p.startsWith('/2010-04-01/')) return mode.sms ? send(r, 500, { message: 'down' }) : send(r, 201, { sid: id('SM') });
  send(r, 404, { error: 'Not faked' });
}).listen(4400, '127.0.0.1', () => console.log('fakes up'));
