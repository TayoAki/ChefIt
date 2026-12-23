/* Brings the database up to date. Each file in db/migrations runs once, in order. Safe to run any number of times, and by two servers at once. */
import { readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import postgres from 'postgres';
const DIR = new URL('../db/migrations/', import.meta.url);

export async function migrate(url = process.env.DATABASE_URL) {
  if (!url) throw Error('Missing setting: DATABASE_URL. See SETUP.md.');
  const sql = postgres(url, { max: 1, ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(url) ? false : 'require', connect_timeout: 5, onnotice() {} });
  try {
    // Wait for the database however long it takes. Giving up would leave the site down after the database is back. A wrong password or name stops at once.
    for (let i = 0; ; i++) try { await sql`select 1`; break; } catch (e) { if (/^28|^3D/.test(e.code || '')) throw e; if (i % 20 === 0) console.log('Waiting for the database:', e.code || e.message); await new Promise(r => setTimeout(r, 1500)); }
    await sql`select pg_advisory_lock(7203110)`;
    // Better to fail and leave the old version running than to hold up everyone waiting for a busy table.
    await sql`set lock_timeout = '15s'`;
    await sql`create schema if not exists auth`; await sql`create table if not exists auth.migrations (name text primary key, at timestamptz not null default now())`;
    const done = new Set((await sql`select name from auth.migrations`).map(r => r.name)), todo = readdirSync(DIR).filter(f => f.endsWith('.sql') && !done.has(f)).sort();
    for (const f of todo) { await sql.begin(async tx => { await tx.unsafe(readFileSync(new URL(f, DIR), 'utf8')); await tx`insert into auth.migrations (name) values (${f})`; }).catch(e => { throw Error(`${f}: ${e.message}`); }); console.log('Database updated:', f); }
    return todo;
  } finally { await sql.end({ timeout: 5 }); }
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await migrate().then(x => console.log(x.length ? 'Done.' : 'The database is up to date.'));
