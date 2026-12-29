// Small building blocks shared by every panel.
export const el = (tag: string, cls = '', html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
const arrow = (d: number) => `<svg class="arr" viewBox="0 0 12 12" style="transform:rotate(${d}deg)" role="img" aria-label="${({ 0: 'Up', 90: 'Right', 180: 'Down', 270: 'Left' } as Record<number, string>)[d]} arrow"><path d="M6 1.500 10.500 7H7.300v3.700H4.700V7H1.500z" fill="currentColor"/></svg>`;
export const ARROW = { up: arrow(0), right: arrow(90), down: arrow(180), left: arrow(270) };
export const btn = (html: string, f: () => void, cls = '') => { const b = el('button', cls, html) as HTMLButtonElement; b.type = 'button'; b.onclick = (e) => { e.stopPropagation(); uiSound(/\bgo\b|next/.test(cls)); f(); }; return b; };
let uiSound: (strong: boolean) => void = () => {}; export const onUiClick = (f: typeof uiSound) => { uiSound = f; };
export const ICON = {
  pause: '<svg viewBox="0 0 20 20" fill="currentColor"><path d="M4 3h4v14H4zM12 3h4v14h-4z"/></svg>', cam: '<svg viewBox="0 0 20 20" fill="currentColor"><path d="M1 5h12v10H1zM14 9l5-3v8l-5-3z"/></svg>',
  prev: '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 1.500 3.500 6 8 10.500"/></svg>', help: '<svg viewBox="0 0 20 20" fill="currentColor"><path d="M1 4.500h18v11H1zM3 6.500v2h2v-2zm3.500 0v2h2v-2zm3.500 0v2h2v-2zm3.500 0v2H17v-2zM3 11v2.500h2V11zm3.500 0v2.500h7V11zM15 11v2.500h2V11z" fill-rule="evenodd"/></svg>', next: '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 1.500 8.500 6 4 10.500"/></svg>',
};
export const FIELD_NAMES = { attack: 'Attacking', balanced: 'Balanced', defend: 'Defensive', spin: 'Spread for spin', mine: 'Your own' };
