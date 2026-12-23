import postgres from 'postgres';
import { createHash } from 'node:crypto';
import { need, Oops } from './env';

const date = { to: 1082, from: [1082], serialize: (x: any) => x, parse: (x: string) => x };
const numeric = { to: 1700, from: [1700], serialize: (x: any) => String(x), parse: Number };
type Sql = postgres.Sql<any>;
export type Tx = postgres.TransactionSql<any>;
let pool: Sql;
/** The server's own connection. It can see everything, so every use of it must check who is asking. */
export const sql = () => (pool ??= postgres(need('DATABASE_URL'), { prepare: false, ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(need('DATABASE_URL')) ? false : 'require', queue_timeout: 10, max: Number(process.env.DATABASE_POOL || 10), idle_timeout: 20, connect_timeout: 10, connection: { statement_timeout: 30_000, idle_in_transaction_session_timeout: 60_000 } as any, types: { date, numeric } as any, onnotice: () => {} }));

/** Read as the person who is signed in. The database's own privacy rules decide what comes back. */
export const asUser = <T>(user: { id: string } | null, fn: (tx: Tx) => Promise<T>): Promise<T> => sql().begin('read only', async tx => {
  const role = user ? 'authenticated' : 'anon';
  await tx`select set_config('role', ${role}, true), set_config('request.jwt.claims', ${JSON.stringify(user ? { sub: user.id, role } : { role })}, true)`;
  return fn(tx);
}) as Promise<T>;

/** A change. Everything inside happens, or none of it does. */
export const change = async <T>(fn: (tx: Tx) => Promise<T>): Promise<T> => {
  try { return await sql().begin(fn) as T; } catch (e: any) {
    if (e?.code === '23505' && e.constraint_name === 'chef_dates_pkey') throw new Oops('That date was just taken. Pick another.', 409);
    if (e?.constraint_name === 'order_day_full') throw new Oops('That day is full now. Pick another.', 409);
    throw e;
  }
};

/** Count a use against a daily limit. */
export async function limit(tx: Tx | Sql, who: string, what: string, max: number, msg: string, day: string) {
  const [r] = await tx`insert into usage (who, what, day, count) values (${who}, ${what}, ${day}, 1) on conflict (who, what, day) do update set count = usage.count + 1 returning count`;
  if (r.count > max) throw new Oops(msg, 429);
}

/** Count a try against limits that look back over some minutes. Each entry is [what, most, minutes]. */
export async function tried(tx: Tx | Sql, all: [string, number, number][], msg: string) {
  for (const [what, max, mins] of all) {
    const key = createHash('sha256').update(what).digest('hex');
    const [mine] = await tx`insert into tries (key) values (${key}) returning ctid::text as at`;
    const [r] = await tx`select count(*)::int as n from tries where key = ${key} and at > now() - ${mins} * interval '1 minute'`;
    // A refused try does not count, so waiting always helps.
    if (r.n > max) { await tx`delete from tries where ctid = ${mine.at}::tid and key = ${key}`; throw new Oops(msg, 429); }
  }
}
