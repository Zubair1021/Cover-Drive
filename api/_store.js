// Counting visits. Numbers live in a small Redis database (Upstash, free, added from the Vercel dashboard) and nothing about a person is
// kept: a browser sends a random number it made up itself, and that number only goes into a HyperLogLog, which can count but not list.
const ZONE = 'Asia/Karachi', KEEP = 60 * 60 * 24 * 120;
export const DAYS = 14;
/** the dashboard may put a prefix of its own in front of these names, such as STORAGE_KV_REST_API_URL */
export function connection(env = process.env) {
  for (const [u, t] of [['KV_REST_API_URL', 'KV_REST_API_TOKEN'], ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']]) for (const k of Object.keys(env)) if (k.endsWith(u) && env[k] && env[k.slice(0, -u.length) + t]) return { url: env[k], token: env[k.slice(0, -u.length) + t] };
  return null;
}
/** the calendar day in Pakistan, `back` days ago */
export const day = (back = 0, now = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now - back * 864e5);
async function run(db, commands) {
  const r = await fetch(`${db.url.replace(/\/$/, '')}/pipeline`, { method: 'POST', headers: { authorization: `Bearer ${db.token}`, 'content-type': 'application/json' }, body: JSON.stringify(commands), signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`store answered ${r.status}`); return (await r.json()).map((x) => { if (x.error) throw new Error(x.error); return x.result; });
}
/** what: "open" when the game is opened, "match" when a match starts */
export async function add(db, what, id, now = Date.now()) {
  const d = day(0, now), c = [['HINCRBY', `cd:${what}`, d, 1], ['HINCRBY', `cd:${what}`, 'all', 1]];
  if (what === 'open') c.push(['PFADD', 'cd:people', id], ['PFADD', `cd:people:${d}`, id], ['EXPIRE', `cd:people:${d}`, KEEP]); await run(db, c);
}
export async function read(db, now = Date.now()) {
  const days = Array.from({ length: DAYS }, (_, i) => day(DAYS - 1 - i, now)), [people, opens, matches, ...each] = await run(db, [['PFCOUNT', 'cd:people'], ['HMGET', 'cd:open', 'all', ...days], ['HMGET', 'cd:match', 'all', ...days], ...days.map((d) => ['PFCOUNT', `cd:people:${d}`])]);
  return { people, visits: +(opens[0] ?? 0), matches: +(matches[0] ?? 0), days: days.map((d, i) => ({ day: d, people: each[i], visits: +(opens[i + 1] ?? 0), matches: +(matches[i + 1] ?? 0) })) };
}
export const answer = (status, body) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'cache-control': 'no-store', ...(body === null ? {} : { 'content-type': 'application/json' }) } });
