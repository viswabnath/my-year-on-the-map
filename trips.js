// Reads a Google Timeline export and turns it into trips. Everything here runs in the visitor's browser.
export const hv = (a, b) => { // km between [lat, lon] pairs
  const r = Math.PI / 180, h = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
};
export const MODES = ['Road', 'Train', 'Air', 'Boat'];
const KIND = { IN_TRAIN: 'Train', IN_SUBWAY: 'Train', IN_TRAM: 'Train', FLYING: 'Air', IN_BUS: 'Road', IN_PASSENGER_VEHICLE: 'Road', IN_VEHICLE: 'Road', MOTORCYCLING: 'Road', IN_TAXI: 'Road', IN_FERRY: 'Boat', SAILING: 'Boat', BOATING: 'Boat' };

/* ---------- reading the file ---------- */
const ts = s => Date.parse(s) / 1000;
const tz = s => { const m = /([+-])(\d\d):?(\d\d)$/.exec(s || ''); return m ? (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +m[3]) : null; };
const ll = v => { // "16.9°, 82.2°", "geo:16.9,82.2", {latLng} or {latitudeE7, longitudeE7}
  if (!v) return null;
  if (typeof v === 'object') {
    if (v.latitudeE7 != null || v.latE7 != null) return [(v.latitudeE7 ?? v.latE7) / 1e7, (v.longitudeE7 ?? v.lngE7) / 1e7];
    v = v.latLng || v.LatLng || '';
  }
  const m = String(v).match(/-?\d+(?:\.\d+)?/g);
  return m && m.length > 1 && Math.abs(+m[0]) <= 85 ? [+m[0], +m[1]] : null;
};
export function readTimeline(files) {
  const D = { pts: [], raw: [], acts: [], vis: [], off: null };
  const P = (t, p, a = D.pts) => { if (t && p && (p[0] || p[1])) a.push([t, p]); };
  const visit = (a, b, p) => { if (!p || !a) return; D.vis.push({ a, b, p }); P(a, p); };
  const act = (a, b, A, B, km, type) => { if (!a || !A || !B) return; P(a, A); P(b, B); D.acts.push({ a, b, A, B, km: +km / 1000 || hv(A, B), type: String(type || '').toUpperCase().replace(/ /g, '_') }); };
  let known = false;
  for (const d of files) {
    const segs = Array.isArray(d) ? d : d.semanticSegments;
    if (Array.isArray(segs)) {
      known = true;
      for (const s of segs) {
        const a = ts(s.startTime), b = ts(s.endTime);
        D.off ??= s.startTimeTimezoneUtcOffsetMinutes ?? tz(s.startTime);
        if (Array.isArray(s.timelinePath)) for (const q of s.timelinePath) P(q.time ? ts(q.time) : a + 60 * (+q.durationMinutesOffsetFromStartTime || 0), ll(q.point));
        if (s.visit) visit(a, b, ll(s.visit.topCandidate?.placeLocation));
        if (s.activity) act(a, b, ll(s.activity.start), ll(s.activity.end), s.activity.distanceMeters, s.activity.topCandidate?.type);
      }
      for (const r of d.rawSignals || []) if (r.position && (r.position.accuracyMeters ?? 0) <= 150) P(ts(r.position.timestamp), ll(r.position), D.raw);
    }
    if (Array.isArray(d.timelineObjects)) { // older Google Takeout, one file per month
      known = true;
      for (const o of d.timelineObjects) {
        const g = o.activitySegment, v = o.placeVisit, u = (g || v)?.duration, T = k => u?.[k + 'Timestamp'] ? ts(u[k + 'Timestamp']) : +u?.[k + 'TimestampMs'] / 1000;
        if (v) visit(T('start'), T('end'), ll(v.location));
        if (g) {
          act(T('start'), T('end'), ll(g.startLocation), ll(g.endLocation), g.distance, g.activityType);
          for (const q of g.simplifiedRawPath?.points || []) P(q.timestamp ? ts(q.timestamp) : +q.timestampMs / 1000, ll(q));
        }
      }
    }
    if (Array.isArray(d.locations)) { // Records.json
      known = true; let last = 0;
      for (const q of d.locations) { const t = q.timestamp ? ts(q.timestamp) : +q.timestampMs / 1000; if (t - last > 240 && (q.accuracy ?? 0) < 500) { P(t, ll(q)); last = t; } }
    }
  }
  if (!known) throw new Error('format');
  D.off ??= -new Date().getTimezoneOffset();
  for (const k of ['pts', 'raw']) D[k] = D[k].filter(q => q[0] > 0).sort((a, b) => a[0] - b[0]);
  D.acts.sort((a, b) => a.a - b.a); D.vis.sort((a, b) => a.a - b.a);
  dropJumps(D);
  addFlights(D);
  return D;
}
/* ---------- GPS jumps ---------- */
// A jump is a fix far from where the person was, left again straight away. It is removed here,
// before home or trips are worked out. A real flight stays: it does not come back within two hours.
const FAST = 200, WILD = 1000; // km/h: faster than any road or train here, and faster than any plane
function dropJumps(D) {
  const L = D.pts.concat(D.raw).sort((a, b) => a[0] - b[0]), n = L.length;
  if (n < 3) return;
  const bad = new Set(), key = (t, p) => t + ',' + p, drop = i => bad.add(key(...L[i]));
  const speed = (i, j) => hv(L[i][1], L[j][1]) / (Math.max(L[j][0] - L[i][0], 60) / 3600);
  let g = 0; // the last point we trust
  if (speed(0, 1) > WILD && speed(1, 2) < FAST) { drop(0); g = 1; }
  for (let i = g + 1; i < n; i++) {
    const d = hv(L[g][1], L[i][1]);
    if (d > 5) for (let j = i + 1; j < n && L[j][0] - L[i][0] <= 7200; j++) {
      if (hv(L[g][1], L[j][1]) >= d / 4) continue;
      const out = speed(g, i), back = speed(j - 1, j);
      if (Math.max(out, back) > WILD || Math.min(out, back) > FAST) while (i < j) drop(i++);
      break;
    }
    g = i;
  }
  if (speed(n - 2, n - 1) > WILD && speed(n - 3, n - 2) < FAST) drop(n - 1);
  if (!bad.size) return;
  D.pts = D.pts.filter(q => !bad.has(key(...q))); D.raw = D.raw.filter(q => !bad.has(key(...q)));
  D.acts = D.acts.filter(c => !bad.has(key(c.a, c.A)) && !bad.has(key(c.b, c.B)));
  D.vis = D.vis.filter(v => !bad.has(key(v.a, v.p)));
}
/* ---------- flights Google did not record ---------- */
// A long hop covered faster than any road or train can only have been flown. A visit's end counts too:
// it is often the last thing recorded before take-off.
function addFlights(D) {
  const L = D.pts.concat(D.vis.map(v => [v.b, v.p])).sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < L.length; i++) {
    const [a, A] = L[i - 1], [b, B] = L[i], km = hv(A, B);
    if (km > 150 && km / (Math.max(b - a, 60) / 3600) > FAST && !D.acts.some(c => c.type === 'FLYING' && c.a < b && c.b > a)) D.acts.push({ a, b, A, B, km, type: 'FLYING' });
  }
  D.acts.sort((a, b) => a.a - b.a);
}
const local = (t, off) => new Date((t + off * 60) * 1000);
export const years = D => { const c = {}; for (const q of D.pts) { const y = local(q[0], D.off).getUTCFullYear(); c[y] = (c[y] || 0) + 1; } return Object.keys(c).filter(y => c[y] > 20).map(Number).sort((a, b) => b - a); };
// Y is newest first. In January people are making a recap of the year that just ended.
export const defaultYear = (Y, now = new Date()) => now.getMonth() === 0 && Y[0] === now.getFullYear() && Y.includes(Y[0] - 1) ? Y[0] - 1 : Y[0];
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function dateText(t, off) { const d = local(t, off); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()]; }
export function rangeText(a, b, off) {
  const A = local(a, off); let B = local(b, off);
  if (b - a < 64800 || A.toDateString() === B.toDateString()) return dateText(a, off);
  if (B.getUTCHours() < 5) B = new Date(B - 216e5);
  return (A.getUTCMonth() === B.getUTCMonth() ? A.getUTCDate() + '–' : A.getUTCDate() + ' ' + MON[A.getUTCMonth()] + ' – ') + B.getUTCDate() + ' ' + MON[B.getUTCMonth()];
}

/* ---------- place names ---------- */
export class Places {
  constructor(csv) {
    this.all = csv.split('\n').slice(1).map(l => { const [n, c, a, b, p] = l.split(','); return { n, c, p: [+a, +b], pop: +p }; });
    this.grid = new Map();
    for (const q of this.all) { const k = Math.floor(q.p[0]) + ',' + Math.floor(q.p[1]); (this.grid.get(k) || this.grid.set(k, []).get(k)).push(q); }
  }
  near(p) { // the name people would use: a big city wins over its suburbs
    let best = null, bs = 1e9, metro = null, md = 1e9;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of this.grid.get(Math.floor(p[0]) + i + ',' + (Math.floor(p[1]) + j)) || []) {
      const d = hv(p, q.p);
      if (q.pop >= 8e5 && d < 27 && d < md) { metro = q; md = d; }
      const s = d - 4 * Math.log10(q.pop); if (d < 70 && s < bs) { bs = s; best = q; }
    }
    if (metro && (md < 27)) return metro;
    // no town within reach: keep about 11 km of precision, so the exact spot (perhaps a house) is never used
    if (!best) return { n: Math.abs(p[0]).toFixed(1) + '°' + (p[0] < 0 ? 'S' : 'N') + ' ' + Math.abs(p[1]).toFixed(1) + '°' + (p[1] < 0 ? 'W' : 'E'), p: [+p[0].toFixed(1), +p[1].toFixed(1)], d: 0 };
    return best;
  }
  search(t) { t = t.trim().toLowerCase(); if (t.length < 2) return []; return this.all.filter(q => q.n.toLowerCase().startsWith(t)).sort((a, b) => b.pop - a.pop).slice(0, 7); }
}

/* ---------- home ---------- */
export function homes(D, year, places) {
  const [y0, y1] = span(D, year), g = new Map();
  const add = (p, h) => { const c = places.near(p), k = c.n + c.c; const e = g.get(k) || g.set(k, { name: c.n, city: c.p, h: 0, s: [0, 0] }).get(k); e.h += h; e.s[0] += p[0] * h; e.s[1] += p[1] * h; };
  const cell = new Map(), put = (p, h) => { const k = p[0].toFixed(2) + ',' + p[1].toFixed(2), e = cell.get(k) || cell.set(k, [p, 0]).get(k); e[1] += h; };
  if (D.vis.length) { for (const v of D.vis) if (v.b > y0 && v.a < y1) put(v.p, (Math.min(v.b, y1) - Math.max(v.a, y0)) / 3600); }
  else for (let i = 1; i < D.pts.length; i++) { const [a, p] = D.pts[i - 1], [b, q] = D.pts[i]; if (a > y0 && b < y1 && hv(p, q) < 1) put(p, Math.min(b - a, 43200) / 3600); }
  for (const [p, h] of cell.values()) add(p, h);
  return [...g.values()].map(e => ({ name: e.name, city: e.city, h: e.h, p: [e.s[0] / e.h, e.s[1] / e.h] })).sort((a, b) => b.h - a.h).slice(0, 4);
}
const span = (D, y) => [Date.UTC(y, 0, 1) / 1000 - D.off * 60, Date.UTC(y + 1, 0, 1) / 1000 - D.off * 60];

/* ---------- trips ---------- */
const len = L => { let s = 0; for (let i = 1; i < L.length; i++) s += hv(L[i - 1], L[i]); return s; };
export function findTrips(D, year, home, places) {
  const [y0, y1] = span(D, year), H = home.p, C = home.city, R = Math.max(9, hv(H, C) + 5), ex = [];
  let cur = null;
  for (const q of D.pts) {
    if (q[0] < y0 || q[0] > y1) continue;
    if (hv(q[1], H) > R) { if (!cur) cur = ex.length && q[0] - ex[ex.length - 1].at(-1)[0] < 10800 ? ex.pop() : []; cur.push(q); }
    else if (cur) { ex.push(cur); cur = null; }
  }
  if (cur) ex.push(cur);
  const far = e => { let m = 0, f = e[0]; for (const q of e) { const d = hv(q[1], H); if (d > m) { m = d; f = q; } } return [m, f]; };
  const fly = D.acts.filter(c => c.type === 'FLYING' || (c.km > 150 && c.km / ((c.b - c.a) / 3600) > 200)), flySet = new Set(fly);
  const isFly = (a, b) => fly.some(c => c.a < b && c.b > a);
  const all = D.pts.concat(D.raw).sort((a, b) => a[0] - b[0]);
  const T = [];
  for (const e of ex) {
    const [max, fp] = far(e); if (max < 20) continue;
    const a = e[0][0] - 1500, b = e.at(-1)[0] + 1500;
    const Q = []; for (const q of all) if (q[0] >= a && q[0] <= b && hv(q[1], H) > R) { const l = Q.at(-1); if (!l || q[0] - l[0] > 60 || hv(q[1], l[1]) > 1) Q.push(q); }
    // longest chain of points that a person could really have travelled: drops GPS jumps
    const n = Q.length, best = new Int32Array(n).fill(1), pr = new Int32Array(n).fill(-1); let top = 0;
    for (let i = 0; i < n; i++) {
      for (let j = Math.max(0, i - 250); j < i; j++) if (best[j] + 1 > best[i]) {
        const dt = Q[i][0] - Q[j][0], d = hv(Q[i][1], Q[j][1]);
        if (d <= dt * 130 / 3600 + .7 || (d <= .27 * dt && isFly(Q[j][0], Q[i][0]))) { best[i] = best[j] + 1; pr[i] = j; }
      }
      if (best[i] > best[top]) top = i;
    }
    const ch = []; for (let i = top; i >= 0; i = pr[i]) ch.push(Q[i]); ch.reverse();
    const path = [[a, C]]; for (const q of ch) if (hv(q[1], path.at(-1)[1]) > 1.2) path.push(q); path.push([b, C]);
    // where was this trip to? the place away from home with the longest stay
    const stay = [];
    for (const v of D.vis) if (v.b > a && v.a < b && v.b - v.a > 1500 && hv(v.p, H) > Math.max(R, max * .3)) {
      const c = places.near(v.p), h = (v.b - v.a) / 3600; let s = stay.find(s => s.c === c); if (!s) stay.push(s = { c, h: 0, p: v.p, m: 0 }); s.h += h; if (h > s.m) { s.m = h; s.p = v.p; }
    }
    for (const s of stay) s.w = s.h * (hv(s.p, H) / max) ** 2;
    stay.sort((x, y) => y.w - x.w);
    const dest = stay.length ? [stay[0]] : [{ c: places.near(fp[1]), p: fp[1], h: 0 }];
    if (stay[0]) for (const s of stay.slice(1)) if (dest.length < 3 && s.h > 6 && s.h > stay[0].h * .35 && dest.every(d => hv(s.p, d.p) > 70)) dest.push(s);
    const stops = dest.map(s => ({ n: s.c.n, p: hv(s.p, s.c.p) < 14 ? s.c.p : [+s.p[0].toFixed(2), +s.p[1].toFixed(2)] }));
    const acts = D.acts.filter(c => c.b > a && c.a < b && c.b - c.a > 420).map(c => [c.a, c.b, flySet.has(c) ? 'Air' : c.type === 'IN_FERRY' && c.km > 120 ? 'Road' : KIND[c.type]]).filter(c => c[2]);
    T.push({ id: Math.round(a), a, b, max, path, acts, stops, name: stops.map(s => s.n).join(' + ') });
  }
  // fill tracking gaps with the same person's route from another trip on the same line
  const segs = []; for (const t of T) { let s = []; for (let i = 0; i < t.path.length; i++) { s.push(t.path[i][1]); const n = t.path[i + 1]; if (n && hv(t.path[i][1], n[1]) > 60 && isFly(t.path[i][0], n[0])) { segs.push(s); s = []; } } segs.push(s); }
  const fill = (A, B) => {
    const c = hv(A, B); let best = null, bg = .6 * c;
    for (const s0 of segs) {
      const ia = [], ib = []; s0.forEach((q, i) => { if (Math.abs(q[0] - A[0]) < .08 && hv(q, A) < 7) ia.push(i); if (Math.abs(q[0] - B[0]) < .08 && hv(q, B) < 7) ib.push(i); });
      if (!ia.length || !ib.length) continue;
      for (const i of ia) for (const dir of [1, -1]) {
        const j = dir > 0 ? ib.find(j => j > i + 1) : [...ib].reverse().find(j => j < i - 1); if (j == null) continue;
        const s = dir > 0 ? s0.slice(i, j + 1) : s0.slice(j, i + 1).reverse(); if (len(s) > 1.4 * c) continue;
        let g = 0; for (let k = 1; k < s.length; k++) g = Math.max(g, hv(s[k - 1], s[k])); if (g < bg) { bg = g; best = s; }
      }
    }
    return best;
  };
  for (const t of T) {
    let r = t.path;
    for (let pass = 0; pass < 2; pass++) {
      const n = [r[0]];
      for (let i = 1; i < r.length; i++) {
        const a = r[i - 1], b = r[i], c = hv(a[1], b[1]);
        if (c > 22 && !isFly(a[0], b[0])) { const f = fill(a[1], b[1]); if (f) { const m = f.slice(1, -1), tot = len([a[1], ...m, b[1]]); let d = 0, p = a[1]; for (const q of m) { d += hv(p, q); p = q; n.push([a[0] + (b[0] - a[0]) * d / tot, q]); } } }
        n.push(b);
      }
      r = n;
    }
    t.route = r; finish(t, r);
  }
  return T;
}
// A router is (from, to, travel mode) => points along a road or railway, or null if it knows no way.
const LONG = 15; // km: a straight stretch this long was not recorded
const flown = (t, a, b) => t.acts.some(c => c[2] === 'Air' && c[0] < b[0] && c[1] > a[0]);
function modeAt(t, x) {
  if (t.mode && t.mode !== 'Auto') return t.mode;
  let m = 'Road', s = Infinity; for (const c of t.acts) { const g = Math.max(c[0] - x, x - c[1], 0); if (g < s) { s = g; m = c[2]; } }
  return m;
}
// which road or rail networks a trip could use
export function networks(t) {
  const need = new Set(), add = m => { if (m === 'Road' || m === 'Train') need.add(m); };
  if (t.hand) for (const a of t.acts) add(a[2]);
  else for (let i = 1; i < t.route.length; i++) { const a = t.route[i - 1], b = t.route[i]; if (hv(a[1], b[1]) > LONG && !flown(t, a, b)) add(modeAt(t, (a[0] + b[0]) / 2)); }
  return need;
}
// Draw a file trip's unrecorded stretches: along roads or rail where a router knows a way, and through any towns
// the visitor names. Recorded stretches stay as they are. Returns the positions of towns that fit no stretch.
export function reroute(t, vias, router) {
  const r = t.route, S = t.stops[0].p, add = new Map(), missed = [];
  let f = 0; r.forEach((q, i) => { if (hv(q[1], S) < hv(r[f][1], S)) f = i; });
  vias.forEach((v, n) => {
    let fits = false;
    for (const [from, to] of [[1, f], [f + 1, r.length - 1]]) {
      let best = 0, bd = Infinity;
      for (let i = from; i <= to; i++) {
        const a = r[i - 1], b = r[i], c = hv(a[1], b[1]), d = hv(a[1], v) + hv(v, b[1]) - c; // d: the detour
        if (c > LONG && d < bd && d <= Math.max(40, c / 2) && !flown(t, a, b)) { best = i; bd = d; }
      }
      if (best) { (add.get(best) || add.set(best, []).get(best)).push(v); fits = true; }
    }
    if (!fits) missed.push(n);
  });
  const out = [r[0]]; let used = false;
  for (let i = 1; i < r.length; i++) {
    const a = r[i - 1], b = r[i], c = hv(a[1], b[1]), towns = add.get(i), open = c > LONG && !flown(t, a, b), mode = open ? modeAt(t, (a[0] + b[0]) / 2) : '';
    if (!towns && !open) { out.push(b); continue; }
    const W = [a[1], ...(towns || []).sort((x, y) => hv(a[1], x) - hv(a[1], y)), b[1]], path = [a[1]];
    for (let j = 1; j < W.length; j++) {
      const P = W[j - 1], Q = W[j], way = router?.(P, Q, mode, towns ? undefined : hv(P, Q) * 1.6 + 8);
      if (way) { path.push(...way.slice(1)); used = true; }
      else if (towns) for (let u = 1; u <= 6; u++) path.push([0, 1].map(k => P[k] + (Q[k] - P[k]) * u / 6));
      else path.push(Q);
    }
    const total = len(path) || 1; let done = 0;
    for (let j = 1; j < path.length; j++) { done += hv(path[j - 1], path[j]); out.push([a[0] + (b[0] - a[0]) * done / total, path[j]]); }
  }
  finish(t, out);
  t.osm = used;
  return missed;
}
// smooth the line, put a point on every km and work out the travel mode along it
export function finish(t, r) {
  let k = [r[0]]; for (const q of r.slice(1, -1)) if (hv(q[1], k.at(-1)[1]) > 1.2) k.push(q); k.push(r.at(-1));
  let X = k.map(q => [q[1][0], q[1][1], q[0]]);
  for (let s = 0; s < 2; s++) { const Y = [X[0]]; for (let i = 1; i < X.length; i++) { const a = X[i - 1], b = X[i]; Y.push(a.map((v, j) => .75 * v + .25 * b[j]), a.map((v, j) => .25 * v + .75 * b[j])); } Y.push(X.at(-1)); X = Y; }
  const d = [0]; for (let i = 1; i < X.length; i++) d.push(d[i - 1] + hv(X[i - 1], X[i]));
  const km = d.at(-1), n = Math.max(2, Math.floor(km) + 1); t.km = km; t.d = []; t.p = []; t.tm = [];
  for (let i = 0, j = 1; i < n; i++) { const g = km * i / (n - 1); while (j < d.length - 1 && d[j] < g) j++; const u = Math.min(1, Math.max(0, (g - d[j - 1]) / (d[j] - d[j - 1] || 1))); t.d.push(g); t.p.push([0, 1].map(c => X[j - 1][c] + (X[j][c] - X[j - 1][c]) * u)); t.tm.push(X[j - 1][2] + (X[j][2] - X[j - 1][2]) * u); }
  let m = t.tm.map(x => { let b = null, s = 1e18; for (const a of t.acts) { const g = Math.max(a[0] - x, x - a[1], 0); if (g < s) { s = g; b = a[2]; } } return b || 'Road'; });
  for (;;) { // short runs of another mode (a cab to the station) join their neighbour
    const R = []; let s = 0; for (let i = 1; i <= m.length; i++) if (i === m.length || m[i] !== m[s]) { R.push([s, i]); s = i; }
    if (R.length < 2) break; let q = 0; R.forEach((r, i) => { if (r[1] - r[0] < R[q][1] - R[q][0]) q = i; });
    if (R[q][1] - R[q][0] >= 30) break;
    const nb = [R[q - 1], R[q + 1]].filter(Boolean).sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0]; m.fill(m[nb[0]], ...R[q]);
  }
  t.auto = m;
  let f = 0, fd = 1e9; const S = t.turn || t.stops[0].p; /* where there ends and back begins */ t.p.forEach((q, i) => { const e = hv(q, S); if (e < fd - .5) { fd = e; f = i; } }); t.far = Math.min(n - 2, Math.max(1, f));
  return t;
}
export const modesOf = t => t.mode && t.mode !== 'Auto' ? t.auto.map(() => t.mode) : t.auto;
export function legs(t) { const m = modesOf(t), dom = L => { const c = {}; let b = L[0]; for (const x of L) { c[x] = (c[x] || 0) + 1; if (c[x] > (c[b] || 0)) b = x; } return b; }; return [dom(m.slice(0, t.far + 1)), dom(m.slice(t.far))]; }
export const modeText = t => { const [o, b] = legs(t).map(x => x.toLowerCase()); return o === b ? 'By ' + o : `By ${o} there, ${b} back`; };

/* ---------- trips typed by hand ---------- */
// the path a long flight takes, which curves on a flat map. Null if it would run off the map's edge
function greatCircle(P, Q, U) {
  const R = Math.PI / 180, xyz = ([a, b]) => [Math.cos(a * R) * Math.cos(b * R), Math.cos(a * R) * Math.sin(b * R), Math.sin(a * R)];
  const a = xyz(P), b = xyz(Q), w = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
  const out = U.map(u => { const v = a.map((x, k) => (Math.sin((1 - u) * w) * x + Math.sin(u * w) * b[k]) / Math.sin(w)); return [Math.asin(v[2]) / R, Math.atan2(v[1], v[0]) / R]; });
  return out.some((q, i) => i && Math.abs(q[1] - out[i - 1][1]) > 180) ? null : out;
}
// there and back by default. `stops` carries on to further places, `back` comes home directly by that mode
// instead of retracing, and `as` draws every leg by one mode
export function handTrip(i, year, home, place, mode, via = [], month = 0, router, { stops = [], back = null, as = null } = {}) {
  const A = home.city; let osm = false;
  const arc = (P, Q, m) => { // a gentle bend, so the way back is visible. Points crowd the ends, so corners stay at the town
    const k = m === 'Air' ? .12 : .05, U = [0, .004, .012, .025, ...Array.from({ length: 23 }, (_, j) => (j + 1) / 24), .975, .988, .996, 1];
    if (m === 'Air' && hv(P, Q) > 2500) { const g = greatCircle(P, Q, U); if (g) return g; }
    return U.map(u => { const w = Math.sin(Math.PI * u) * k; return [P[0] + (Q[0] - P[0]) * u + (Q[1] - P[1]) * w, P[1] + (Q[1] - P[1]) * u - (Q[0] - P[0]) * w]; });
  };
  const leg = (P, Q, m, through = []) => {
    const W = [P, ...through, Q], ways = m === 'Road' || m === 'Train' ? W.slice(1).map((q, j) => router?.(W[j], q, m)) : [];
    if (ways.some(Boolean)) { // along the road or line. A stretch with no known way stays straight
      const L = [P]; ways.forEach((way, j) => { if (way) L.push(...way.slice(1)); else for (let u = 1; u <= 4; u++) L.push([0, 1].map(k => W[j][k] + (W[j + 1][k] - W[j][k]) * u / 4)); });
      osm = true; return { pts: L, m, from: P, to: Q };
    }
    if (!through.length) return { pts: arc(P, Q, m), m, from: P, to: Q, plain: true };
    let L = [P]; // through the towns given. Legs are split first, so rounding stays close to each town
    for (let j = 1; j < W.length; j++) for (let u = 1; u <= 4; u++) L.push([0, 1].map(k => W[j - 1][k] + (W[j][k] - W[j - 1][k]) * u / 4));
    for (let s = 0; s < 3; s++) { const Y = [L[0]]; for (let j = 1; j < L.length; j++) for (const u of [.25, .75]) Y.push([0, 1].map(k => L[j - 1][k] + (L[j][k] - L[j - 1][k]) * u)); Y.push(L.at(-1)); L = Y; }
    return { pts: L, m, from: P, to: Q };
  };
  const hops = [{ n: place.n, p: place.p, mode, via }, ...stops];
  let P = A; const out = hops.map(s => { const l = leg(P, s.p, as || s.mode, s.via); P = s.p; return l; });
  const home_ = back ? [leg(P, A, as || back)] : out.slice().reverse().map(l => ({ m: l.m, pts: l.plain ? arc(l.to, l.from, l.m) : l.pts.slice().reverse() }));
  const t0 = Date.UTC(year, month ? month - 1 : 11, month ? 15 : 31, 12) / 1000 + i * 60; // the month orders it among the others, without one it goes last
  const pts = [A], acts = [];
  for (const l of [...out, ...home_]) { const s = pts.length - 1; pts.push(...l.pts.slice(1)); acts.push([t0 + s * 60, t0 + (pts.length - 1) * 60, l.m]); }
  const far = hops.reduce((a, s) => hv(A, s.p) > hv(A, a.p) ? s : a), one = new Set(acts.map(a => a[2])).size === 1;
  return finish({ osm, id: 'h' + i + '-' + Math.random().toString(36).slice(2, 7), a: t0, b: t0 + 864e2, hand: true, hops, back, as, mode: one ? acts[0][2] : 'Auto', month, year, seq: i,
    max: hv(A, far.p), turn: far.p, stops: hops.map(s => ({ n: s.n, p: s.p })), name: [...new Set(hops.map(s => s.n))].slice(0, 3).join(' + '), acts }, pts.map((p, j) => [t0 + j * 60, p]));
}

// another kept trip that looks like the same journey as this typed one
export function sameTrip(t, trips, off) {
  const near = u => t.stops.some(q => u.name.split(' + ').includes(q.n) || u.stops.some(s => hv(s.p, q.p) < 30));
  const when = u => !t.month || (u.hand ? !u.month || u.month === t.month : [u.a, u.b].some(x => local(x, off).getUTCMonth() + 1 === t.month));
  return trips.find(u => u !== t && u.keep && near(u) && when(u));
}
