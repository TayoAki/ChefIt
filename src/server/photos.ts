/** Photos live in Supabase Storage. Menu and cover photos are public; receipts are not. */
import { need, Oops } from './env';
const url = (p: string) => need('SUPABASE_URL') + '/storage/v1/object/' + p, key = () => need('SUPABASE_SECRET_KEY');
const auth = () => ({ apikey: key(), ...(key().startsWith('sb_') ? {} : { authorization: 'Bearer ' + key() }) });
export async function savePhoto(bucket: 'photos' | 'receipts', chefId: string, b: ArrayBuffer) {
  const x = new Uint8Array(b); if (x.length > 4_400_000) throw new Oops('That photo is too large.', 413);
  if (!(x[0] === 0xff && x[1] === 0xd8 && x[2] === 0xff)) throw new Oops('That file is not a picture. Choose a photo.');
  const name = `${chefId}/${crypto.randomUUID()}.jpg`, r = await fetch(url(`${bucket}/${name}`), { method: 'POST', headers: { ...auth(), 'content-type': 'image/jpeg', 'cache-control': 'max-age=31536000' }, body: b, signal: AbortSignal.timeout(20000) });
  if (!r.ok) { console.error('Photo', r.status, (await r.text()).slice(0, 200)); throw new Oops('The photo did not upload. Try again.', 502); }
  return name;
}
export const readReceipt = (name: string) => fetch(url('receipts/' + name), { headers: auth(), signal: AbortSignal.timeout(15000) });
