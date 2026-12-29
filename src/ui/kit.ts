// Small flat drawings made from the same data the 3D game uses: shirts, grounds and rating bars.
import { ratings, stars, Team, VenueInfo } from '../match/teams';

const SHIRT = 'M34 10 46 5q14 9 28 0l12 5 25 15-10 25-14-6v69q-27 8-54 0V44l-14 6L9 25Z';
let uid = 0;
/** a fern leaf: stem and paired leaflets, growing from (x, y) at `deg` */
const fern = (x: number, y: number, deg: number, len: number, c: string, o = .9) => `<g transform="translate(${x} ${y}) rotate(${deg})" fill="${c}" opacity="${o}"><path d="M0-.8h${len}v1.600H0z"/>${Array.from({ length: 11 }, (_, i) => { const u = (i + .6) / 11.6, w = len * .30 * Math.sin(Math.PI * (u * .92 + .06)) * (1 - u * .4), X = u * len; return `<path d="M${X} 0q${w * .7}-${w * .3} ${w * .9}-${w}q-${w * .75} ${w * .15}-${w * .9 + 2.6} ${w}zM${X} 0q${w * .7} ${w * .3} ${w * .9} ${w}q-${w * .75}-${w * .15}-${w * .9 + 2.6}-${w}z"/>`; }).join('')}</g>`;
/** the team shirt, seen from the front (or the back when a number is given) */
export function shirt(t: Team, number?: number) {
  const k = t.kit, id = `s${uid++}`, art = [
    `<path d="M0 0h42v120H0zM78 0h42v120H78z" fill="${k.secondary}"/><path d="M41 44v80M79 44v80" stroke="${k.accent}" stroke-width="1.6"/>`,
    `<path d="M0 0h120v36L60 52 0 36z" fill="${k.secondary}"/><path d="M0 37 60 53l60-16" fill="none" stroke="${k.accent}" stroke-width="2.500"/>`,
    Array.from({ length: 9 }, (_, i) => `<path d="M0 ${58 + i * 9}l120-${18}v${2 + i * .55}L0 ${60 + i * 9.55}z" fill="${k.secondary}"/>`).join(''),
    Array.from({ length: 6 }, (_, i) => `<path d="M0 ${84 - i * 13}l60 22 60-22v${7 - i}l-60 22-60-22z" fill="${k.secondary}"/>`).join(''),
    `${Array.from({ length: 15 }, (_, i) => `<path d="M${i * 8 + 2} 0h4v96h-4z" fill="${k.secondary}" opacity=".62"/>`).join('')}<path d="M33 46h5v80h-5zM82 46h5v80h-5z" fill="${k.accent}"/>`,
    `<path d="M0 0h120v44L0 74z" fill="${k.secondary}"/><path d="M0 78 120 48v5L0 83z" fill="#eef1f4"/><path d="M0 95 120 65v4L0 99zM0 108 120 78v5L0 113z" fill="#000" opacity=".22"/>`,
    Array.from({ length: 8 }, (_, i) => `<path d="M0 ${66 + i * 12}L120 ${26 + i * 12}v${3 + i * .9}L0 ${69 + i * 12.9}z" fill="${k.secondary}" opacity="${(.35 + i * .08).toFixed(2)}"/>`).join(''),
    `${Array.from({ length: 5 }, (_, i) => `<path d="M0 ${124 - i * 16}l12-9 12 9 12-9 12 9 12-9 12 9 12-9 12 9 12-9 12 9v40H0z" fill="${k.secondary}" opacity=".34"/>`).join('')}<path d="M33 46h5v80h-5zM82 46h5v80h-5z" fill="${k.accent}"/>`,
    fern(28, 118, -58, 74, k.secondary) + fern(66, 122, -52, 46, k.secondary, .6),
    `${fern(32, 112, -72, 54, k.secondary, .42)}${fern(32, 112, -30, 56, k.secondary, .42)}${fern(90, 84, -132, 46, k.secondary, .42)}${fern(88, 118, -112, 44, k.secondary, .42)}`,
    `<path d="M34 60l22-14 8 20zM64 66l24-22v34zM34 92l26-10-4 28zM60 82l28 8-14 22z" fill="${k.secondary}" opacity=".42"/><path d="M0 0h31v62H0zM89 0h31v62H89z" fill="${k.secondary}"/><path d="M31 0h2v62h-2zM87 0h2v62h-2z" fill="${k.accent}"/>`,
  ][k.pattern] ?? '';
  return `<svg class="shirt" viewBox="0 0 120 124" aria-hidden="true"><defs><clipPath id="${id}"><path d="${SHIRT}"/></clipPath><linearGradient id="${id}g" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".30"/><stop offset=".3" stop-color="#fff" stop-opacity=".10"/><stop offset=".62" stop-color="#000" stop-opacity=".02"/><stop offset="1" stop-color="#000" stop-opacity=".32"/></linearGradient></defs><g clip-path="url(#${id})"><path fill="${k.primary}" d="M0 0h120v124H0z"/>${art}<path fill="url(#${id}g)" d="M0 0h120v124H0z"/><path d="M36 60q7 24 1 52M83 58q-8 26-1 55M58 88q5 14 2 30" fill="none" stroke="#000" stroke-opacity=".13" stroke-width="2.400"/></g><path d="M46 5q14 11 28 0" fill="none" stroke="${k.accent}" stroke-width="4"/>${number !== undefined ? `<text x="60" y="88" text-anchor="middle" font-size="42" font-weight="850" font-stretch="75%" fill="${k.accent}">${number}</text>` : `<text x="60" y="68" text-anchor="middle" font-size="${t.name.length > 9 ? 9.5 : 12}" font-weight="800" font-stretch="85%" fill="${/^#(f|e)/.test(k.primary) ? k.accent : '#fff'}">${t.name.toUpperCase()}</text>`}</svg>`;
}
/** the ground from above, in its own seat colours */
export function ground(v: VenueInfo) {
  const p = v.pitch === 'Green' ? '#a9b06a' : v.pitch === 'Dry' ? '#c79c62' : '#d2bd8a'; const seg = Array.from({ length: 24 }, (_, i) => { const a = i / 24 * 6.2832, b = a + .235, P = (r: number, x: number) => `${(50 + Math.cos(x) * r).toFixed(1)} ${(50 + Math.sin(x) * r).toFixed(1)}`; return `<path d="M${P(48, a)}A48 48 0 0 1 ${P(48, b)}L${P(37, b)}A37 37 0 0 0 ${P(37, a)}Z" fill="${v.seats[i % 2]}"/>`; }).join('');
  return `<svg class="ground" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="49.500" fill="#1c232b"/>${seg}<circle cx="50" cy="50" r="34.500" fill="#3f7f34"/><path d="M27 24.500v51M37 18.500v63M47 15.700v68.600M57 16.300v67.400M67 20.200v59.600M77 28.500v43" stroke="#4b8f3d" stroke-width="5" opacity=".85"/><circle cx="50" cy="50" r="33.500" fill="none" stroke="#fff" stroke-width=".9"/><rect x="47.700" y="43" width="4.600" height="14" fill="${p}"/></svg>`;
}
const bar = (n: string, v: number) => `<div class="rate"><span>${n}</span><i><u style="width:${clampPct((v - 55) / 40)}%"></u></i><b>${v}</b></div>`;
const clampPct = (v: number) => Math.round(Math.max(.06, Math.min(1, v)) * 100);
export function teamFacts(t: Team) { const r = ratings(t), [b, w] = stars(t); return `${bar('Batting', r.bat)}${bar('Bowling', r.bowl)}<p class="watch">Watch ${b.name} and ${w.name}</p>`; }
