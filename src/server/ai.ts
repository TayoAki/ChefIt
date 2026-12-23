/** Menu drafts and label checks from Claude. The key stays here, each chef has a daily limit, and every answer is checked. */
import { broke } from './problems';
import Anthropic from '@anthropic-ai/sdk';
import { sql, change, limit } from './db';
import { env, have, Oops } from './env';
import { lock, see, isId } from './booking';
import { AL, AISLES, COURSES, KINDS } from '../core/facts.js';
import { wip, menuOf, recsOf } from '../core/maths.js';
import { allergyText } from '../core/safety.js';
import { n, slug, today, list, pd } from '../core/util.js';

const MODEL = () => env('CLAUDE_MODEL') || 'claude-opus-5-6';
const DAILY = () => Number(env('AI_DAILY_LIMIT')) || 20;
let one: Anthropic;
const claude = () => (one ??= new Anthropic({ apiKey: env('ANTHROPIC_API_KEY'), authToken: null, timeout: 120_000, maxRetries: 1 }));
const obj = (properties: any) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const S = { type: 'string' }, N = { type: 'number' };
const MENU = obj({ name: S, desc: S, dishes: { type: 'array', items: obj({ name: S, course: { type: 'string', enum: COURSES }, steps: S, ing: { type: 'array', items: obj({ q: N, u: S, n: S, a: { type: 'string', enum: AISLES }, c: N }) } }) } });
const FLAGS = obj({ flags: { type: 'array', items: obj({ ing: S, a: S, why: S }) } });

/** Ask for JSON in a fixed shape. onText hears the answer as it is written. */
async function ask(prompt: string, schema: any, effort: 'low' | 'medium', signal?: AbortSignal, onText?: (all: string) => void) {
  try {
    const stream = claude().beta.messages.stream({
      model: MODEL(), max_tokens: 32000, messages: [{ role: 'user', content: prompt }],
      output_config: { effort, format: { type: 'json_schema', schema } },
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    } as any, { signal });
    if (onText) stream.on('text', (_: string, all: string) => onText(all));
    const r = await stream.finalMessage();
    if (r.stop_reason === 'refusal') throw new Oops('Claude would not draft that one. Change the style or diet notes and try again.');
    if (r.stop_reason !== 'end_turn') throw new Oops('The draft did not come through. Try again, or ask for fewer dishes.');
    return JSON.parse((r.content.filter((b: any) => b.type === 'text').at(-1) as any)?.text || 'null');
  } catch (e: any) {
    if (e instanceof Oops || e instanceof Anthropic.APIUserAbortError) throw e;
    if (e instanceof Anthropic.RateLimitError || e?.status === 529) throw new Oops('Claude is busy. Try again in a minute.', 503);
    await broke('Claude', e); throw new Oops('The draft did not come through. Try again, or ask for fewer dishes.', 502);
  }
}
const ready = async (chefId: string) => { if (!have.ai()) throw new Oops('AI menus are not set up on this site yet.', 503); await limit(sql(), chefId, 'ai', DAILY(), `That is ${DAILY()} AI requests today, which is the limit. Try again tomorrow.`, today()); };

export function readMenu(x: any, sv: string, srv: number) {
  const dishes = (Array.isArray(x?.dishes) ? x.dishes : []).slice(0, 8).map((d: any) => ({ name: String(d?.name || 'Dish').slice(0, 120), course: COURSES.includes(d?.course) ? d.course : sv === 'prep' ? 'Meal prep' : sv === 'order' ? 'Baked goods' : 'Main', serves: srv, steps: String(d?.steps || '').slice(0, 900), allergens: [] as string[], ing: (Array.isArray(d?.ing) ? d.ing : []).slice(0, 40).map((i: any) => ({ q: Math.max(0, n(i?.q)), u: String(i?.u || '').slice(0, 20), n: String(i?.n || '').slice(0, 80), a: AISLES.includes(i?.a) ? i.a : 'Other', c: Math.min(100000, Math.max(0, n(i?.c))) })).filter((i: any) => i.n) })).filter((d: any) => d.ing.length);
  if (!dishes.length) throw new Oops('The draft had no dishes in it. Try again.');
  return { name: String(x.name || 'New menu').slice(0, 80), desc: String(x.desc || '').slice(0, 300), service: sv, dishes };
}

export async function draftMenu(chefId: string, a: any, signal: AbortSignal, onText: (t: string) => void) {
  const PLAN: any = { dinner: 'plan a dinner party cooked in a home kitchen', prep: 'plan weekly meal prep that is cooked in one visit and reheats well', event: 'plan catering for an event, food that travels well and holds safely until it is served', class: 'plan a hands-on cooking class that beginners can finish in about two hours', order: 'plan one thing to make ahead and sell for pickup or delivery, such as a cake, cookies, bread or a packed food' };
  const cnt = a.service === 'order' ? 1 : Math.min(6, Math.max(1, Math.round(n(a.count)))), srv = Math.min(200, Math.max(1, Math.round(n(a.serves)))), t = (v: any, k = 200) => String(v ?? '').slice(0, k);
  let j: any = null, from: any = null;
  if (isId(a.jobId)) await change(async tx => { await lock(tx, a.jobId, { chef: chefId }); const x = (await see(tx, chefId, a.jobId))((y: any) => ({ j: y, from: a.adapt ? recsOf(menuOf(wip(y))) : null })); j = x.j; from = x.from; });
  if (j?.service === 'order') throw new Oops('Draft new items from your Menus page, then add them to the order.');
  await ready(chefId);
  const sv = j?.service || (KINDS.includes(a.service) ? a.service : 'dinner'), avoid = [...AL.filter((x: string) => Array.isArray(a.avoid) && a.avoid.includes(x)), t(a.other)].filter(Boolean);
  const month = pd(j?.date || today()).toLocaleDateString('en-US', { month: 'long' });
  const prompt = `You help a small food business in Atlanta, Georgia ${PLAN[sv]}.
${sv === 'order' ? `Write 1 item. Its recipe makes ${srv} to sell, and "name" is the name of the item. Prefer food that is safe without a fridge.` : `Write ${cnt} ${cnt === 1 ? 'dish' : 'dishes'}, each serving ${srv}.`}
Style: ${t(a.style) || (sv === 'order' ? 'classic bakery' : 'seasonal, modern Southern')}. Month: ${month}.
${j?.occasion ? `Occasion: ${t(j.occasion)}.\n` : ''}Must not contain, in any ingredient, including inside sauces, stocks and other packaged items: ${avoid.join(', ') || 'nothing to avoid'}.
Diet: ${t(a.diet) || 'none given'}.
Food cost target per portion: about $${n(a.cost) || 18} in total across the menu.
${from?.length ? `Start from this menu, keep its spirit and swap only what clashes: ${JSON.stringify(from.map((r: any) => ({ name: r.name, ing: r.ing })))}\n` : ''}"desc" is one plain sentence. "steps" is two or three short sentences, with safe internal temperatures where they matter. In each ingredient, "q" is the amount for all ${srv} portions, "u" a short unit such as lb, cup or each, "n" the ingredient, "a" the store aisle and "c" the estimated US dollars for that amount.`;
  return readMenu(await ask(prompt, MENU, 'medium', signal, onText), sv, srv);
}

/** Ask for hidden sources the word lists could miss. It only ever adds labels to read; it never clears one. */
export async function checkLabels(chefId: string, id: string) {
  let j: any, rs: any[] = [];
  await change(async tx => { await lock(tx, id, { chef: chefId }); (await see(tx, chefId, id))((y: any) => { j = y; rs = recsOf(menuOf(wip(y))); }); });
  if (!rs.length || !allergyText(j).length) throw new Oops('Attach a menu with recipes first.');
  await ready(chefId);
  const x = await ask(`A cook is making food for someone who must avoid: ${list(allergyText(j))}. Look for hidden sources of ONLY those allergens in these recipes, such as sauces, stocks, blends and processed items. Do not flag plain fresh foods. Recipes: ${JSON.stringify(rs.map(r => ({ dish: r.name, ingredients: r.ing.map((i: any) => i.n) })))}. For each one give "ing", the ingredient copied exactly, "a", the allergen, and "why", one short plain sentence. Return an empty list if there is nothing.`, FLAGS, 'medium');
  const names = new Set(rs.flatMap(r => r.ing.map((i: any) => slug(i.n)))), flags = (Array.isArray(x?.flags) ? x.flags : []).filter((y: any) => names.has(slug(y?.ing || ''))).slice(0, 20).map((y: any) => ({ ing: String(y.ing).slice(0, 80), a: String(y.a || '').toLowerCase().slice(0, 30), why: String(y.why || '').slice(0, 200) }));
  await sql()`update booking_private set ai_flags = ${sql().json(flags)}, ai_checked = now() where booking_id = ${id} and chef_id = ${chefId}`;
  return flags.length;
}
