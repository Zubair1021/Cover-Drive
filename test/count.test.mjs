import { afterEach, beforeEach, expect, test } from 'vitest';
import { POST } from '../api/visit.js'; import { GET } from '../api/stats.js'; import { connection, day } from '../api/_store.js';
import { fakeRedis } from './redis.mjs';
const old = { ...process.env }, net = globalThis.fetch; let db;
beforeEach(() => { db = fakeRedis(); process.env.KV_REST_API_URL = 'https://db.test'; process.env.KV_REST_API_TOKEN = 'x'; globalThis.fetch = async (_u, o) => new Response(JSON.stringify(db(JSON.parse(o.body)))); });
afterEach(() => { process.env = { ...old }; globalThis.fetch = net; });
const send = (body, origin = 'https://game.test') => POST(new Request('https://game.test/api/visit', { method: 'POST', headers: { ...(origin ? { origin } : {}), host: 'game.test' }, body: JSON.stringify(body) })), stats = async () => (await GET()).json();
test('people are counted once, visits and matches every time', async () => {
  for (const [what, id] of [['open', 'aaaaaaaa-1'], ['open', 'aaaaaaaa-1'], ['open', 'bbbbbbbb-2'], ['match', 'aaaaaaaa-1']]) expect((await send({ what, id })).status).toBe(204);
  const s = await stats(); expect([s.ready, s.people, s.visits, s.matches, s.days.length]).toEqual([true, 2, 3, 1, 14]); expect(s.days.at(-1)).toEqual({ day: day(), people: 2, visits: 3, matches: 1 }); expect(s.days[0].people).toBe(0);
});
test('other sites and odd requests are turned away', async () => {
  expect((await send({ what: 'open', id: 'aaaaaaaa-1' }, 'https://else.test')).status).toBe(403); expect((await send({ what: 'open', id: 'aaaaaaaa-1' }, null)).status).toBe(403);
  for (const q of [{ what: 'drop', id: 'aaaaaaaa-1' }, { what: 'open', id: 'a b' }, { what: 'open' }, { what: 'open', id: 'a'.repeat(300) }]) expect((await send(q)).status).toBe(400); expect((await stats()).visits).toBe(0);
});
test('without a database the game carries on and the page says so', async () => { delete process.env.KV_REST_API_URL; expect((await send({ what: 'open', id: 'aaaaaaaa-1' })).status).toBe(204); expect(await stats()).toEqual({ ready: false }); });
test('the day changes at midnight in Pakistan', () => { expect(day(0, Date.UTC(2026, 11, 29, 18, 59))).toBe('2026-12-29'); expect(day(0, Date.UTC(2026, 11, 29, 19, 1))).toBe('2026-12-30'); expect(day(1, Date.UTC(2026, 11, 31, 20))).toBe('2026-12-31'); });
test('the database is found under whatever prefix the dashboard gave it', () => { expect(connection({ STORAGE_KV_REST_API_URL: 'u', STORAGE_KV_REST_API_TOKEN: 't', STORAGE_KV_REST_API_READ_ONLY_TOKEN: 'r' })).toEqual({ url: 'u', token: 't' }); expect(connection({ A_KV_REST_API_URL: 'u', B_KV_REST_API_TOKEN: 't' })).toBe(null); });
