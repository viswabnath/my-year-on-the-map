// Draws the travel film on a canvas, one frame at a time. The same code plays the preview and makes the MP4.
import { modesOf, legs, modeText, rangeText, dateText, MON } from './trips.js';
export const W = 1080, H = 1920, FPS = 30;
let logo = null;
const C2D = globalThis.CanvasRenderingContext2D?.prototype; // older Safari has no roundRect
if (C2D && !C2D.roundRect) C2D.roundRect = function (x, y, w, h, r) { this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); };
const PI = Math.PI, ease = x => (x = Math.min(1, Math.max(0, x))) * x * (3 - 2 * x), lerp = (a, b, u) => a + (b - a) * u;
export const merc = p => { const r = p[0] * PI / 180; return [(p[1] + 180) / 360, (1 - Math.asinh(Math.tan(r)) / PI) / 2]; };
const latOf = v => Math.atan(Math.sinh(PI * (1 - 2 * v)));
const nf = n => Math.floor(n + 1e-6).toLocaleString('en-IN');

/* ---------- map pictures: bundled sheets of 4 x 4 tiles, then a public host for places outside the bundle ---------- */
const PACK = { 4: [0, 0, 3, 3], 5: [0, 0, 7, 7], 6: [10, 6, 12, 7], 7: [21, 12, 24, 15], 8: [43, 24, 49, 31] };
const REMOTE = [(z, x, y) => `https://raw.githubusercontent.com/freetiler/nasa-bluemarble/main/tiles/${z}/${x}/${y}.jpeg`, (z, x, y) => `https://cdn.jsdelivr.net/gh/freetiler/nasa-bluemarble@main/tiles/${z}/${x}/${y}.jpeg`];
const store = new Map();
let remoteFails = 0;
const inPack = (z, x, y) => { const b = PACK[z]; return b && x >> 2 >= b[0] && x >> 2 <= b[2] && y >> 2 >= b[1] && y >> 2 <= b[3]; };
const keyOf = (z, x, y) => inPack(z, x, y) ? `s${z}_${x >> 2}_${y >> 2}` : `t${z}_${x}_${y}`;
const img = (src, cors) => new Promise(ok => { const i = new Image(); if (cors) i.crossOrigin = 'anonymous'; const t = setTimeout(() => ok(null), 15000); i.onload = () => { clearTimeout(t); ok(i); }; i.onerror = () => { clearTimeout(t); ok(null); }; i.src = src; });
async function fetchKey(k) {
  if (store.has(k)) return;
  store.set(k, null);
  const [z, x, y] = k.slice(1).split('_').map(Number);
  if (k[0] === 's') { store.set(k, await img(`map/${z}_${x}_${y}.jpg`)); return; }
  for (const f of REMOTE) { if (remoteFails > 12) return; const i = await img(f(z, x, y), true); if (i) { store.set(k, i); return; } remoteFails++; }
}
export async function load(keys, tell) {
  const L = [...keys].filter(k => !store.has(k)); let n = 0; const q = L.slice();
  await Promise.all(Array.from({ length: 8 }, async () => { while (q.length) { await fetchKey(q.shift()); tell?.(++n / L.length); } }));
}
export function drop(keep) { for (const k of store.keys()) if (!keep.has(k) && !/^s[45]/.test(k)) store.delete(k); }
function blit(c, z, x, y, dx, dy, s = 256) { // one tile, or the matching part of a coarser one
  const n = 2 ** z; x = ((x % n) + n) % n; if (y < 0 || y >= n) return;
  for (let k = 0; z - k >= 4; k++) {
    const X = x >> k, Y = y >> k, i = store.get(keyOf(z - k, X, Y)); if (!i) continue;
    const q = 256 / 2 ** k, ox = (x - (X << k)) * q, oy = (y - (Y << k)) * q, p = inPack(z - k, X, Y);
    c.drawImage(i, (p ? (X & 3) * 256 : 0) + ox, (p ? (Y & 3) * 256 : 0) + oy, q, q, dx, dy, s, s); return;
  }
}

/* ---------- colours: as many as there are trips, far apart from each other ---------- */
function lab(r, g, b) { const f = v => v > .04045 ? ((v + .055) / 1.055) ** 2.4 : v / 12.92, h = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; r = f(r); g = f(g); b = f(b); const x = h((.4124 * r + .3576 * g + .1805 * b) / .9505), y = h(.2126 * r + .7152 * g + .0722 * b), z = h((.0193 * r + .1192 * g + .9505 * b) / 1.089); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; }
const FIRST = ['#FFD42E', '#FF5C52', '#38E1FF', '#FF5BD0', '#A6FF4D', '#FF9B2B', '#BBA0FF'];
export function palette(n) {
  if (n <= FIRST.length) return FIRST.slice(0, n);
  const P = []; for (let h = 0; h < 360; h += 6) for (const s of [.45, .62, .8, 1]) for (const v of [.82, .92, 1]) { const f = k => { const q = (k + h / 60) % 6; return v - v * s * Math.max(0, Math.min(q, 4 - q, 1)); }, c = [f(5), f(3), f(1)], l = lab(...c); if (l[0] > 58 && Math.hypot(l[1], l[2]) > 34) P.push({ c, l: [l[0] * .6, l[1], l[2]] }); }
  const D = (a, b) => Math.hypot(a.l[0] - b.l[0], a.l[1] - b.l[1], a.l[2] - b.l[2]), first = { l: lab(1, .83, .18).map((v, i) => i ? v : v * .6) };
  let I = [P.reduce((a, b) => D(a, first) < D(b, first) ? a : b)]; const m = P.map(p => D(p, I[0]));
  while (I.length < Math.min(n, P.length)) { let b = 0; m.forEach((v, i) => { if (v > m[b]) b = i; }); I.push(P[b]); P.forEach((p, i) => { m[i] = Math.min(m[i], D(p, P[b])); }); }
  const O = [I.shift()]; while (I.length) { const s = p => Math.min(...O.slice(-4).reverse().map((o, k) => D(p, o) / (1 + .6 * k))); const b = I.reduce((a, p) => s(p) > s(a) ? p : a); O.push(b); I = I.filter(p => p !== b); }
  const out = O.map(p => '#' + p.c.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('')); return Array.from({ length: n }, (_, i) => out[i % out.length]);
}

/* ---------- globe, drawn on the graphics chip ---------- */
const VS = '#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const FS = `#version 300 es
precision highp float;precision highp sampler2D;out vec4 o;
uniform vec2 S,c0,m0;uniform float R,wm,g,ppu;uniform sampler2D w,l6,l8;uniform vec4 b6,b8;uniform float a6,a8;
const float PI=3.14159265;
float edge(vec2 q){vec2 e=min(q,1.-q);return smoothstep(0.,.06,min(e.x,e.y));}
void main(){
 vec2 p=vec2(gl_FragCoord.x-S.x*.5,gl_FragCoord.y-S.y*.5);vec2 q=p/R;float r2=dot(q,q),rho=sqrt(r2),z=sqrt(max(1.-r2,1e-6));
 float a=c0.x,lat=asin(clamp(z*sin(a)+q.y*cos(a),-.9962,.9962)),lon=atan(q.x,z*cos(a)-q.y*sin(a));
 vec2 uv=vec2(lon/(2.*PI)+(c0.y+PI)/(2.*PI),.5-atanh(sin(lat))/(2.*PI));
 uv=mix(uv,m0+vec2(p.x,-p.y)/ppu,wm);
 vec3 c=texture(w,vec2(fract(uv.x),uv.y)).rgb;
 vec2 t=(uv-b6.xy)/b6.zw;if(a6>0.&&t.x>0.&&t.y>0.&&t.x<1.&&t.y<1.)c=mix(c,texture(l6,t).rgb,a6*edge(t));
 t=(uv-b8.xy)/b8.zw;if(a8>0.&&t.x>0.&&t.y>0.&&t.x<1.&&t.y<1.)c=mix(c,texture(l8,t).rgb,a8*edge(t));
 float lit=mix(clamp(.5+.72*(q.x*.38+q.y*.42+z*.82),0.,1.12),1.,g);c*=lit;
 float rim=pow(clamp((rho-.8)/.2,0.,1.),3.)*.55*(1.-g);c=mix(c,vec3(.47,.745,1.),rim);
 float m=mix(clamp((1.-rho)*R+.5,0.,1.),1.,wm),h=exp(-max(rho-1.,0.)/.035)*.75;
 vec3 glow=vec3(.275,.59,.92)*h;o=vec4(c*m+glow*(1.-m),max(m,h*(1.-m)));
}`;
class Globe {
  constructor() {
    this.cv = document.createElement('canvas'); this.cv.width = W; this.cv.height = H;
    const gl = this.gl = this.cv.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, alpha: true }); if (!gl) throw 0;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x)); return x; };
    const p = this.p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(p, 0, 'a'); const l = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
    this.u = {}; for (const n of ['S', 'c0', 'm0', 'R', 'wm', 'g', 'ppu', 'w', 'l6', 'l8', 'b6', 'b8', 'a6', 'a8']) this.u[n] = gl.getUniformLocation(p, n);
    this.big = gl.getParameter(gl.MAX_TEXTURE_SIZE) >= 4096;
  }
  tex(i, cv, name) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, (this.textures ||= [])[i] ||= gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, cv); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, i ? gl.CLAMP_TO_EDGE : gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.uniform1i(this.u[name], i); }
  prepare(home) {
    const s = this.big ? 256 : 128, c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = c.height = 16 * s; for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) blit(x, 4, i, j, i * s, j * s, s); this.tex(0, c, 'w');
    this.box = {}; for (const [z, i, n] of [[6, 1, 'l6'], [8, 2, 'l8']]) { const [a, b] = Globe.corner(home, z), c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 2048; for (let u = 0; u < 8; u++) for (let v = 0; v < 8; v++) blit(x, z, a + u, b + v, u * 256, v * 256); this.tex(i, c, n); this.gl.uniform4f(this.u['b' + z], a / 2 ** z, b / 2 ** z, 8 / 2 ** z, 8 / 2 ** z); }
  }
  static corner(home, z) { return home.map(v => Math.round(v * 2 ** z) - 4); }
  draw(v) {
    const { gl, u } = this; gl.viewport(0, 0, W, H); gl.uniform2f(u.S, W, H); gl.uniform2f(u.c0, v.lat, v.lon); const m = merc([v.lat * 180 / PI, v.lon * 180 / PI]); gl.uniform2f(u.m0, ...m);
    gl.uniform1f(u.R, v.R); gl.uniform1f(u.wm, v.wm); gl.uniform1f(u.g, ease(v.e / .6)); gl.uniform1f(u.ppu, v.ppu); gl.uniform1f(u.a6, ease((v.ppu / 16384 - .3) / .3)); gl.uniform1f(u.a8, ease((v.ppu / 65536 - .3) / .3)); gl.drawArrays(gl.TRIANGLES, 0, 3); return this.cv;
  }
}

/* ---------- small drawings ---------- */
const poly = (c, L) => { c.beginPath(); for (const [x, y] of L) c.lineTo(x, y); c.closePath(); c.fill(); };
export function icon(c, kind, x, y, sz, col, cut, rot = 0) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(sz / 24, sz / 24); c.translate(-12, -12); c.fillStyle = c.strokeStyle = col;
  const rr = (x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); }, dot = (x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
  if (kind === 'Air') poly(c, [[12, 1.5], [13.6, 4], [13.6, 9], [22.5, 14.6], [22.5, 17], [13.6, 14.2], [13.6, 19], [16.4, 21], [16.4, 22.6], [12, 21.4], [7.6, 22.6], [7.6, 21], [10.4, 19], [10.4, 14.2], [1.5, 17], [1.5, 14.6], [10.4, 9], [10.4, 4]]);
  else if (kind === 'Train') { rr(5, 2, 14, 16, 3.6); c.lineWidth = 1.9; c.lineCap = 'round'; c.beginPath(); c.moveTo(8.2, 19); c.lineTo(6, 22.2); c.moveTo(15.8, 19); c.lineTo(18, 22.2); c.stroke(); c.fillStyle = cut; rr(7.4, 5, 9.2, 5.6, 1.2); dot(8.9, 14.3, 1.35); dot(15.1, 14.3, 1.35); }
  else if (kind === 'Boat') { poly(c, [[2.5, 14], [21.5, 14], [18, 20.5], [6, 20.5]]); poly(c, [[11.2, 3], [11.2, 12.4], [4.6, 12.4]]); poly(c, [[12.8, 5], [12.8, 12.4], [18.4, 12.4]]); }
  else { poly(c, [[5.6, 11], [7.8, 5.6], [16.2, 5.6], [18.4, 11]]); rr(3, 10, 18, 7.6, 2); rr(4.4, 16.4, 3.4, 4, 1); rr(16.2, 16.4, 3.4, 4, 1); c.fillStyle = cut; poly(c, [[7.7, 10.2], [9.1, 7.1], [14.9, 7.1], [16.3, 10.2]]); dot(6.6, 13.7, 1.3); dot(17.4, 13.7, 1.3); }
  c.restore();
}
const font = (c, s, w = 700) => { c.font = `${w} ${s}px Poppins, "Segoe UI", sans-serif`; };
function text(c, x, y, s, size, { a = 1, col = '#fff', al = 'left', w = 700, halo = 0 } = {}) { if (a <= 0) return 0; font(c, size, w); c.globalAlpha = a; c.textAlign = al; if (halo) { c.lineJoin = 'round'; c.lineWidth = halo; c.strokeStyle = 'rgba(0,0,0,.6)'; c.strokeText(s, x, y); } c.fillStyle = col; c.fillText(s, x, y); const m = c.measureText(s).width; c.globalAlpha = 1; c.textAlign = 'left'; return m; }
function count(c, x, y, s, size, a) { font(c, size); c.globalAlpha = a; c.fillStyle = '#fff'; c.textAlign = 'center'; const cw = size * .61; for (const ch of s) { const w = /\d/.test(ch) ? cw : c.measureText(ch).width; c.fillText(ch, x + w / 2, y); x += w; } c.textAlign = 'left'; c.globalAlpha = 1; return x; }
const fitSize = (c, s, size, max) => { font(c, size); while (c.measureText(s).width > max && size > 30) { size -= 3; font(c, size); } return size; };
function short(c, s, size, max) { font(c, size); if (c.measureText(s).width <= max) return s; if (s.includes(' + ')) { const t = s.split(' + ').map(p => p.slice(0, 7)).join(' + '); if (c.measureText(t).width <= max) return t; } while (s.length > 3 && c.measureText(s + '…').width > max) s = s.slice(0, -1); return s.trim() + '…'; }

/* ---------- the film ---------- */
export const autoLength = n => Math.round(Math.min(59, Math.max(18, 11 + n * 1.85)));
export class Film {
  constructor(trips, home, o) {
    this.o = o; this.T = trips.map(t => ({ t, name: t.name, km: t.km, d: t.d, m: t.p.map(merc), md: modesOf(t), legs: legs(t), far: t.far / (t.p.length - 1), stops: t.stops.map(s => ({ n: s.n, m: merc(s.p) })) }));
    this.home = { n: home.name, m: merc(home.city) }; const T = this.T, n = T.length; this.col = palette(n);
    this.NF = Math.round((o.length || autoLength(n)) * FPS); const NF = this.NF;
    this.I = Math.round(Math.min(172, NF * .19)); this.O = Math.round(Math.min(250, Math.max(100, NF * .17))); this.HOLD = n > 12 ? 4 : 6;
    let S = NF - this.I - this.O - this.HOLD * n; if (S < 9 * n) { this.HOLD = 0; S = NF - this.I - this.O; }
    const times = {}; T.forEach(t => { times[t.name] = (times[t.name] || 0) + 1; });
    const w = T.map(t => Math.sqrt(Math.min(t.km, 6000)) ** .9 * (times[t.name] > 3 ? .75 : 1) + 3), sw = w.reduce((a, b) => a + b, 0);
    this.n = w.map(v => Math.max(1, Math.floor(v / sw * S))); let left = S - this.n.reduce((a, b) => a + b, 0); for (let i = 0; left > 0; i = (i + 1) % n, left--) this.n[i]++;
    this.F0 = []; let f = this.I; this.n.forEach(v => { this.F0.push(f); f += v + this.HOLD; });
    this.sum = [0]; T.forEach(t => this.sum.push(this.sum.at(-1) + t.km));
    this.by = {}; T.forEach(t => t.md.forEach((m, i) => { if (i) this.by[m] = (this.by[m] || 0) + t.d[i] - t.d[i - 1]; }));
    this.groups = [...new Set(T.map(t => t.name))].map(nm => { const J = T.map((t, j) => t.name === nm ? j : -1).filter(j => j >= 0); return { nm, J, km: J.reduce((s, j) => s + T[j].km, 0), ms: ['Air', 'Train', 'Road', 'Boat'].filter(m => J.some(j => T[j].legs.includes(m))) }; }).sort((a, b) => b.km - a.km);
    this.unit = 4096 * 64; this.paths = T.map(t => { const p = new Path2D(); t.m.forEach((q, i) => { if (i % 3 === 0 || i === t.m.length - 1) p.lineTo((q[0] - this.home.m[0]) * this.unit, (q[1] - this.home.m[1]) * this.unit); }); return p; });
    this.camera(); this.fades(); this.mos = [document.createElement('canvas'), document.createElement('canvas')];
  }
  state(f) {
    if (f < this.I) return [-1, 0, 0]; const T = this.T;
    for (let i = 0; i < T.length; i++) if (f < this.F0[i] + this.n[i] + this.HOLD) {
      let u = Math.min(1, (f - this.F0[i] + 1) / this.n[i]); const v = T[i].far, h = this.n[i] > 40 ? .09 : 0, e = x => .6 * Math.min(1, x) + .4 * ease(x), a = v * (1 - h);
      u = u < a ? v * e(u / a) : u < a + h ? v : v + (1 - v) * e((u - a - h) / ((1 - v) * (1 - h))); return [i, u * T[i].km, u];
    }
    return [T.length, 0, 0];
  }
  pos(i, k) { const t = this.T[i], x = Math.min(t.m.length - 1, Math.max(0, k / t.km * (t.m.length - 1))), j = Math.min(t.m.length - 2, Math.floor(x)); return [lerp(t.m[j][0], t.m[j + 1][0], x - j), lerp(t.m[j][1], t.m[j + 1][1], x - j)]; }
  camera() {
    const box = L => { let a = [9, 9], b = [-9, -9]; for (const q of L) for (const c of [0, 1]) { a[c] = Math.min(a[c], q[c]); b[c] = Math.max(b[c], q[c]); } return [a, b]; };
    const wu = km => km / (40075 * Math.cos(latOf(this.home.m[1]))), MIN = wu(210);
    this.view = this.T.map(t => { const [a, b] = box(t.m), w = b[0] - a[0], h = b[1] - a[1], fit = Math.max(MIN, w * 1.6, h * 1080 / 845 * 1.2), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return fit <= wu(560) ? { mid, w: fit, wt: 0, dy: 45 } : { mid, w: Math.max(wu(430), fit * .55), wt: .82, dy: 130 }; });
    const N = Math.min(14, this.groups.length); this.rows = N > 7 ? Math.ceil(N / 2) : N; this.top = 1590 - this.rows * 60 - 26;
    const [a, b] = box(this.T.flatMap(t => t.m)), y0 = 590, y1 = this.top - 50, EW = Math.max(MIN * 1.4, (b[0] - a[0]) * 1080 / 700, (b[1] - a[1]) * 1080 / (y1 - y0)), end = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + (960 - (y0 + y1) / 2) / 1080 * EW];
    const per = this.n.reduce((x, y) => x + y, 0) / this.T.length, sg = Math.min(14, Math.max(4, per * .27)), K = Math.ceil(sg * 3.2), g = []; let gs = 0; for (let i = -K; i <= K; i++) { g.push(Math.exp(-.5 * (i / sg) ** 2)); gs += g.at(-1); }
    const tg = []; for (let f = -K; f < this.NF + K; f++) { const [i, k] = this.state(Math.max(0, Math.min(this.NF - 1, f))); if (i < 0) tg.push([this.view[0].wt ? this.home.m[0] : lerp(this.home.m[0], this.view[0].mid[0], .6), this.view[0].wt ? this.home.m[1] : lerp(this.home.m[1], this.view[0].mid[1], .6), Math.log(this.view[0].w)]); else if (i >= this.T.length) tg.push([...end, Math.log(EW)]); else { const v = this.view[i], p = this.pos(i, k); tg.push([lerp(v.mid[0], p[0], v.wt), lerp(v.mid[1], p[1], v.wt) + v.dy / 1080 * v.w, Math.log(v.w)]); } }
    this.cam = []; for (let f = 0; f < this.NF; f++) { const s = [0, 0, 0]; for (let i = 0; i <= 2 * K; i++) for (const c of [0, 1, 2]) s[c] += tg[f + i][c] * g[i]; this.cam.push([s[0] / gs, s[1] / gs, Math.exp(s[2] / gs)]); }
  }
  gview(f) {
    const [cx, cy, w] = this.cam[this.I], la1 = latOf(cy), lo1 = (cx * 2 - 1) * PI, R1 = W / w / (2 * PI * Math.cos(la1)), R0 = 468, Z0 = this.I * .49, Z1 = this.I * .94, e = ease((f - Z0) / (Z1 - Z0)), R = Math.exp(lerp(Math.log(R0), Math.log(R1), e)), q = (1 / R - 1 / R1) / (1 / R0 - 1 / R1);
    let u = Math.min(1, f / (this.I * .45)); u = 1 - (1 - u) ** 3; const hla = latOf(this.home.m[1]), hlo = (this.home.m[0] * 2 - 1) * PI, la0 = hla * lerp(.7, .92, u), lo0 = hlo - lerp(1.25, 0, u), km = W / R * 6371;
    const lat = la1 + (la0 - la1) * q, lon = lo1 + (lo0 - lo1) * q; return { lat, lon, R, e, wm: ease((1000 - km) / 600), ppu: R * 2 * PI * Math.cos(lat), km };
  }
  gproj(v, p) { const lon = (p[0] * 2 - 1) * PI - v.lon, lat = latOf(p[1]), a = v.lat, ox = v.R * Math.cos(lat) * Math.sin(lon), oy = -v.R * (Math.cos(a) * Math.sin(lat) - Math.sin(a) * Math.cos(lat) * Math.cos(lon)), m = merc([a * 180 / PI, v.lon * 180 / PI]); return [lerp(ox, (p[0] - m[0]) * v.ppu, v.wm) + W / 2, lerp(oy, (p[1] - m[1]) * v.ppu, v.wm) + H / 2]; }
  level(ppu) { const zf = Math.log2(ppu / 256) - .35; return [Math.min(8, Math.max(4, Math.ceil(zf))), Math.min(1, (zf - Math.ceil(zf) + 1) / .35)]; }
  range(cx, cy, ppu, z) { const n = 2 ** z, w = W / ppu / 2, h = H / ppu / 2; return [Math.floor((cx - w) * n), Math.floor((cy - h) * n), Math.floor((cx + w) * n), Math.floor((cy + h) * n)]; }
  keys() { // every map picture this film needs
    const K = new Set(); const add = (z, x, y) => { const n = 2 ** z; if (y >= 0 && y < n) K.add(keyOf(z, ((x % n) + n) % n, y)); };
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) add(4, i, j);
    for (const z of [6, 8]) { const [a, b] = Globe.corner(this.home.m, z); for (let u = 0; u < 8; u++) for (let v = 0; v < 8; v++) add(z, a + u, b + v); }
    for (let f = this.I; f < this.NF; f += 2) { const [cx, cy, w] = this.cam[f], ppu = W / w, [z, al] = this.level(ppu); for (const q of al < 1 && z > 4 ? [z, z - 1] : [z]) { const r = this.range(cx, cy, ppu, q); for (let x = r[0]; x <= r[2]; x++) for (let y = r[1]; y <= r[3]; y++) add(q, x, y); } }
    return K;
  }
  async ready(tell) { const K = this.keys(); await load(K, tell); drop(K); this.mosKey = []; try { this.globe = Film.globe ||= new Globe(); this.globe.prepare(this.home.m); } catch { this.globe = null; } await Promise.all([700, 500, 400].map(w => document.fonts.load(`${w} 40px Poppins`).catch(() => 0))); logo ||= await img('onemark-mark-white.png'); }
  fades() { // darker top and bottom, so the words stay readable; and a star field
    const s = this.shade = document.createElement('canvas'); s.width = 4; s.height = H; const c = s.getContext('2d'); for (let y = 0; y < H; y++) { c.fillStyle = `rgba(0,4,14,${.62 * Math.max(0, Math.min(1, (560 - y) / 560)) ** 1.1 + .66 * Math.max(0, Math.min(1, (y - 1330) / 590))})`; c.fillRect(0, y, 4, 1); }
    const k = this.stars = document.createElement('canvas'); k.width = W; k.height = H; const x = k.getContext('2d'); x.fillStyle = '#03050c'; x.fillRect(0, 0, W, H); let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(255,255,250,${.15 + .75 * rnd() ** 1.6})`; const d = rnd() > .93 ? 2.6 : 1.4; x.fillRect(rnd() * W, rnd() * H, d, d); }
  }
  map(c, cx, cy, ppu) {
    const [z, al] = this.level(ppu); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    (al < 1 && z > 4 ? [[z - 1, 1, 1], [z, al, 0]] : [[z, 1, 0]]).forEach(([q, a, slot]) => {
      const r = this.range(cx, cy, ppu, q), key = q + ':' + r, m = this.mos[slot]; if (this.mosKey[slot] !== key) { const w = (r[2] - r[0] + 1) * 256, h = (r[3] - r[1] + 1) * 256; if (m.width < w || m.height < h) { m.width = Math.max(m.width, w); m.height = Math.max(m.height, h); } const x = m.getContext('2d'); for (let i = r[0]; i <= r[2]; i++) for (let j = r[1]; j <= r[3]; j++) blit(x, q, i, j, (i - r[0]) * 256, (j - r[1]) * 256); this.mosKey[slot] = key; }
      const n = 2 ** q * 256, k = ppu / n, w = (r[2] - r[0] + 1) * 256, h = (r[3] - r[1] + 1) * 256; c.globalAlpha = a; c.drawImage(m, 0, 0, w, h, (r[0] * 256 - cx * n) * k + W / 2, (r[1] * 256 - cy * n) * k + H / 2, w * k, h * k); c.globalAlpha = 1;
    });
  }
  place(c, i, s, X, start) { // which side of its dot a label sits on, fixed for the whole trip
    const o = (this.sides ||= {}), k = i + (start ? 'h' : s.n); if (o[k]) return o[k]; font(c, 36, 700); const w = c.measureText(s.n).width, cam = this.cam[Math.round(this.F0[i] + this.n[i] * (start ? .06 : this.T[i].far))], x = (s.m[0] - cam[0]) * W / cam[2] + W / 2, other = start ? this.T[i].stops[0].m : this.home.m, dx = s.m[0] - other[0], dy = s.m[1] - other[1];
    const order = Math.abs(dx) > Math.abs(dy) * .7 ? (dx > 0 ? ['r', 't', 'b', 'l'] : ['l', 't', 'b', 'r']) : dy > 0 ? ['b', 'r', 'l', 't'] : ['t', 'r', 'l', 'b'];
    return o[k] = order.find(q => { const L = q === 'r' ? x + 44 : q === 'l' ? x - 44 - w : x - w / 2; return L > 20 && L + w < W - 20; }) || (x < W / 2 ? 'r' : 'l');
  }
  label(c, x, y, n, side, a, home, clear = 0) {
    if (a <= .01) return; c.globalAlpha = a; for (const [r, f] of [[12, 'rgba(0,0,0,.6)'], [9, '#fff'], ...(home ? [[4, '#0d1a33']] : [])]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = f; c.fill(); }
    const g = 26 + clear, [dx, dy, al] = { r: [g, 12, 'left'], l: [-g, 12, 'right'], t: [0, -28 - clear, 'center'], b: [0, 52 + clear, 'center'] }[side]; font(c, 36, 700); const w = c.measureText(n).width, l0 = x + dx - (al === 'right' ? w : al === 'center' ? w / 2 : 0), l = x > -20 && x < W + 20 ? Math.max(18, Math.min(W - 18 - w, l0)) : l0; text(c, l, y + dy, n, 36, { a, halo: 7 });
  }
  draw(c, f) {
    f = Math.max(0, Math.min(this.NF - 1, Math.round(f))); const { T, I, O, NF, o } = this, NT = T.length, [i, k, u] = this.state(f), [cx, cy, cw] = this.cam[f], ppu = W / cw, live = i >= 0 && i < NT; let X = p => [(p[0] - cx) * ppu + W / 2, (p[1] - cy) * ppu + H / 2];
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; let v = null;
    if (i < 0) { v = this.gview(f); if (this.globe) { X = p => this.gproj(v, p); c.drawImage(this.stars, 0, 0); c.drawImage(this.globe.draw(v), 0, 0); } else { const w = Math.min(.5, W / v.ppu), P = [(v.lon / PI + 1) / 2, merc([v.lat * 180 / PI, 0])[1]], pp = W / w; this.map(c, ...P, pp); X = p => [(p[0] - P[0]) * pp + W / 2, (p[1] - P[1]) * pp + H / 2]; } c.globalAlpha = ease((v.e - .45) / .5); c.drawImage(this.shade, 0, 0, W, H); c.globalAlpha = 1; }
    else { this.map(c, cx, cy, ppu); c.drawImage(this.shade, 0, 0, W, H); }
    const oe = i === NT ? ease((f - (NF - O) - O * .06) / (O * .16)) : 0;
    if (oe > 0) { const g = c.createLinearGradient(0, 0, 0, 660); g.addColorStop(0, 'rgba(0,6,20,.72)'); g.addColorStop(.72, 'rgba(0,6,20,.6)'); g.addColorStop(1, 'rgba(0,6,20,0)'); c.globalAlpha = oe; c.fillStyle = g; c.fillRect(0, 0, W, 660); c.globalAlpha = 1; }
    /* finished trips */
    c.lineJoin = c.lineCap = 'round'; const s = ppu / this.unit, stroke = (p, col, lw, a) => { c.globalAlpha = a; c.strokeStyle = col; c.lineWidth = lw / s; c.stroke(p); };
    for (let j = 0; j < Math.min(NT, Math.max(0, i)); j++) { const off = (j - (NT - 1) / 2) * Math.min(4, 44 / NT) * oe, h = X(this.home.m); c.setTransform(s, 0, 0, s, h[0] + off * .8, h[1] + off * .6); stroke(this.paths[j], '#000', 5.4 + .6 * oe, (.38 + .62 * oe) * .5); stroke(this.paths[j], this.col[j], 3.2 + .8 * oe, .38 + .62 * oe); } c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1;
    /* current trip */
    if (live) { const t = T[i], e = Math.floor(k / t.km * (t.m.length - 1)), col = this.col[i]; c.beginPath(); for (let q = 0; q <= e; q++) if (q % 2 === 0 || q === e) c.lineTo(...X(t.m[q])); c.lineTo(...X(this.pos(i, k))); for (const [lw, st, a] of [[37, col, .1], [24, col, .16], [13, '#000', .5], [8, col, 1]]) { c.lineWidth = lw; c.strokeStyle = st; c.globalAlpha = a; c.stroke(); } c.globalAlpha = 1; }
    /* place names */
    if (i < NT) {
      const box = (x, y) => live ? ease((1335 - y) / 50) * ease((y - 480) / 40) * ease((x + 30) / 40) * ease((W + 30 - x) / 40) : ease((v.e - .3) / .4), [x, y] = X(this.home.m), i0 = Math.max(0, i); this.label(c, x, y, this.home.n, this.place(c, i0, this.home, X, true), box(x, y), true, live && (u < .08 || u > .92) ? 18 : 0);
      if (live) for (const q of T[i].stops) if (Math.hypot(q.m[0] - this.home.m[0], q.m[1] - this.home.m[1]) * ppu > 40) { const [x, y] = X(q.m); this.label(c, x, y, q.n, this.place(c, i, q, X), box(x, y) * ease((f - this.F0[i] + 2) / 10), false, 18); }
    }
    if (live) { // the moving marker
      const p = this.pos(i, k), [x, y] = X(p), m = T[i].md[Math.min(T[i].md.length - 1, Math.round(k / T[i].km * (T[i].md.length - 1)))], ph = f % 36 / 36, col = this.col[i]; c.globalAlpha = .7 * (1 - ph); c.lineWidth = 4; c.strokeStyle = col; c.beginPath(); c.arc(x, y, 32 + 34 * ph, 0, 7); c.stroke(); c.globalAlpha = 1; for (const [r, q] of [[34, col], [28, '#fff']]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = q; c.fill(); }
      let rot = 0; if (m === 'Air') { const a = this.pos(i, Math.max(0, k - 12)), b = this.pos(i, Math.min(T[i].km, k + 12)); rot = Math.atan2(b[1] - a[1], b[0] - a[0]) + PI / 2; } icon(c, m, x, y, 38, '#0d1729', '#fff', rot);
      /* heading */
      const ha = ease((f - this.F0[i] + 3) / 8) * (f > this.F0[i] + this.n[i] - 3 ? 1 - ease((f - this.F0[i] - this.n[i] - this.HOLD + 4) / 4) : 1); c.globalAlpha = ha; c.fillStyle = col; c.fillRect(72, 238, 10, 142); c.globalAlpha = 1;
      text(c, 108, 268, o.dates ? `Trip ${i + 1} of ${NT}   ${T[i].t.hand ? MON[T[i].t.month - 1] || '' : rangeText(T[i].t.a, T[i].t.b, o.off)}` : o.year ? `${o.year}   Trip ${i + 1} of ${NT}` : `Trip ${i + 1} of ${NT}`, 38, { a: ha, col }); text(c, 104, 366, T[i].name, fitSize(c, T[i].name, 92, 890), { a: ha }); let ix = 108; for (const q of new Set(T[i].legs)) { c.globalAlpha = ha; icon(c, q, ix + 19, 426, 44, '#fff', '#10182a'); ix += 52; } c.globalAlpha = 1; text(c, ix + 6, 439, modeText(T[i].t), 38, { a: ha, halo: 4 });
    }
    if (i < 0) { const a = ease((f - I * .06) / (I * .1)) * (1 - ease((f - I * .52) / (I * .1))); text(c, W / 2, 330, o.title, fitSize(c, o.title, 118, 940), { a, al: 'center', halo: 6 }); if (o.year) text(c, W / 2, 408, String(o.year), 46, { a, al: 'center', w: 500, halo: 6 }); }
    /* counter */
    if (i >= 0 && oe < 1) {
      const a = ease((f - I + 2) / 10) * (1 - oe), x = count(c, 66, 1530, nf(this.sum[Math.min(i, NT)] + (live ? k : 0)), 170, a); text(c, x + 18, 1530, 'km', 68, { a });
      if (live) text(c, 74, 1378, o.dates && !T[i].t.hand ? dateText(T[i].t.tm[Math.round(k / T[i].km * (T[i].t.tm.length - 1))], o.off) : short(c, u <= T[i].far ? `${this.home.n} to ${T[i].name}` : `${T[i].name} to ${this.home.n}`, 42, 930), 42, { a, halo: 5 });
      const gp = NT > 40 ? 1 : NT > 12 ? 4 : 8, bw = (W - 150 - (NT - 1) * gp) / NT; for (let j = 0; j < NT; j++) { const x0 = 74 + j * (bw + gp), q = j < i ? 1 : j === i ? u : 0; c.globalAlpha = .22 * a; c.fillStyle = '#fff'; c.fillRect(x0, 1574, bw, 9); if (q) { c.globalAlpha = a; c.fillStyle = this.col[j]; c.fillRect(x0, 1574, bw * q, 9); } } c.globalAlpha = 1;
    }
    if (oe > 0) this.closing(c, f, oe, X);
    if (oe > 0) text(c, W / 2, 1650, 'Follow @onemark.digi', 32, { a: oe, al: 'center', w: 500, halo: 5 });
    this.watermark(c);
    text(c, W / 2, 1880, 'Imagery: NASA Blue Marble, FreeTiler   Places: GeoNames' + (T.some(t => t.t.osm) ? '   Roads: © OpenStreetMap contributors' : ''), 22, { a: .6, al: 'center', w: 400 });
  }
  watermark(c) { // OneMark, faded, on every frame above the map credits; the company name is drawn as text so it stays readable
    text(c, W / 2, 1712, 'Video made with the help of', 26, { a: .85, al: 'center', w: 500, halo: 5 });
    const w = 280; if (logo) { const h = w * logo.height / logo.width; c.globalAlpha = .6; c.drawImage(logo, (W - w) / 2, 1806 - h, w, h); c.globalAlpha = 1; }
    text(c, W / 2, 1844, 'A Unit of Sintry Creative Technologies Private Limited', 28, { a: .85, al: 'center', w: 500, halo: 5 });
  }
  closing(c, f, oe, X) {
    const { NF, O, o, T } = this, at = (q, d) => ease((f - (NF - O) - O * q) / d); text(c, 72, 270, o.dates || !o.year ? `${T.length} trips${o.year ? ' in ' + o.year : ''}` : o.title + ' ' + o.year, fitSize(c, o.title + ' ' + o.year, 56, 940), { a: oe }); const x = count(c, 64, 410, nf(this.sum.at(-1)), 160, oe); text(c, x + 18, 410, 'km', 64, { a: oe });
    let mx = 74; ['Train', 'Road', 'Air', 'Boat'].filter(m => this.by[m] >= 1).forEach((m, q) => { const a = at(.3 + q * .04, 14); c.globalAlpha = a; icon(c, m, mx + 22, 468, 50, '#fff', '#10182a'); c.globalAlpha = 1; const w = Math.max(text(c, mx + 56, 464, 'By ' + m.toLowerCase(), 28, { a, w: 400 }), text(c, mx + 56, 498, nf(this.by[m]) + ' km', 34, { a })); mx += w + 94; });
    /* names on the map: the biggest first, skipping any that would touch another */
    if (!this.put) { this.put = []; font(c, 36, 700); const B = [], cam = this.cam[NF - 1], Y = p => [(p[0] - cam[0]) * W / cam[2] + W / 2, (p[1] - cam[1]) * W / cam[2] + H / 2], hit = b => B.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]), done = new Set(); const L = [{ ...this.home, home: true }, ...this.groups.flatMap(g => T[g.J[0]].stops)]; for (const q of L) { const [x, y] = Y(q.m); B.push([x - 12, y - 12, x + 12, y + 12]); } for (const q of L) { if (done.has(q.n)) continue; done.add(q.n); const [x, y] = Y(q.m), w = c.measureText(q.n).width; for (const sd of ['r', 'l', 't', 'b']) { const b = sd === 'r' ? [x + 20, y - 22, x + 30 + w, y + 20] : sd === 'l' ? [x - 30 - w, y - 22, x - 20, y + 20] : sd === 't' ? [x - w / 2 - 4, y - 60, x + w / 2 + 4, y - 16] : [x - w / 2 - 4, y + 18, x + w / 2 + 4, y + 60]; if (b[0] > 14 && b[2] < W - 14 && b[1] > 520 && b[3] < this.top - 6 && !hit(b)) { B.push(b); this.put.push([q, sd]); break; } } } }
    for (const [q, sd] of this.put) this.label(c, ...X(q.m), q.n, sd, oe, q.home);
    const G = this.groups.slice(0, this.groups.length > 14 ? 13 : 14), more = this.groups.length - G.length, two = G.length + (more ? 1 : 0) > 7, rows = this.rows, rh = 60, top = this.top, pw = two ? 960 : 620, px = (W - pw) / 2; c.globalAlpha = .72 * oe; c.fillStyle = '#040b1e'; c.beginPath(); c.roundRect(px, top, pw, rows * rh + 26, 14); c.fill(); c.globalAlpha = 1;
    const cwid = two ? pw / 2 : pw; [...G, ...(more ? [{ more }] : [])].forEach((g, q) => { const a = at(.14 + q * .017, 14), x0 = px + 26 + (two ? Math.floor(q / rows) * cwid : 0), xr = x0 + cwid - 50, y = top + 48 + (q % rows) * rh; if (g.more) return text(c, x0, y, `and ${g.more} more`, 28, { a, w: 500 }); const kmw = text(c, xr, y, nf(g.km) + ' km', 28, { a, al: 'right' }); c.globalAlpha = a; g.ms.slice(0, 3).reverse().forEach((m, z) => icon(c, m, xr - kmw - 24 - z * 32, y - 10, 27, '#fff', '#10182a')); c.globalAlpha = 1; const tail = g.J.length > 1 ? ' ×' + g.J.length : ''; const ns = two ? 25 : 28; font(c, ns); text(c, x0, y, short(c, g.nm, ns, cwid - 50 - kmw - 14 - Math.min(3, g.ms.length) * 32 - c.measureText(tail).width) + tail, ns, { a }); const bw = Math.min(22, (cwid - 60) / g.J.length - 3); c.globalAlpha = a; g.J.forEach((j, z) => { c.fillStyle = this.col[j]; c.fillRect(x0 + z * (bw + 4), y + 9, bw, 7); }); c.globalAlpha = 1; });
  }
}

/* ---------- making the MP4 ---------- */
export async function makeVideo(film, small, tell, stop) {
  const k = small ? 2 / 3 : 1, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d', { alpha: false }), out = small ? Object.assign(document.createElement('canvas'), { width: 720, height: 1280 }) : cv, oc = small ? out.getContext('2d', { alpha: false }) : null; const w = out.width, h = out.height, bitrate = small ? 5e6 : 9e6;
  if (window.VideoEncoder) for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
    const cfg = { codec, width: w, height: h, bitrate, framerate: FPS, avc: { format: 'avc' } }; let ok = false; try { ok = (await VideoEncoder.isConfigSupported(cfg)).supported; } catch { } if (!ok) continue;
    const { Muxer, ArrayBufferTarget } = await import('./vendor/mp4-muxer.js'); const mux = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: w, height: h, frameRate: FPS }, fastStart: 'in-memory' }); let bad = null; const enc = new VideoEncoder({ output: (a, b) => mux.addVideoChunk(a, b), error: e => { bad = e; } }); enc.configure(cfg);
    for (let f = 0; f < film.NF; f++) { if (stop()) { enc.close(); return null; } if (bad) throw bad; film.draw(c, f); if (oc) oc.drawImage(cv, 0, 0, w, h); const fr = new VideoFrame(out, { timestamp: Math.round(f * 1e6 / FPS), duration: Math.round(1e6 / FPS) }); enc.encode(fr, { keyFrame: f % 60 === 0 }); fr.close(); while (enc.encodeQueueSize > 4) await new Promise(r => setTimeout(r, 4)); if (f % 6 === 0) { tell(f / film.NF); await new Promise(r => setTimeout(r)); } }
    await enc.flush(); mux.finalize(); enc.close(); return new Blob([mux.target.buffer], { type: 'video/mp4' });
  }
  /* older browsers: record the canvas while it plays */
  const type = ['video/mp4;codecs=avc1.42E028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => window.MediaRecorder?.isTypeSupported(t)); if (!type || !out.captureStream) throw new Error('unsupported');
  const st = out.captureStream(FPS), rec = new MediaRecorder(st, { mimeType: type, videoBitsPerSecond: bitrate }), B = []; rec.ondataavailable = e => B.push(e.data); const end = new Promise(r => { rec.onstop = r; }); film.draw(c, 0); rec.start(); const t0 = performance.now(); let f = 0; while (f < film.NF - 1) { if (stop()) { rec.stop(); return null; } await new Promise(requestAnimationFrame); f = (performance.now() - t0) / 1000 * FPS; film.draw(c, f); if (oc) oc.drawImage(cv, 0, 0, w, h); tell(f / film.NF); } rec.stop(); await end; return new Blob(B, { type: type.split(';')[0] });
}
