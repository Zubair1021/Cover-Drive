// Pictures are packed into the graphics card's own compressed format by the card itself, once, after loading: a quarter of the
// memory, nothing extra to download, and the picture stays the same to the eye. Cards without such a format keep the plain picture.
import * as THREE from 'three';

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; uniform sampler2D t; uniform int lod, srgb; out uvec4 o;
vec4 px(ivec2 p, ivec2 s){ vec4 c = texelFetch(t, min(p, s), lod); if (srgb > 0) c.rgb = mix(c.rgb * 12.92, 1.055 * pow(max(c.rgb, vec3(1e-6)), vec3(1. / 2.4)) - .055, step(vec3(.0031308), c.rgb)); return floor(c * 255. + .5); }
vec4 v[16]; vec4 lo, hi;
// the line through the sixteen colours: the long axis of their spread
void axis(){ vec4 m = vec4(0.); for (int i = 0; i < 16; i++) m += v[i]; m /= 16.; mat4 C = mat4(0.); vec4 far = vec4(0.); float fd = 0.; for (int i = 0; i < 16; i++) { vec4 d = v[i] - m; C += outerProduct(d, d); float l = dot(d, d); if (l > fd) { fd = l; far = d; } }
  if (fd < .01) { lo = hi = m; return; } vec4 a = far; for (int i = 0; i < 8; i++) { a = C * a; a /= max(max(abs(a.x), abs(a.y)), max(max(abs(a.z), abs(a.w)), 1e-6)); } a = normalize(a); float mn = 1e9, mx = -1e9; for (int i = 0; i < 16; i++) { float k = dot(v[i] - m, a); mn = min(mn, k); mx = max(mx, k); } lo = clamp(m + a * mn, 0., 255.); hi = clamp(m + a * mx, 0., 255.); }
// the ends that suit the chosen steps best
void refit(float w[16]){ float aa = 0., bb = 0., ab = 0.; vec4 A = vec4(0.), B = vec4(0.); for (int i = 0; i < 16; i++) { float b = w[i], a = 1. - b; aa += a * a; bb += b * b; ab += a * b; A += v[i] * a; B += v[i] * b; } float d = aa * bb - ab * ab; if (d < 1e-4) return; lo = clamp((A * bb - B * ab) / d, 0., 255.); hi = clamp((B * aa - A * ab) / d, 0., 255.); }
`;
const LOAD = 'ivec2 s = textureSize(t, lod) - 1, b = ivec2(gl_FragCoord.xy) * 4; for (int i = 0; i < 16; i++) v[i] = px(b + ivec2(i & 3, i >> 2), s); axis();';
/** BC7 mode 6: one line of sixteen steps with alpha, ends of 7 bits and a shared lowest bit */
const BC7 = `${HEAD}
const int W[16] = int[16](0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64);
uvec4 snap(vec4 c, out uint p, bool solid){ vec4 q1 = clamp(floor((c - 1.) * .5 + .5), 0., 127.), q0 = clamp(floor(c * .5 + .5), 0., 127.); vec4 d1 = q1 * 2. + 1. - c, d0 = q0 * 2. - c; bool one = solid || dot(d1, d1) <= dot(d0, d0); p = one ? 1u : 0u; return uvec4(one ? q1 : q0); }
void main(){ ${LOAD} bool solid = true; for (int i = 0; i < 16; i++) if (v[i].a < 254.5) solid = false; float best = 1e18; uvec4 E0, E1; uint P0, P1; int I[16];
  for (int r = 0; r < 4; r++) { uint p0, p1; uvec4 a = snap(lo, p0, solid), z = snap(hi, p1, solid); vec4 f0 = vec4(a * 2u + p0), f1 = vec4(z * 2u + p1), d = f1 - f0; float dd = max(dot(d, d), 1e-3), err = 0.; int id[16]; float w[16];
    for (int i = 0; i < 16; i++) { int g = int(clamp(dot(v[i] - f0, d) / dd * 15. + .5, 0., 15.)); float be = 1e18; int bi = g; for (int k = max(g - 1, 0); k <= min(g + 1, 15); k++) { vec4 c = floor((f0 * float(64 - W[k]) + f1 * float(W[k]) + 32.) / 64.) - v[i]; float e = dot(c, c); if (e < be) { be = e; bi = k; } } id[i] = bi; w[i] = float(W[bi]) / 64.; err += be; }
    if (err < best) { best = err; E0 = a; E1 = z; P0 = p0; P1 = p1; I = id; } refit(w); }
  if (I[0] > 7) { uvec4 e = E0; E0 = E1; E1 = e; uint p = P0; P0 = P1; P1 = p; for (int i = 0; i < 16; i++) I[i] = 15 - I[i]; }
  o = uvec4(64u | E0.r << 7 | E1.r << 14 | E0.g << 21 | E1.g << 28, E1.g >> 4 | E0.b << 3 | E1.b << 10 | E0.a << 17 | E1.a << 24 | P0 << 31, P1 | uint(I[0]) << 1, 0u); for (int i = 1; i < 8; i++) o.z |= uint(I[i]) << (i * 4); for (int i = 8; i < 16; i++) o.w |= uint(I[i]) << (i * 4 - 32); }`;
/** ASTC 4x4 for phones: one line of eight steps, full 8-bit ends, no alpha */
const ASTC = `${HEAD}
const int W[8] = int[8](0, 9, 18, 27, 37, 46, 55, 64);
void main(){ ${LOAD} float best = 1e18; uvec3 E0, E1; int I[16];
  for (int r = 0; r < 4; r++) { vec3 f0 = floor(lo.rgb + .5), f1 = floor(hi.rgb + .5), d = f1 - f0; float dd = max(dot(d, d), 1e-3), err = 0.; int id[16]; float w[16];
    for (int i = 0; i < 16; i++) { int g = int(clamp(dot(v[i].rgb - f0, d) / dd * 7. + .5, 0., 7.)); vec3 c = mix(f0, f1, float(W[g]) / 64.) - v[i].rgb; id[i] = g; w[i] = float(W[g]) / 64.; err += dot(c, c); }
    if (err < best) { best = err; E0 = uvec3(f0); E1 = uvec3(f1); I = id; } refit(w); }
  if (E1.r + E1.g + E1.b < E0.r + E0.g + E0.b) { uvec3 e = E0; E0 = E1; E1 = e; for (int i = 0; i < 16; i++) I[i] = 7 - I[i]; }
  o = uvec4(0x10053u | E0.r << 17 | E1.r << 25, E1.r >> 7 | E0.g << 1 | E1.g << 9 | E0.b << 17 | E1.b << 25, E1.b >> 7, 0u); // the steps are written backwards from the far end
  for (int i = 0; i < 16; i++) for (int k = 0; k < 3; k++) if ((I[i] >> k & 1) > 0) { int at = 127 - i * 3 - k; if (at > 95) o.w |= 1u << (at - 96); else o.z |= 1u << (at - 64); } }`;

const queue = new Map<THREE.Texture, { w: number; h: number }>();
/** Ask for an opaque picture to be packed. Not for those that keep unrelated data in their colours or have cut-out edges (kit masks, hair,
 * the pitch): a block has one line of colours, and those would show it. */
export function press<T extends THREE.Texture>(t: T): T { const { width: w, height: h } = t.image as { width: number; height: number }; queue.set(t, { w, h }); t.addEventListener('dispose', () => queue.delete(t)); return t; }

/** a picture drawn once with a canvas: the canvas is let go as soon as the card has it */
export function drawnOnce(c: HTMLCanvasElement) { const t = new THREE.CanvasTexture(c); t.onUpdate = () => { c.width = c.height = 0; }; return t; }

export class Press {
  private kind: 'bc7' | 'astc' | null; private prog: WebGLProgram | null = null; /** for the tests: megabytes saved so far */ saved = 0;
  constructor(private R: THREE.WebGLRenderer) {
    const g = R.getContext(); this.kind = g.getExtension('EXT_texture_compression_bptc') ? 'bc7' : g.getExtension('WEBGL_compressed_texture_astc') ? 'astc' : null;
    R.domElement.addEventListener('webglcontextrestored', () => location.reload()); // most streams live on the card only, so a card that lost them cannot go on
  }
  /** pack one waiting picture; called between two frames, so that loading several never holds up a single one */
  step() {
    const next = queue.entries().next().value; if (!next) return; const [t, { w, h }] = next; queue.delete(t); if (!this.kind || !w || w % 4 || h % 4) return; this.pack(t, w, h); this.R.resetState();
  }
  private build(g: WebGL2RenderingContext) {
    const p = g.createProgram(); for (const [k, s] of [[g.VERTEX_SHADER, '#version 300 es\nvoid main(){ gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }'], [g.FRAGMENT_SHADER, this.kind === 'bc7' ? BC7 : ASTC]] as const) { const q = g.createShader(k)!; g.shaderSource(q, s); g.compileShader(q); g.attachShader(p, q); g.deleteShader(q); }
    g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) { this.kind = null; g.deleteProgram(p); return null; } return p;
  }
  private pack(t: THREE.Texture, w: number, h: number) {
    const R = this.R, g = R.getContext() as WebGL2RenderingContext; if (g.isContextLost()) return; this.prog ??= this.build(g); if (!this.prog) return; R.initTexture(t); const P = R.properties.get(t) as { __webglTexture?: WebGLTexture }, from = P.__webglTexture; if (!from) return;
    const T = g.TEXTURE_2D, srgb = t.colorSpace === THREE.SRGBColorSpace, fmt = this.kind === 'bc7' ? (srgb ? 0x8E8D : 0x8E8C) : srgb ? 0x93D0 : 0x93B0, levels = t.generateMipmaps ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, bw = w / 4, bh = h / 4; R.resetState(); while (g.getError());
    const to = g.createTexture(), mid = g.createTexture(), fb = g.createFramebuffer(), buf = g.createBuffer(), vao = g.createVertexArray(); g.activeTexture(g.TEXTURE0);
    g.bindTexture(T, mid); g.texStorage2D(T, 1, g.RGBA32UI, bw, bh); g.bindFramebuffer(g.FRAMEBUFFER, fb); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, T, mid, 0); g.bindTexture(T, from); const keep = [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T, g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER].map((k) => [k, g.getTexParameter(T, k) as number]);
    g.bindTexture(T, to); g.texStorage2D(T, levels, fmt, w, h); for (const [k, x] of keep) g.texParameteri(T, k, x); const an = g.getExtension('EXT_texture_filter_anisotropic'); if (an && t.anisotropy > 1) g.texParameterf(T, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(t.anisotropy, R.capabilities.getMaxAnisotropy()));
    g.useProgram(this.prog); g.bindVertexArray(vao); g.uniform1i(g.getUniformLocation(this.prog, 't'), 0); g.uniform1i(g.getUniformLocation(this.prog, 'srgb'), srgb ? 1 : 0); const L = g.getUniformLocation(this.prog, 'lod'); g.bindBuffer(g.PIXEL_PACK_BUFFER, buf); g.bufferData(g.PIXEL_PACK_BUFFER, bw * bh * 16, g.STREAM_COPY);
    for (let i = 0; i < levels; i++) {
      const lw = Math.max(1, w >> i), lh = Math.max(1, h >> i), x = Math.ceil(lw / 4), y = Math.ceil(lh / 4); g.viewport(0, 0, x, y); g.bindTexture(T, from); g.uniform1i(L, i); g.drawArrays(g.TRIANGLES, 0, 3);
      g.bindBuffer(g.PIXEL_PACK_BUFFER, buf); g.readPixels(0, 0, x, y, g.RGBA_INTEGER, g.UNSIGNED_INT, 0); g.bindBuffer(g.PIXEL_PACK_BUFFER, null); g.bindTexture(T, to); g.bindBuffer(g.PIXEL_UNPACK_BUFFER, buf); g.compressedTexSubImage2D(T, i, 0, 0, lw, lh, fmt, x * y * 16, 0); g.bindBuffer(g.PIXEL_UNPACK_BUFFER, null);
    }
    const ok = g.getError() === g.NO_ERROR; g.deleteTexture(mid); g.deleteFramebuffer(fb); g.deleteBuffer(buf); g.deleteVertexArray(vao); if (!ok) { g.deleteTexture(to); this.kind = null; return; } // stay with the plain picture
    P.__webglTexture = to; g.deleteTexture(from); this.saved += w * h * 3 * (levels > 1 ? 4 / 3 : 1) / 1048576;
  }
}
