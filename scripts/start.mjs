/* Runs the site: update the database, start the server, then do the timed job every ten minutes. */
import { randomBytes } from 'node:crypto';
import { migrate } from './migrate.mjs';
try { process.loadEnvFile('.env'); } catch { /* On Railway the settings come from the dashboard. */ }
process.env.CRON_SECRET ||= randomBytes(32).toString('hex');
process.env.PORT ||= '4321'; if (process.env.RAILWAY_PROJECT_ID) process.env.HOST ||= '0.0.0.0';
// One lost promise must not take the site down for everyone.
process.on('unhandledRejection', e => console.error('Unhandled', e));
if (process.env.RAILWAY_PROJECT_ID && !process.env.SITE_HOST && !process.env.RAILWAY_PUBLIC_DOMAIN) console.error('This site has no web address yet. Generate a domain in Railway, then deploy again.');
await migrate();
process.env.ASTRO_NODE_AUTOSTART = 'disabled';
const { startServer } = await import('../dist/server/entry.mjs'), { server: { server }, done } = startServer();
done.catch(e => { console.error(e); process.exit(1); });
// Railway keeps connections open between requests. Closing them first here would lose the odd request.
server.keepAliveTimeout = 65_000; server.headersTimeout = 70_000;

const TEN = 6e5, job = async () => {
  try { const r = await fetch(`http://127.0.0.1:${process.env.PORT}/api/cron`, { headers: { authorization: 'Bearer ' + process.env.CRON_SECRET }, signal: AbortSignal.timeout(3e5) }); if (!r.ok) console.error('Timed job', r.status); } catch (e) { console.error('Timed job', e.message); }
};
// On the clock's tens, because reminders go out on the first run of each hour.
let timer; const next = () => { timer = setTimeout(() => { next(); job(); }, TEN - Date.now() % TEN + 2000); }; next(); const first = setTimeout(job, 5000);

// A new version is taking over: finish what people are in the middle of, then go.
for (const s of ['SIGTERM', 'SIGINT']) process.once(s, () => {
  clearTimeout(timer); clearTimeout(first); server.close(() => process.exit(0)); server.closeIdleConnections();
  setInterval(() => server.closeIdleConnections(), 250); setTimeout(() => process.exit(0), 25_000);
});
