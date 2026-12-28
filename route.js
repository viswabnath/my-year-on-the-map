// Likely routes along main roads and railway lines, worked out on the visitor's device.
// The two network files in map/ are made from OpenStreetMap by tools/build-net.py (format described there).
import { hv } from './trips.js';

const CELL = .25; // degrees, for finding the points near a place
const cell = (lat, lon) => Math.floor(lat / CELL) * 4000 + Math.floor(lon / CELL);

export function loadNet(buffer) {
  const u = new Uint8Array(buffer), view = new DataView(buffer), N = view.getUint32(4, true), E = view.getUint32(8, true);
  if (String.fromCharCode(u[0], u[1], u[2], u[3]) !== 'NET1') throw new Error('not a network file');
  let i = 12;
  const get = () => { let v = 0, s = 1, b; do { b = u[i++]; v += (b & 127) * s; s *= 128; } while (b > 127); return v % 2 ? -(v + 1) / 2 : v / 2; };
  const nodes = [], grid = new Map(); let x = 0, y = 0;
  for (let n = 0; n < N; n++) {
    x += get(); y += get(); const q = [y / 1e4, x / 1e4], k = cell(q[0], q[1]); // [lat, lon], as trips.js uses
    nodes.push(q); (grid.get(k) || grid.set(k, []).get(k)).push(n);
  }
  const adj = nodes.map(() => []); let a = 0;
  for (let e = 0; e < E; e++) {
    a += get(); const b = a + get(), k = get(), pts = [nodes[a]];
    let px = Math.round(nodes[a][1] * 1e4), py = Math.round(nodes[a][0] * 1e4);
    for (let j = 0; j < k; j++) { px += get(); py += get(); pts.push([py / 1e4, px / 1e4]); }
    pts.push(nodes[b]);
    let len = 0; for (let j = 1; j < pts.length; j++) len += hv(pts[j - 1], pts[j]);
    adj[a].push({ to: b, len, pts, back: false }); adj[b].push({ to: a, len, pts, back: true });
  }
  return { nodes, adj, grid };
}

// the few network points closest to a place, as [km, index]
function near(net, p, max) {
  const out = [], dy = Math.ceil(max / 111 / CELL), dx = Math.ceil(max / (111 * Math.cos(p[0] * Math.PI / 180)) / CELL);
  for (let i = -dy; i <= dy; i++) for (let j = -dx; j <= dx; j++) for (const n of net.grid.get(cell(p[0] + i * CELL, p[1] + j * CELL)) || []) { const d = hv(p, net.nodes[n]); if (d < max) out.push([d, n]); }
  return out.sort((a, b) => a[0] - b[0]).slice(0, 6);
}

// A* from near A to near B. Returns { pts, km }, or null if there is no sensible way.
export function route(net, A, B, { reach = 25, limit = hv(A, B) * 1.8 + 30 } = {}) {
  const S = near(net, A, reach), T = new Map(near(net, B, reach).map(([d, i]) => [i, d]));
  if (!S.length || !T.size) return null;
  const cost = new Map(), from = new Map(), heap = [], done = new Set();
  const push = (f, n) => { heap.push([f, n]); for (let i = heap.length - 1; i > 0;) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; for (let i = 0; ;) { let m = 2 * i + 1; if (m >= heap.length) break; if (m + 1 < heap.length && heap[m + 1][0] < heap[m][0]) m++; if (heap[i][0] <= heap[m][0]) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } } return top; };
  // the stretch to reach the network counts double, so a nearer station or junction wins
  for (const [d, i] of S) { cost.set(i, d * 2); push(d * 2 + hv(net.nodes[i], B), i); }
  let end = -1, total = Infinity;
  while (heap.length) {
    const [f, n] = pop(); if (f >= total || f > limit + 2 * reach) break; if (done.has(n)) continue; done.add(n);
    if (T.has(n) && cost.get(n) + T.get(n) * 2 < total) { total = cost.get(n) + T.get(n) * 2; end = n; }
    for (const e of net.adj[n]) { const c = cost.get(n) + e.len; if (c < (cost.get(e.to) ?? Infinity)) { cost.set(e.to, c); from.set(e.to, [n, e]); push(c + hv(net.nodes[e.to], B), e.to); } }
  }
  if (end < 0) return null;
  const parts = []; for (let n = end; from.has(n); n = from.get(n)[0]) parts.push(from.get(n)[1]);
  const pts = [A];
  for (const e of parts.reverse()) pts.push(...(e.back ? e.pts.slice().reverse() : e.pts));
  pts.push(B);
  let km = 0; for (let i = 1; i < pts.length; i++) km += hv(pts[i - 1], pts[i]);
  return km <= limit ? { pts, km } : null;
}
