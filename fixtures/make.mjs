// Made-up travel data, written out in each export format. Never put real location history here.
import { readFileSync } from 'node:fs';
import { Places } from '../trips.js';

export const places = new Places(readFileSync(new URL('../cities.csv', import.meta.url), 'utf8'));
export const AT = {
  home: [17.395, 78.47], // a made-up house near Hyderabad
  vijayawada: [16.5062, 80.648], delhi: [28.6139, 77.209], vizag: [17.6868, 83.2185], goa: [15.4909, 73.8278],
};
export const HOUR = 3600, DAY = 86400, START = Date.UTC(2025, 0, 10) / 1000;
const OFF = 330;

/* A story is a list of stays and moves in time order. */
export function story() {
  let t = START, here = AT.home;
  const S = [];
  const api = {
    stay(hours) { S.push({ stay: true, a: t, b: t + hours * HOUR, p: here }); t += hours * HOUR; return api; },
    // type null = Google recorded no activity; track false = no points on the way; via = bends in the route
    move(to, hours, type = 'IN_PASSENGER_VEHICLE', { track = true, via = [] } = {}) {
      const L = [here, ...via, to], pts = [];
      if (track) for (let i = 1, n = Math.ceil(hours * 6); i < n; i++) {
        const u = i / n * (L.length - 1), j = Math.min(L.length - 2, Math.floor(u));
        pts.push([t + i / n * hours * HOUR, [0, 1].map(c => L[j][c] + (L[j + 1][c] - L[j][c]) * (u - j))]);
      }
      S.push({ a: t, b: t + hours * HOUR, A: here, B: to, type, pts }); t += hours * HOUR; here = to; return api;
    },
    items: S,
  };
  return api;
}

const iso = t => new Date((t + OFF * 60) * 1000).toISOString().replace('Z', '+05:30');
const deg = p => `${p[0].toFixed(7)}°, ${p[1].toFixed(7)}°`;
const geo = p => `geo:${p[0].toFixed(6)},${p[1].toFixed(6)}`;
const km = (A, B) => Math.hypot(A[0] - B[0], (A[1] - B[1]) * Math.cos(A[0] * Math.PI / 180)) * 111;
const e7 = p => ({ latitudeE7: Math.round(p[0] * 1e7), longitudeE7: Math.round(p[1] * 1e7) });
/* points recorded while staying put: every half hour */
const still = s => { const o = []; for (let t = s.a; t <= s.b; t += 1800) o.push([t, s.p]); return o; };

/* jumps go into the Timeline path, or into the raw GPS signals */
export function android(st, { jumps = [], raw = [] } = {}) {
  const out = st.items.flatMap(s => {
    const base = { startTime: iso(s.a), endTime: iso(s.b) };
    const path = (s.stay ? still(s) : s.pts).map(([t, p]) => ({ point: deg(p), time: iso(t) }));
    return [
      { ...base, timelinePath: path },
      s.stay ? { ...base, visit: { topCandidate: { placeLocation: { latLng: deg(s.p) } } } }
        : s.type && { ...base, activity: { start: { latLng: deg(s.A) }, end: { latLng: deg(s.B) }, distanceMeters: km(s.A, s.B) * 1000, topCandidate: { type: s.type } } },
    ].filter(Boolean);
  });
  for (const [t, p] of jumps) out.push({ startTime: iso(t), endTime: iso(t), timelinePath: [{ point: deg(p), time: iso(t) }] });
  const rawSignals = raw.map(([t, p]) => ({ position: { LatLng: deg(p), timestamp: iso(t), accuracyMeters: 20 } }));
  return [{ semanticSegments: out, rawSignals }];
}

export function iphone(st) {
  return [st.items.flatMap(s => {
    const base = { startTime: iso(s.a), endTime: iso(s.b) };
    const path = (s.stay ? still(s) : s.pts).map(([t, p]) => ({ point: geo(p), durationMinutesOffsetFromStartTime: String(Math.round((t - s.a) / 60)) }));
    return [
      { ...base, timelinePath: path },
      s.stay ? { ...base, visit: { topCandidate: { placeLocation: geo(s.p) } } }
        : s.type && { ...base, activity: { start: geo(s.A), end: geo(s.B), distanceMeters: String(Math.round(km(s.A, s.B) * 1000)), topCandidate: { type: s.type.toLowerCase().replace(/_/g, ' ') } } },
    ].filter(Boolean);
  })];
}

/* older Google Takeout: one file per month */
export function takeout(st) {
  const months = new Map();
  for (const s of st.items) {
    const duration = { startTimestamp: new Date(s.a * 1000).toISOString(), endTimestamp: new Date(s.b * 1000).toISOString() };
    const o = s.stay ? { placeVisit: { location: e7(s.p), duration } } : {
      activitySegment: {
        startLocation: e7(s.A), endLocation: e7(s.B), distance: Math.round(km(s.A, s.B) * 1000), activityType: s.type || 'UNKNOWN_ACTIVITY_TYPE', duration,
        simplifiedRawPath: { points: s.pts.map(([t, p]) => ({ latE7: e7(p).latitudeE7, lngE7: e7(p).longitudeE7, timestampMs: String(Math.round(t * 1000)) })) },
      },
    };
    const m = duration.startTimestamp.slice(0, 7);
    (months.get(m) || months.set(m, []).get(m)).push(o);
  }
  return [...months.values()].map(timelineObjects => ({ timelineObjects }));
}

/* Records.json: points only, no visits or activities */
export function records(st) {
  const pts = st.items.flatMap(s => s.stay ? still(s) : s.pts);
  return [{ locations: pts.map(([t, p]) => ({ ...e7(p), accuracy: 20, timestamp: new Date(t * 1000).toISOString() })) }];
}
