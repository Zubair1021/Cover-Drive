// Tells the site's own counter that the game was opened or a match began. No name, no address, no cookie: only a random number this browser made up.
const KEY = 'cover-drive.visitor';
export function count(what: 'open' | 'match') {
  if (!import.meta.env.PROD || /^(localhost|127\.|\[::1\])/.test(location.hostname)) return;
  try {
    if (what === 'open') { if (sessionStorage.getItem(KEY)) return; sessionStorage.setItem(KEY, '1'); }
    let id = localStorage.getItem(KEY); if (!id) localStorage.setItem(KEY, (id = crypto.randomUUID())); navigator.sendBeacon('/api/visit', JSON.stringify({ what, id }));
  } catch { /* storage is off: this visit is not counted */ }
}
