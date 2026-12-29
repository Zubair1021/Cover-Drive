// The whole soundtrack is synthesised: crowd, bat, ball, voices, stadium drums and menu music.
// Voices are built from glottal pulses through vowel formants and baked once into short 22 kHz mono buffers (about 1.3 MB in total).
import { clamp } from './math';

const SR = 22050;
type Vowel = [number, number, number];
const VOWELS: Record<string, Vowel> = { a: [760, 1220, 2550], e: [540, 1780, 2500], i: [320, 2200, 2900], o: [500, 900, 2450], u: [350, 760, 2300], ae: [680, 1650, 2450] };
interface Syllable { at: number; len: number; from: Vowel; to: Vowel; f0: number; f1: number; gain: number }

/** add one voice: a band-limited-ish glottal pulse and breath noise through three moving resonators */
function sing(out: Float32Array, syl: Syllable[], breath: number, loop: boolean) {
  for (const s of syl) {
    const n = Math.floor(s.len * SR), o = Math.floor(s.at * SR), y1 = [0, 0, 0], y2 = [0, 0, 0], g = [1, .62, .24]; let ph = Math.random(), last = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n, f = s.f0 + (s.f1 - s.f0) * u, vib = 1 + Math.sin(i / SR * 34 + o) * .012; ph += f * vib / SR; if (ph >= 1) ph -= 1; const saw = ph < .55 ? ph * ph * (1.65 - 2 * ph) * 5 : 0, x = saw - last + (Math.random() - .5) * breath; last = saw; let v = 0;
      for (let k = 0; k < 3; k++) { const F = s.from[k] + (s.to[k] - s.from[k]) * u, r = .972 - k * .012, c = 2 * r * Math.cos(2 * Math.PI * F / SR), y = x + c * y1[k] - r * r * y2[k]; y2[k] = y1[k]; y1[k] = y; v += y * g[k]; }
      const env = Math.min(1, u * 9) * Math.min(1, (1 - u) * 4.5), at = o + i; if (at < out.length) out[at] += v * env * s.gain; else if (loop) out[at - out.length] += v * env * s.gain;
    }
  }
}
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const normalise = (d: Float32Array, peak: number) => { let m = 0; for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i])); if (m > 0) for (let i = 0; i < d.length; i++) d[i] *= peak / m; };
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

/** what the player can switch on and off separately */
export interface Mix { music: boolean; ball: boolean; steps: boolean; crowd: boolean; calls: boolean }

export class Sound {
  mix: Mix = { music: true, ball: true, steps: true, crowd: true, calls: true };
  private ctx: AudioContext | null = null; private out!: GainNode; private verb!: ConvolverNode; private noise!: AudioBuffer; private claps!: AudioBuffer; private buf: Record<'babble' | 'roar' | 'ooh' | 'appeal' | 'yes' | 'no', AudioBuffer | null> = { babble: null, roar: null, ooh: null, appeal: null, yes: null, no: null };
  private bed!: GainNode; private tone!: BiquadFilterNode; private roarG!: GainNode; private musicG!: GainNode; private step16 = 0; private next16 = 0; private wantMusic = false; private drumsUntil = 0; private echo!: DelayNode; volume = .8;

  /** browsers only allow audio after a gesture; the first one also bakes the voices, a slice at a time */
  unlock() { if (this.dead) return; if (this.ctx) { if (this.ctx.state === 'suspended' && !this.held) void this.ctx.resume(); return; } try { this.ctx = new AudioContext({ latencyHint: 'interactive' }); } catch { return; } try { this.build(); } catch (e) { console.warn('Sound is unavailable', e); void this.ctx.close(); this.ctx = null; this.dead = true; return; } void this.bake(); }
  private dead = false;
  private held = false;
  private build() {
    const C = this.ctx!; this.out = C.createGain(); this.out.gain.value = this.volume; const lim = C.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 4; lim.attack.value = .003; lim.release.value = .18; this.out.connect(lim).connect(C.destination);
    this.noise = C.createBuffer(1, SR * 2, SR); const n = this.noise.getChannelData(0); for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
    const R = C.sampleRate, ir = C.createBuffer(2, Math.floor(R * .9), R); /* a convolver only accepts the device rate */ for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let y = 0; for (let i = 0; i < d.length; i++) { y += .3 * ((Math.random() * 2 - 1) - y); d[i] = y * Math.exp(-i / R * 5) * (i < R * .012 ? 0 : 1); } for (const [t, g] of [[.11, .5], [.19, .35], [.31, .2]]) d[Math.floor(R * (t + c * .013))] += g; } this.verb = C.createConvolver(); this.verb.buffer = ir; const vg = C.createGain(); vg.gain.value = .13; this.verb.connect(vg).connect(this.out);
    this.claps = C.createBuffer(1, SR * 3, SR); const cl = this.claps.getChannelData(0); for (let k = 0; k < 420; k++) { const at = Math.floor(Math.random() * cl.length), a = .05 + Math.random() ** 3 * .5, f = .3 + Math.random() * .5, d = 45 + Math.random() * 40; let y = 0, p = 0; for (let i = 0; i < 260; i++) { const w = Math.random() * 2 - 1; y += f * (w - y); const v = y - p; p = y; cl[(at + i) % cl.length] += v * a * Math.exp(-i / d); } } normalise(cl, .7);
    this.tone = C.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 700; this.bed = C.createGain(); this.bed.gain.value = 0; this.tone.connect(this.bed).connect(this.out); this.roarG = C.createGain(); this.roarG.gain.value = 0; const rl = C.createBiquadFilter(); rl.type = 'lowpass'; rl.frequency.value = 2600; this.roarG.connect(rl).connect(this.out); this.musicG = C.createGain(); this.musicG.gain.value = 0; const ml = C.createBiquadFilter(); ml.type = 'lowpass'; ml.frequency.value = 5200; this.musicG.connect(ml).connect(this.out); this.echo = C.createDelay(1); this.echo.delayTime.value = 60 / BPM * .75; const fb = C.createGain(), wet = C.createGain(); fb.gain.value = .32; wet.gain.value = .30; this.echo.connect(fb).connect(this.echo); this.echo.connect(wet).connect(this.musicG);
  }
  private async bake() {
    const C = this.ctx!, mk = (s: number) => C.createBuffer(1, Math.floor(s * SR), SR), names = Object.keys(VOWELS);
    const bab = mk(5), bd = bab.getChannelData(0); for (let v = 0; v < 34; v++) { const base = rnd(95, 235), S: Syllable[] = []; for (let t = rnd(0, .5); t < 5; ) { const len = rnd(.10, .26); S.push({ at: t, len, from: VOWELS[pick(names)], to: VOWELS[pick(names)], f0: base * rnd(.9, 1.25), f1: base * rnd(.8, 1.1), gain: rnd(.2, 1) ** 2 }); t += len + (Math.random() < .2 ? rnd(.3, 1.1) : rnd(.01, .06)); } sing(bd, S, .008, true); if (v % 3 === 0) await breathe(); } normalise(bd, .8); this.buf.babble = bab; this.loop(bab, this.tone, 1); this.loop(bab, this.tone, .83);
    const roar = mk(4), rd = roar.getChannelData(0); for (let v = 0; v < 46; v++) { const base = rnd(170, 400), S: Syllable[] = []; for (let t = rnd(0, 1.2); t < 4; ) { const len = rnd(.5, 1.6), w = pick(['a', 'ae', 'e', 'a']); S.push({ at: t, len, from: VOWELS[w], to: VOWELS[pick(['a', 'ae'])], f0: base * rnd(.95, 1.1), f1: base * rnd(.85, 1.15), gain: rnd(.3, 1) }); t += len * rnd(.7, 1.2); } sing(rd, S, .03, true); if (v % 2 === 0) await breathe(); } normalise(rd, .8); this.buf.roar = roar; this.loop(roar, this.roarG, 1); this.loop(roar, this.roarG, .88);
    const ooh = mk(1.7), od = ooh.getChannelData(0); for (let v = 0; v < 30; v++) { const f = rnd(130, 290); sing(od, [{ at: rnd(0, .16), len: rnd(1.0, 1.5), from: VOWELS.o, to: VOWELS.u, f0: f * 1.25, f1: f * .72, gain: rnd(.3, 1) }], .03, false); if (v % 4 === 0) await breathe(); } normalise(od, .8); this.buf.ooh = ooh;
    const ap = mk(1.3), ad = ap.getChannelData(0); for (let v = 0; v < 7; v++) { const f = rnd(190, 330), t = rnd(0, .09); sing(ad, [{ at: t, len: .30, from: VOWELS.a, to: VOWELS.u, f0: f, f1: f * 1.18, gain: 1 }, { at: t + .33, len: rnd(.55, .85), from: VOWELS.ae, to: VOWELS.a, f0: f * 1.42, f1: f * 1.12, gain: 1.1 }], .05, false); } normalise(ad, .8); this.buf.appeal = ap; await breathe();
    const yes = mk(.45), no = mk(.55); sing(yes.getChannelData(0), [{ at: 0, len: .34, from: VOWELS.i, to: VOWELS.e, f0: 190, f1: 240, gain: 1 }], .04, false); sing(no.getChannelData(0), [{ at: 0, len: .45, from: VOWELS.o, to: VOWELS.u, f0: 230, f1: 165, gain: 1 }], .04, false); normalise(yes.getChannelData(0), .8); normalise(no.getChannelData(0), .8); this.buf.yes = yes; this.buf.no = no;
  }
  private loop(b: AudioBuffer, to: AudioNode, rate: number) { const s = this.ctx!.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(0, Math.random() * b.duration); }

  setVolume(v: number) { this.volume = v; if (this.ctx) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, .05); }
  suspend(on: boolean) { this.held = on; if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()); }
  private get on() { return !!this.ctx && this.ctx.state === 'running' && this.volume > 0; }

  // ------------------------------------------------------------------ building blocks
  private shot(b: AudioBuffer | null, g: number, rate = 1, at = 0, dur = 0, offset = 0, wet = true, freq = 0, type: BiquadFilterType = 'lowpass', attack = .004) {
    if (!this.on || !b) return; const C = this.ctx!, s = C.createBufferSource(), a = C.createGain(), t = C.currentTime + at, D = dur || (b.duration - offset) / rate; s.buffer = b; s.playbackRate.value = rate; a.gain.setValueAtTime(.0001, t); a.gain.linearRampToValueAtTime(g, t + attack); a.gain.setValueAtTime(g, t + Math.max(attack, D * .55)); a.gain.linearRampToValueAtTime(.0001, t + D); let n: AudioNode = s; if (freq) { const f = C.createBiquadFilter(); f.type = type; f.frequency.value = freq; n = s.connect(f); } n.connect(a).connect(this.out); if (wet) a.connect(this.verb); if (D > b.duration - offset) s.loop = true; s.start(t, offset); s.stop(t + D + .05);
  }
  private hit(g: number, dur: number, f: number, type: BiquadFilterType, q = .8, at = 0, to: AudioNode = this.out, wet = true) { if (!this.on) return; const C = this.ctx!, s = C.createBufferSource(), fl = C.createBiquadFilter(), a = C.createGain(), t = C.currentTime + at; s.buffer = this.noise; fl.type = type; fl.frequency.value = f; fl.Q.value = q; a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(.0005, t + dur); s.connect(fl).connect(a).connect(to); if (wet) a.connect(this.verb); s.start(t, Math.random() * 1.5, dur + .03); }
  private tone1(f: number, g: number, dur: number, at = 0, type: OscillatorType = 'sine', slide = 1, to: AudioNode = this.out, wet = true) { if (!this.on) return; const C = this.ctx!, o = C.createOscillator(), a = C.createGain(), t = C.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f * slide), t + dur); a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(.0005, t + dur); o.connect(a).connect(to); if (wet) a.connect(this.verb); o.start(t); o.stop(t + dur + .02); }

  // ------------------------------------------------------------------ crowd
  /** called every frame with the crowd's excitement, 0..1 */
  private crowdT = 0;
  crowd(e: number) {
    if (!this.on) return; const t = this.ctx!.currentTime; if (t < this.crowdT) return; this.crowdT = t + .1; const v = this.mix.crowd ? 1 : 0;
    // between balls the ground is almost silent; people are only heard when something happens
    const k = clamp((e - .22) / .78, 0, 1); this.bed.gain.setTargetAtTime(v * (.012 + k * .07), t, v ? .5 : .08); this.tone.frequency.setTargetAtTime(600 + k * 1500, t, .4); this.roarG.gain.setTargetAtTime(v * k * k * .42, t, v ? (e > .5 ? .12 : .7) : .08);
  }
  /** the ground rises as the bowler runs in */
  rise(s: number) { if (!this.on || !this.mix.crowd) return; this.roarG.gain.setTargetAtTime(.05, this.ctx!.currentTime, s * .35); }
  crowdOoh(v: number) { if (!this.mix.crowd) return; this.shot(this.buf.ooh, .62 * v, rnd(.95, 1.05)); }
  appeal() { if (this.mix.calls) this.shot(this.buf.appeal, .85, rnd(.96, 1.05)); if (this.mix.crowd) this.shot(this.buf.roar, .18, 1.05, .25, 1.3, 0, true, 0, 'lowpass', .3); }
  boundary(six: boolean, home: boolean) { if (!this.mix.crowd) return; const v = home ? 1 : .5; this.shot(this.buf.roar, .62 * v, home ? 1.08 : .96, .05, six ? 4 : 3, .3, true, 0, 'lowpass', .28); this.shot(this.claps, .55 * v, 1, .35, 3.2, 0, true, 1500, 'bandpass', .4); if (home) this.horn(six); if (six) this.shot(this.buf.ooh, .35, 1.25, 0, 1); }
  /** the ball drops into the seats: a clatter, then the block round it goes up */
  stand(home: boolean) { if (this.mix.ball) { this.hit(.42, .06, 700, 'bandpass', 1); this.hit(.25, .10, 1900, 'bandpass', 1.2, .09); } if (this.mix.crowd) { this.shot(this.buf.roar, home ? .6 : .3, 1.2, .05, 2.6, .2, true, 0, 'lowpass', .08); this.shot(this.claps, .4, 1.08, .3, 2.6, 0, true, 1700, 'bandpass', .3); } }
  wicket(home: boolean) { if (!this.mix.crowd) return; if (home) { this.shot(this.buf.roar, .75, 1.14, 0, 3.4, .5, true, 0, 'lowpass', .1); this.shot(this.claps, .5, 1.04, .5, 3, 0, true, 1500, 'bandpass', .4); } else { this.shot(this.buf.ooh, .8, .84); this.shot(this.claps, .16, .95, 1.1, 2.4, 0, true, 1500, 'bandpass', .5); } }
  /** the ground erupts for its side, with a short bright tune over it */
  victory() {
    this.wicket(true); if (this.mix.crowd) { this.shot(this.buf.roar, .7, 1.1, 1.6, 4.5, .2, true, 0, 'lowpass', .5); this.shot(this.claps, .5, 1.02, 2.6, 5, 0, true, 1500, 'bandpass', .6); this.horn(true); } if (!this.on || !this.mix.music) return; this.drums(10);
    for (const [at, m, len] of [[.5, 62, .22], [.75, 66, .22], [1.0, 69, .22], [1.25, 74, .8], [2.05, 73, .22], [2.3, 74, .22], [2.55, 76, .5], [3.05, 78, 1.5]]) for (const [d, g] of [[0, .13], [-12, .08], [7, .035]]) this.note(440 * 2 ** ((m + d - 69) / 12), g, len, at, 'triangle', .02, .5, 2600);
  }
  /** a groan, scattered polite applause and a few slow falling notes */
  defeat() {
    if (this.mix.crowd) { this.shot(this.buf.ooh, .8, .82); this.shot(this.claps, .2, .94, 1.6, 5, 0, true, 1400, 'bandpass', .8); } if (!this.on || !this.mix.music) return;
    for (const [at, m, len] of [[.9, 69, .9], [1.8, 65, .9], [2.7, 64, .9], [3.6, 62, 2.4]]) for (const [d, g] of [[0, .10], [-12, .07], [-5, .03]]) this.note(440 * 2 ** ((m + d - 69) / 12), g, len, at, 'triangle', .08, .6, 1500);
  }
  firework() { if (!this.mix.crowd) return; this.hit(.20, .45, 150, 'lowpass', .7, .25); this.tone1(62, .16, .35, .25, 'sine', .6); this.hit(.03, .5, 4200, 'highpass', .6, .5); }
  /** stadium horn, a fifth and an octave */
  private horn(six: boolean) { if (!this.on) return; const C = this.ctx!, t0 = C.currentTime + .25; (six ? [0, .26, .52] : [0, .3]).forEach((d, i, all) => { const t = t0 + d, len = i === all.length - 1 ? .85 : .2, f = C.createBiquadFilter(), g = C.createGain(); f.type = 'lowpass'; f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(2100, t + .05); f.frequency.linearRampToValueAtTime(900, t + len); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.055, t + .03); g.gain.setValueAtTime(.05, t + len * .7); g.gain.linearRampToValueAtTime(.0001, t + len); f.connect(g); g.connect(this.out); g.connect(this.verb); const up = i === all.length - 1 ? 1.3348 : 1; for (const k of [1, 1.4983, 2]) for (const dt of [-5, 5]) { const o = C.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 220 * k * up; o.detune.value = dt; o.connect(f); o.start(t); o.stop(t + len + .02); } }); }
  /** stand drums between overs */
  drums(seconds: number) { if (this.on && this.mix.music) { this.drumsUntil = this.ctx!.currentTime + seconds; if (!this.wantMusic) this.next16 = this.ctx!.currentTime + .1; } }

  // ------------------------------------------------------------------ cricket
  /** willow on leather: a hard click, the blade's bending modes and the crack coming back off the stands */
  bat(q: number, sp: number) { if (!this.mix.ball) return; const p = clamp(sp / 32, .18, 1); this.hit(1.0 * p, .012, 3800, 'highpass', .7); this.hit(1.5 * p, .045, 1100 + q * 650, 'bandpass', 1.1); this.tone1(390 + q * 110, .62 * p, .085, 0, 'triangle', .78); this.tone1(1090 + q * 260, .28 * p * (.35 + q), .045); this.tone1(2300, .10 * p * q, .03); if (q < .45) { this.tone1(185, .32 * p, .11, .004, 'triangle', .7); this.hit(.35 * p, .06, 700, 'lowpass'); } if (q > .7 && p > .7) this.hit(.22, .09, 1500, 'bandpass', 1, .16); }
  swish() { if (!this.mix.ball) return; this.hit(.16, .17, 1000, 'bandpass', 1.2); this.hit(.10, .10, 2200, 'bandpass', 1.4, .05); }
  bounce(v: number) { if (!this.mix.ball) return; this.hit(.40 * v, .045, 420, 'lowpass'); this.tone1(135, .42 * v, .065, 0, 'sine', .55); this.hit(.10 * v, .02, 2500, 'highpass'); }
  pad() { if (!this.mix.ball) return; this.hit(.9, .07, 620, 'lowpass'); this.tone1(140, .55, .10, 0, 'sine', .6); this.hit(.3, .03, 1500, 'bandpass', 1); }
  glove(v: number) { if (!this.mix.ball) return; this.hit(.75 * v, .035, 1300, 'lowpass'); this.tone1(210, .34 * v, .05, 0, 'triangle', .65); this.hit(.14 * v, .02, 3000, 'highpass'); }
  stumps() { if (!this.mix.ball) return; for (const [f, a, g] of [[720, 0, .5], [930, .010, .42], [610, .045, .34], [1040, .085, .26], [800, .16, .16]]) { this.tone1(f, g, .085, a, 'triangle', .93); this.tone1(f * 2.71, g * .3, .04, a); this.hit(g * .6, .025, f * 3.2, 'bandpass', 2, a); } for (let k = 0; k < 4; k++) this.tone1(rnd(1200, 1700), .10, .05, .35 + k * rnd(.09, .16), 'triangle', .9); }
  throwBall() { if (!this.mix.ball) return; this.hit(.16, .15, 1300, 'bandpass', 1.3); }
  grunt() { if (!this.mix.calls) return; this.shot(this.buf.no, .12, 1.25, 0, .16, 0, false, 900); }
  /** boot on turf: a short soft thud with a little spike scrape */
  footstep(v: number) { if (!this.mix.steps) return; this.tone1(rnd(78, 92), .30 * v, .07, 0, 'sine', .6, this.out, false); this.hit(.05 * v, .03, 480, 'bandpass', 1.4, 0, this.out, false); }
  board() { if (!this.mix.ball) return; this.hit(.6, .10, 300, 'lowpass'); this.tone1(95, .5, .16, 0, 'sine', .6); this.hit(.2, .05, 1200, 'bandpass'); }
  call(yes: boolean) { if (!this.mix.calls) return; this.shot(yes ? this.buf.yes : this.buf.no, .30, rnd(.95, 1.1), 0, 0, 0, true, 2600); }

  // ------------------------------------------------------------------ interface
  tick() { this.tone1(1250, .045, .028, 0, 'triangle', .8, this.out, false); this.hit(.05, .012, 3000, 'highpass', .7, 0, this.out, false); }
  confirm() { this.tone1(420, .09, .07, 0, 'triangle', .7); this.hit(.35, .03, 1500, 'bandpass', 1.2); this.tone1(980, .05, .05, .015, 'triangle'); }
  coin() { for (const [f, g] of [[4180, .05], [5630, .035], [7210, .02]]) this.tone1(f, g, .75, 0, 'sine', .995); for (let k = 0; k < 9; k++) this.tone1(4180 + (k % 2) * 260, .012, .05, .08 + k * .085); this.tone1(3700, .05, .18, 1.0); this.tone1(3900, .03, .12, 1.12); }
  /** menu music on or off */
  setMusic(on: boolean) { if (this.wantMusic === on) return; this.wantMusic = on; if (this.ctx) { this.next16 = this.ctx.currentTime + .15; this.step16 = 0; } }
  /** schedule the music slightly ahead of time; call once per frame */
  pump() {
    if (!this.on) return; const t = this.ctx!.currentTime, playing = this.wantMusic && this.mix.music, stands = this.mix.music && t < this.drumsUntil; this.musicG.gain.setTargetAtTime(playing ? .62 : stands ? .34 : 0, t, playing || stands ? .5 : .25); if (!playing && !stands) { this.next16 = t + .05; return; } if (this.next16 < t - .5) this.next16 = t + .05;
    while (this.next16 < t + .16) { this.beat(this.step16, this.next16 - t); this.step16 = (this.step16 + 1) % 256; this.next16 += 60 / BPM / 4; }
  }
  /** one clean note: two or three pure partials with a soft start, no noise in it */
  private note(f: number, g: number, dur: number, at: number, type: OscillatorType, attack: number, echo = 0, cut = 0) {
    const C = this.ctx!, o = C.createOscillator(), a = C.createGain(), t = C.currentTime + Math.max(0, at); o.type = type; o.frequency.value = f; a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + attack); a.gain.setTargetAtTime(0, t + attack + dur * .35, dur * .28); let n: AudioNode = o; if (cut) { const l = C.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = cut; n = o.connect(l); } n.connect(a).connect(this.musicG); if (echo) { const e = C.createGain(); e.gain.value = echo; a.connect(e).connect(this.echo); } o.start(t); o.stop(t + attack + dur * 1.9);
  }
  /** sixteen bars in D: warm chords, a plucked figure over them, a tune in the second half, bass and a soft kick */
  private beat(n: number, at: number) {
    const s = n % 16, bar = Math.floor(n / 16), ch = CHORDS[bar % 4], hz = (m: number) => 440 * 2 ** ((m - 69) / 12), part = Math.floor(bar / 4);
    if (s === 0) { for (const m of ch.notes) for (const d of [-.05, .05]) this.note(hz(m + d), .040, 60 / BPM * 3.4, at, 'triangle', .30, 0, 1100); }
    const pluck = ch.notes, fig = [0, -1, 1, 2, -1, 1, 3, -1, 2, 1, -1, 2, 0, -1, 1, 2][s]; if (fig >= 0) this.note(hz((fig === 3 ? pluck[0] + 12 : pluck[fig]) + 12), s % 4 ? .050 : .072, .34, at, 'triangle', .006, .5, 3200);
    if ([0, 6, 8, 14].includes(s)) this.note(hz(ch.root + (s === 14 ? 7 : 0)), .26, s === 0 ? .55 : .30, at, 'sine', .012); if (s === 0 || s === 8) this.note(hz(ch.root + 12), .05, .4, at, 'triangle', .012, 0, 600);
    if (part > 0 && (s === 0 || s === 8 || (part > 1 && s === 11))) { const C = this.ctx!, o = C.createOscillator(), a = C.createGain(), t = C.currentTime + Math.max(0, at); o.frequency.setValueAtTime(118, t); o.frequency.exponentialRampToValueAtTime(46, t + .10); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(.42, t + .004); a.gain.exponentialRampToValueAtTime(.0006, t + .24); o.connect(a).connect(this.musicG); o.start(t); o.stop(t + .26); }
    if (part > 1) for (const [b, k, m, len] of TUNE) if (b === bar % 4 && k === s) { this.note(hz(m), .105, len * 60 / BPM, at, 'sine', .018, .6); this.note(hz(m + 12), .022, len * 60 / BPM * .6, at, 'sine', .012, .4); this.note(hz(m), .030, len * 60 / BPM, at, 'triangle', .02, 0, 2400); }
  }
}
const BPM = 100;
/** D, A, B minor, G */
const CHORDS = [{ root: 38, notes: [62, 66, 69] }, { root: 33, notes: [61, 64, 69] }, { root: 35, notes: [59, 62, 66] }, { root: 31, notes: [59, 62, 67] }];
/** [bar, sixteenth, note, beats] */
const TUNE: [number, number, number, number][] = [[0, 0, 78, 1.5], [0, 6, 76, .5], [0, 8, 74, 1], [0, 12, 81, 1], [1, 0, 76, 1.5], [1, 6, 78, .5], [1, 8, 76, 1], [1, 12, 73, 1], [2, 0, 74, 1.5], [2, 6, 76, .5], [2, 8, 78, 1], [2, 12, 74, 1], [3, 0, 71, 1.5], [3, 6, 74, .5], [3, 8, 76, 1], [3, 12, 78, 1]];
