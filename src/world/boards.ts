// The LED boards round the boundary and the ribbon between the tiers: adverts while play goes on, then FOUR, SIX or WICKET
// sweeping round the ground from the place where it happened.
import * as THREE from 'three';
import { drawnOnce } from '../core/press';
import { VENUE } from './field';

export interface Ad { text: string; bg: string; fg: string }
export type BoardKind = 'four' | 'six' | 'out';
export interface BoardCue { kind: BoardKind; /** second line, such as the batter's name */ detail: string; /** direction seen from the middle, atan2(x, z) */ at: number; bg: string; accent: string }
/** black or white, whichever reads better on this colour */
export function inkOn(hex: string) { const c = new THREE.Color(hex); return .2126 * c.r + .7152 * c.g + .0722 * c.b > .30 ? '#0b0e12' : '#ffffff'; }
const WORD: Record<BoardKind, [string, number]> = { four: ['FOUR', 4], six: ['SIX', 6], out: ['WICKET', 1] };
const TW = 2048, TH = 256, GONE = 1.3;

const FRAG = `varying vec2 vU; uniform sampler2D uTex, uMsg; uniform float uT, uI, uE, uOff, uAt, uKind; uniform vec3 uC, uC2, uInk;
  float hh(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  void main(){
    vec2 au = vec2(-vU.x * 11. + uT * .018, vU.y); vec3 c = textureGrad(uTex, vec2(fract(au.x), au.y), dFdx(au) * .8, dFdy(au) * .8).rgb;
    if (uE >= 0.) {
      /* metres along the boards from where it happened; cabinets one metre wide switch over one after another */
      float m = (fract(vU.x - uAt + .5) - .5) * 440., far = (floor(abs(m)) + .5) / 220., lead = uE * 1.05 - far, tail = uOff < 0. ? 9. : far - uOff * 1.05;
      if (min(lead, tail) > 0.) {
        float w = fwidth(vU.x * 440.), v = vU.y, chev = (abs(m) + abs(v - .5) * 1.3 - uE * (uKind == 1. ? 3.2 : 7.5)) / 2.6, cf = fract(chev), ce = min(.25, w / 2.6), band = smoothstep(0., ce, cf) - smoothstep(.5, .5 + ce, cf);
        vec3 bg = mix(uC * .42, uC, band);
        if (uKind == 6.) { bg = mix(bg, mix(uC2 * .45, uC2, band), smoothstep(-.15, .15, sin(uE * 5.2))); }
        if (uKind == 1.) { bg = mix(vec3(.015, .012, .014), vec3(.62, .012, .02), band); }
        /* two lines take turns, rolling upwards */
        float k = max(0., uE - .9) / 2.4, roll = smoothstep(.86, 1., fract(k)), y = v - roll, line = mod(floor(k), 2.); if (y < 0.) { y += 1.; line = 1. - line; }
        vec2 tu = vec2(-vU.x * 22. + uE * .035, y * .5), q = textureGrad(uMsg, vec2(fract(tu.x), clamp(y, .02, .98) * .5 + (line < .5 ? .5 : 0.)), vec2(dFdx(tu.x), dFdx(v) * .5) * .8, vec2(dFdy(tu.x), dFdy(v) * .5) * .8).rg;
        bg *= 1. - .72 * q.g; c = mix(bg, uInk, q.r);
        /* glitter for a six, one white pulse for the first second of the others */
        if (uKind == 6.) c += vec3(1., .93, .7) * step(.975, hh(floor(vec2(vU.x * 3520., v * 8.)) + floor(uE * 9.) * 7.)) * (1. - max(q.r, smoothstep(0., .1, q.g))) * smoothstep(1.6, .4, w);
        c = mix(c, vec3(1.), .85 * exp(-lead * 26.)); if (uOff >= 0.) c = mix(c, vec3(1.), .7 * exp(-tail * 40.));
      }
    }
    /* the lamps themselves, 23 mm apart, and the joints between cabinets; both fade out where they would only shimmer */
    vec2 lp = vec2(vU.x * 18920., vU.y * 40.); vec2 lf = fwidth(lp), px = abs(fract(lp) - .5); float g = mix(smoothstep(.5, .28, max(px.x, px.y)) * .75 + .35, .84, smoothstep(.2, .6, max(lf.x, lf.y)));
    float jt = fract(vU.x * 440.), jf = fwidth(vU.x * 440.); g *= 1. - .4 * (1. - smoothstep(0., .008 + jf, min(jt, 1. - jt))) * (1. - smoothstep(.08, .4, jf));
    gl_FragColor = vec4((c + .006) * uI * g, 1.);
  }`;

export class Boards {
  readonly material: THREE.ShaderMaterial; private ads: THREE.Texture; private msg: THREE.CanvasTexture; private ctx: CanvasRenderingContext2D; private from = -1; private left = -1; private now = 0; private glow = new THREE.Color();
  constructor(ads: Ad[]) {
    this.ads = adTexture(ads); const c = document.createElement('canvas'); c.width = TW; c.height = TH; this.ctx = c.getContext('2d')!; this.msg = new THREE.CanvasTexture(c); this.msg.wrapS = THREE.RepeatWrapping; this.msg.anisotropy = 8;
    this.material = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uTex: { value: this.ads }, uMsg: { value: this.msg }, uI: { value: 1.6 }, uE: { value: -1 }, uOff: { value: -1 }, uAt: { value: 0 }, uKind: { value: 4 }, uC: { value: new THREE.Color() }, uC2: { value: new THREE.Color() }, uInk: { value: new THREE.Color('#fff') } }, vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: FRAG, side: THREE.DoubleSide });
    VENUE.uLed.value = this.ads;
    this.draw('WICKET', 1, '0123456789 ABCDEFGHIJKLMNOPQRSTUVWXYZ'); // letters cost most the first time, so that happens while the ground loads
  }
  /** start the show; it runs until `clear` */
  cue(q: BoardCue) {
    const u = this.material.uniforms, [word, kind] = WORD[q.kind]; this.from = this.now; this.left = -1; u.uKind.value = kind; u.uAt.value = ((q.at / (Math.PI * 2)) % 1 + 1) % 1; u.uC.value.set(q.bg); u.uC2.value.set(q.kind === 'six' ? '#d08a00' : q.accent); u.uInk.value.set(q.kind === 'four' ? inkOn(q.bg) : '#ffffff'); this.glow.set(q.kind === 'out' ? '#c40a12' : q.bg);
    this.draw(word, kind, q.detail);
  }
  /** back to the adverts: with a sweep, or at once when the pictures cut to something else */
  clear(now = false) { if (this.from < 0) return; if (now) this.from = this.left = -1; else if (this.left < 0) this.left = this.now; }
  get on() { return this.from >= 0 && this.left < 0; }
  /** letters in the red channel, a soft dark edge round them in the green one. A tile covers 20 m of board. */
  private draw(word: string, kind: number, detail: string) {
    const x = this.ctx, H = TH / 2, S = .76; x.globalCompositeOperation = 'source-over'; x.filter = 'none'; x.fillStyle = '#000'; x.fillRect(0, 0, TW, TH); x.globalCompositeOperation = 'lighter'; x.textBaseline = 'middle'; x.textAlign = 'center';
    const put = (t: string, cx: number, cy: number, px: number, wide: number) => { x.save(); x.translate(cx, cy); x.scale(S, 1); x.font = `900 ${px}px "Archivo Variable", Arial`; x.lineJoin = 'round'; for (const w of [26, 17, 9]) { x.strokeStyle = '#005000'; x.lineWidth = w; x.strokeText(t, 0, 0, wide / S); } x.fillStyle = '#f00'; x.fillText(t, 0, 0, wide / S); x.restore(); };
    const n = kind === 1 ? 2 : 4, w = TW / n; for (let i = 0; i < n; i++) put(kind !== 1 && i % 2 ? String(kind) : word, (i + .5) * w, H * .54, 122, w - 60); for (let i = 0; i < 2; i++) put(detail.toUpperCase(), (i + .5) * TW / 2, H * 1.54, 96, TW / 2 - 70);
    this.msg.needsUpdate = true;
  }
  update(t: number) {
    this.now = t; const u = this.material.uniforms; if (this.left >= 0 && t - this.left > GONE) this.from = this.left = -1; u.uT.value = t; u.uE.value = this.from < 0 ? -1 : t - this.from; u.uOff.value = this.left < 0 ? -1 : t - this.left;
    VENUE.uLedT.value = t * .018; const s = VENUE.uShow.value, k = this.from < 0 ? 0 : Math.min(1, (t - this.from) * 1.4) * (this.left < 0 ? 1 : Math.max(0, 1 - (t - this.left) * 1.1)); s.set(this.glow.r, this.glow.g, this.glow.b, k * .9);
  }
  dispose() { this.ads.dispose(); this.msg.dispose(); this.material.dispose(); if (VENUE.uLed.value === this.ads) VENUE.uLed.value = null; VENUE.uShow.value.w = 0; }
}
function adTexture(ads: Ad[]) { const t = drawnOnce(paintAds(ads)); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; return t; }
function paintAds(ads: Ad[]) {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 64; const x = c.getContext('2d')!, w = 2048 / ads.length; ads.forEach((a, i) => { x.fillStyle = a.bg; x.fillRect(i * w, 0, w, 64); x.fillStyle = a.fg; x.globalAlpha = .18; x.beginPath(); x.moveTo(i * w, 64); x.lineTo(i * w + 60, 0); x.lineTo(i * w + 90, 0); x.lineTo(i * w + 30, 64); x.fill(); x.globalAlpha = 1; x.font = '800 40px "Archivo Variable", Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(a.text, i * w + w / 2, 34, w - 40); });
  return c;
}
