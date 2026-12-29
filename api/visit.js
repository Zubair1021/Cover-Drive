// POST /api/visit {"what":"open"|"match","id":"<random>"} : the game reports that it was opened or that a match began
import { add, answer, connection } from './_store.js';
export async function POST(req) {
  const from = req.headers.get('origin'), host = req.headers.get('x-forwarded-host') ?? req.headers.get('host'); let same = false; try { same = !!from && new URL(from).host === host; } catch { /* not an address */ } if (!same) return answer(403, { error: 'Only the game itself may count visits.' });
  const text = await req.text(); let q; try { q = text.length < 200 ? JSON.parse(text) : null; } catch { q = null; }
  if (!q || !['open', 'match'].includes(q.what) || typeof q.id !== 'string' || !/^[a-z0-9-]{8,40}$/.test(q.id)) return answer(400, { error: 'Bad request.' });
  const db = connection(); if (!db) return answer(204, null);
  try { await add(db, q.what, q.id); } catch (e) { console.error('visit', e); return answer(502, { error: 'Could not save the visit.' }); } return answer(204, null);
}
