// GET /api/stats : the totals and the last fourteen days, for the page at /stats
import { answer, connection, read } from './_store.js';
export async function GET() {
  const db = connection(); if (!db) return answer(200, { ready: false });
  try { return answer(200, { ready: true, ...(await read(db)) }); } catch (e) { console.error('stats', e); return answer(502, { error: 'Could not read the numbers.' }); }
}
