import * as THREE from 'three';
import { press } from '../core/press';
import { Body, PlayersMeta, unpackTracks } from './rig';
import { SHOTS } from './actions';
import { Motion, MotionData } from './motion';

export type Gear = 'none' | 'cap' | 'hat' | 'helmet';
export interface Outfit { gear: Gear; pads?: boolean; gloves?: 'bat' | 'keep' | null }
const url = (f: string) => `${import.meta.env.BASE_URL}assets/${f}`;
const bin = async (f: string) => { const r = await fetch(url(f)); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.arrayBuffer(); };

/** Shared vertex streams (uv, skinning, colour) are uploaded once; looks only add position + normal. */
export class PlayerAssets {
  meta!: PlayersMeta; motion!: Motion; kit!: THREE.Texture; kitN!: THREE.Texture; hair!: THREE.Texture;
  private shared!: { uv: THREE.BufferAttribute; j: THREE.BufferAttribute; w: THREE.BufferAttribute; c: THREE.BufferAttribute; index: Uint16Array };
  private looks = new Map<string, { body: Body; pos: THREE.BufferAttribute; nor: THREE.BufferAttribute; skin: THREE.Texture }>();
  private geos = new Map<string, THREE.BufferGeometry>(); private tl = new THREE.TextureLoader();

  async tex(f: string, srgb: boolean, aniso = 4) { const t = await this.tl.loadAsync(url(f)); t.flipY = false; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return /hair|kit\.webp/.test(f) ? t : press(t); }
  async loadShared() {
    const [meta, motion, sb, kit, kitN, hair, sw] = await Promise.all([fetch(url('players/players.json')).then((r) => r.json()), fetch(url('players/motion.json')).then((r) => r.json()), bin('players/shared.bin'), this.tex('players/kit.webp', false), this.tex('players/kit_n.webp', false), this.tex('players/hair.webp', false), bin('players/swings.bin').catch(() => null)]); if (sw) unpackTracks(new Int16Array(sw), Object.values(SHOTS).map((s) => s.clip));
    this.meta = meta; this.motion = new Motion(motion as MotionData, this.meta.bones.map((b) => b[0])); this.kit = kit; this.kitN = kitN; this.hair = hair;
    const n = this.meta.verts, dv16 = new Uint16Array(sb, 0, n * 8), dv8 = new Uint8Array(sb), uv = new Uint16Array(n * 2), j = new Uint8Array(n * 4), w = new Uint8Array(n * 4), c = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { uv[i * 2] = dv16[i * 8]; uv[i * 2 + 1] = dv16[i * 8 + 1]; for (let k = 0; k < 4; k++) { j[i * 4 + k] = dv8[i * 16 + 4 + k]; w[i * 4 + k] = dv8[i * 16 + 8 + k]; c[i * 4 + k] = dv8[i * 16 + 12 + k]; } }
    const free = (a: THREE.BufferAttribute) => { a.onUpload(function (this: { array: unknown }) { this.array = null as never; } as never); return a; };
    this.shared = { uv: free(new THREE.BufferAttribute(uv, 2, true)), j: free(new THREE.BufferAttribute(j, 4)), w: free(new THREE.BufferAttribute(w, 4, true)), c: free(new THREE.BufferAttribute(c, 4)), index: new Uint16Array(sb.slice(n * 16)) };
  }
  async loadLook(id: string) {
    if (this.looks.has(id)) return; const [b, skin] = await Promise.all([bin(`players/look_${id}.bin`), this.tex(`players/skin_${id}.webp`, true)]);
    const n = this.meta.verts, s16 = new Int16Array(b), s8 = new Int8Array(b), pos = new Int16Array(n * 4), nor = new Int8Array(n * 4);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { pos[i * 4 + k] = s16[i * 6 + k]; nor[i * 4 + k] = s8[i * 12 + 8 + k]; }
    this.looks.set(id, { body: new Body(this.meta, this.meta.looks.find((l) => l.id === id)!), pos: new THREE.BufferAttribute(pos, 4, true), nor: new THREE.BufferAttribute(nor, 4, true), skin });
  }
  look(id: string) { const l = this.looks.get(id); if (!l) throw new Error('look not loaded: ' + id); return l; }
  /** free looks that the next match does not need */
  retain(ids: Set<string>) { for (const [k, l] of this.looks) if (!ids.has(k)) { l.skin.dispose(); for (const [g, geo] of this.geos) if (g.startsWith(k + '|')) { for (const n of ['uv', 'skinIndex', 'skinWeight', 'aCol']) geo.deleteAttribute(n); /* shared streams stay on the GPU */ geo.dispose(); this.geos.delete(g); } this.looks.delete(k); } }

  geometry(look: string, o: Outfit, lod: number) {
    const key = `${look}|${o.gear}|${o.pads ? 1 : 0}|${o.gloves ?? ''}|${lod}`; let g = this.geos.get(key); if (g) return g;
    const L = this.look(look), hair = L.body.meta.hair, parts = ['head', 'arms', 'eyes', 'kit', 'shoes', 'collar', 'brow' + L.body.meta.brow, 'lash'];
    if (o.gloves === 'bat') parts.push('batGlove', 'gloveRollsLeft', 'gloveRollsRight', 'cuffLeft', 'cuffRight'); else if (o.gloves === 'keep') parts.push('keepGlove', 'keepCuffLeft', 'keepCuffRight'); else parts.push('hands');
    if (o.gear === 'helmet') parts.push('helmet', 'grille'); else if (o.gear !== 'none') { parts.push(o.gear); if (hair) parts.push('hairlow_' + hair); } else if (hair) parts.push('hair_' + hair);
    if (o.pads) parts.push('padLeft', 'padRight');
    const idx: number[] = []; g = new THREE.BufferGeometry();
    for (let grp = 0; grp < 3; grp++) { const st = idx.length; for (const p of parts) { const d = this.meta.parts[p]; if (d.g !== grp) continue; const [a, n] = d.l[lod]; for (let i = 0; i < n; i++) idx.push(this.shared.index[a + i]); } if (idx.length > st) g.addGroup(st, idx.length - st, grp); }
    g.setIndex(new THREE.BufferAttribute(Uint16Array.from(idx), 1)); g.setAttribute('position', L.pos); g.setAttribute('normal', L.nor); g.setAttribute('uv', this.shared.uv); g.setAttribute('skinIndex', this.shared.j); g.setAttribute('skinWeight', this.shared.w); g.setAttribute('aCol', this.shared.c);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.4); this.geos.set(key, g); return g;
  }
  /** bind matrix that also dequantises positions */
  bindMatrix() { const s = this.meta.posScale; return new THREE.Matrix4().makeScale(s, s, s).setPosition(0, this.meta.posY, 0); }
}
