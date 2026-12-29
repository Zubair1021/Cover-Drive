// The handful of Redis commands the visit counter uses, in memory.
export function fakeRedis() {
  const H = new Map(), S = new Map(), at = (m, k, make) => { if (!m.has(k)) m.set(k, make()); return m.get(k); };
  const one = ([c, k, ...a]) => { switch (c) { case 'HINCRBY': { const h = at(H, k, () => new Map()); h.set(a[0], (h.get(a[0]) ?? 0) + +a[1]); return h.get(a[0]); } case 'HMGET': return a.map((f) => { const v = H.get(k)?.get(f); return v === undefined ? null : String(v); }); case 'PFADD': at(S, k, () => new Set()).add(a[0]); return 1; case 'PFCOUNT': return S.get(k)?.size ?? 0; case 'EXPIRE': return 1; default: throw new Error(c); } };
  return (cmds) => cmds.map((c) => ({ result: one(c) }));
}
