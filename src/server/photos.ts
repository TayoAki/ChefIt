/** Photos live in a private bucket. Menu and cover photos are shown to anyone through /photo. Receipts go only to the cook who owns them. */
import { AwsClient } from 'aws4fetch';
import { env, need, Oops } from './env';
type Kind = 'photos' | 'receipts';
let client: AwsClient;
const aws = () => (client ??= new AwsClient({ accessKeyId: need('AWS_ACCESS_KEY_ID'), secretAccessKey: need('AWS_SECRET_ACCESS_KEY'), region: env('AWS_DEFAULT_REGION') || 'auto', service: 's3', retries: 2 }));
/** Railway puts the bucket name in front of the storage address. A storage server on this computer has it after. */
const url = (kind: Kind, name: string) => { const u = new URL(need('AWS_ENDPOINT_URL')), b = need('AWS_S3_BUCKET_NAME'), near = ['127.0.0.1', 'localhost'].includes(u.hostname); return `${u.protocol}//${near ? u.host + '/' + b : b + '.' + u.host}/${kind}/${name}`; };
export const isPhoto = (name: string) => /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/.test(name);

export async function savePhoto(kind: Kind, chefId: string, b: ArrayBuffer) {
  const x = new Uint8Array(b); if (x.length > 4_400_000) throw new Oops('That photo is too large.', 413);
  if (!(x[0] === 0xff && x[1] === 0xd8 && x[2] === 0xff)) throw new Oops('That file is not a picture. Choose a photo.');
  const name = `${chefId}/${crypto.randomUUID()}.jpg`, r = await aws().fetch(url(kind, name), { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body: b, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`Photo storage said ${r.status} ${(await r.text()).slice(0, 200)}`);
  return name;
}
/** The picture, or null when there is none. */
export async function readPhoto(kind: Kind, name: string) {
  if (!isPhoto(name)) return null;
  const r = await aws().fetch(url(kind, name), { signal: AbortSignal.timeout(15000) }); if (r.ok) return r.body;
  await r.body?.cancel(); if (r.status === 404) return null; throw new Error('Photo storage said ' + r.status);
}
