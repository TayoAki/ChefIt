/* Talking to the server. */
async function read(r) { let x = null; try { x = await r.json(); } catch {} if (!r.ok || !x) throw Error(x?.error || 'That did not go through. Check your connection and try again.'); return x; }
const send = (url, o) => fetch(url, o).catch(e => { if (e.name === 'AbortError') throw e; throw Error('You seem to be offline. Check your connection and try again.'); });
export const post = (url, data, method = 'POST') => send(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(data ?? {}) }).then(read);
let told = 0;
/** Tell the server a script broke, a few times a page at most. Never gets in the way. */
export const tellServer = e => { if (told++ > 2) return; const at = String(e?.stack || '').match(/[^/\s()]+:\d+(?=:\d+)/)?.[0] || ''; fetch('/api/oops', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ page: location.pathname, message: `${e?.message || e}${at ? ' at ' + at : ''}` }) }).catch(() => {}); };
export const here = () => location.pathname + location.search;
export const act = (action, args) => post('/api/do', { action, args, path: here() });
export const reload = () => send('/api/page?path=' + encodeURIComponent(here()), { cache: 'no-store' }).then(read);

/* Phone photos are turned upright and shrunk before they are sent. */
async function shrink(f) {
  if (!/^image\//.test(f.type) && !/\.(jpe?g|png|webp|heic)$/i.test(f.name || '')) throw Error('That file is not a picture. Choose a photo.');
  if (f.size > 40e6) throw Error('That photo is over 40 MB. Choose a smaller one.');
  let b; try { b = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch { throw Error('This photo type can’t be read here. Save it as JPEG or PNG and try again.'); }
  const k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height); b.close?.();
  const o = await new Promise(x => c.toBlob(x, 'image/jpeg', .86)); if (!o) throw Error('The photo could not be prepared. Try another one.'); return o;
}
export async function sendPhoto(f, receipt) {
  const b = await shrink(f), x = await send('/api/photo' + (receipt ? '?for=receipt' : ''), { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: b }).then(read);
  return { id: x.id, url: URL.createObjectURL(b) };
}
/** Read a menu draft line by line as Claude writes it. */
export async function draftMenu(args, signal, onDish) {
  const r = await send('/api/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(args), signal });
  if (!r.ok || !/ndjson/.test(r.headers.get('content-type') || '')) return read(r);
  const rd = r.body.pipeThrough(new TextDecoderStream()).getReader(); let buf = '', menu;
  for (;;) { const { value, done } = await rd.read(); if (done) break; buf += value; const ls = buf.split('\n'); buf = ls.pop(); for (const l of ls) { if (!l) continue; const x = JSON.parse(l); if (x.error) throw Error(x.error); if (x.dish != null) onDish(x.dish); if (x.menu) menu = x.menu; } }
  if (!menu) throw Error('The draft did not come through. Try again, or ask for fewer dishes.'); return menu;
}
