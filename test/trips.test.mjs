import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readTimeline, years, homes, findTrips, legs, hv, defaultYear, handTrip, reroute } from '../trips.js';
import { places, AT, HOUR, DAY, START, story, android, iphone, takeout, records } from '../fixtures/make.mjs';

const run = (files, year = 2025) => {
  const D = readTimeline(files), H = homes(D, year, places);
  return { D, home: H[0], trips: findTrips(D, year, H[0], places) };
};
const names = r => r.trips.map(t => t.name);

/* a road trip, a flight and a train journey, each from home and back */
const threeTrips = () => story().stay(48)
  .move(AT.vijayawada, 5).stay(30).move(AT.home, 5).stay(72)
  .move(AT.delhi, 2, 'FLYING', { track: false }).stay(60).move(AT.home, 2, 'FLYING', { track: false }).stay(72)
  .move(AT.vizag, 11, 'IN_TRAIN').stay(40).move(AT.home, 11, 'IN_TRAIN').stay(48);

for (const [format, write] of Object.entries({ Android: android, iPhone: iphone, 'old Takeout monthly': takeout })) {
  test(`${format}: home, destinations and travel modes`, () => {
    const r = run(write(threeTrips()));
    assert.equal(r.home.name, 'Hyderabad');
    assert.deepEqual(names(r), ['Vijayawada', 'Delhi', 'Visakhapatnam']);
    assert.deepEqual(r.trips.map(t => legs(t)), [['Road', 'Road'], ['Air', 'Air'], ['Train', 'Train']]);
    assert.deepEqual(years(r.D), [2025]);
  });
}

test('Records.json: points only still gives home and destinations', () => {
  const r = run(records(threeTrips()));
  assert.equal(r.home.name, 'Hyderabad');
  assert.deepEqual(names(r), ['Vijayawada', 'Delhi', 'Visakhapatnam']);
});

test('an unknown file is refused', () => {
  assert.throws(() => readTimeline([{ hello: 1 }]), /format/);
});

test('trips start and end at the town centre, not the house', () => {
  const r = run(android(threeTrips()));
  for (const t of r.trips) for (const p of [t.path[0][1], t.path.at(-1)[1]]) {
    assert.deepEqual(p, r.home.city);
    assert.ok(hv(p, AT.home) > .5);
  }
});

test('home is where most time is spent, even after a long holiday', () => {
  const r = run(android(story().stay(200).move(AT.goa, 10).stay(100).move(AT.home, 10).stay(200)));
  assert.equal(r.home.name, 'Hyderabad');
});

test('a home with no town nearby is coarsened, never the exact house', () => {
  const house = [12.3456, 81.9123]; // out at sea, far from every town in cities.csv
  const D = readTimeline([{ semanticSegments: [{ startTime: '2025-02-01T00:00:00+05:30', endTime: '2025-02-09T00:00:00+05:30', visit: { topCandidate: { placeLocation: { latLng: `${house[0]}°, ${house[1]}°` } } } }] }]);
  const h = homes(D, 2025, places)[0];
  assert.deepEqual(h.city, [12.3, 81.9]);
});

test('a flight Google did not record still reaches its destination', () => {
  const r = run(android(story().stay(48).move(AT.delhi, 2, null, { track: false }).stay(60).move(AT.home, 2, null, { track: false }).stay(48)));
  assert.deepEqual(names(r), ['Delhi']);
});

test('a tracking gap is filled from another trip on the same road', () => {
  const via = [[17.9, 79.6]];
  const r = run(android(story().stay(48)
    .move(AT.vijayawada, 7, 'IN_PASSENGER_VEHICLE', { via }).stay(30).move(AT.home, 7, 'IN_PASSENGER_VEHICLE', { via }).stay(72)
    .move(AT.vijayawada, 7, 'IN_PASSENGER_VEHICLE', { track: false }).stay(30).move(AT.home, 7, 'IN_PASSENGER_VEHICLE', { track: false }).stay(48)));
  assert.equal(r.trips.length, 2);
  const [full, gap] = r.trips;
  assert.ok(Math.abs(gap.km - full.km) < full.km * .05, `${gap.km} against ${full.km}`);
});

/* ---------- GPS jumps: one bad fix far away, then back ---------- */
const quiet = () => story().stay(96);
const at = hours => START + hours * HOUR + 300; // five minutes after a half-hourly point

test('one jump while at home makes no trip', () => {
  const r = run(android(quiet(), { jumps: [[at(30), AT.delhi]] }));
  assert.deepEqual(names(r), []);
});

test('a jump in the raw GPS signals makes no trip and adds no distance', () => {
  const trip = () => story().stay(48).move(AT.vijayawada, 5).move(AT.home, 5).stay(48);
  const [clean] = run(android(trip())).trips;
  const r = run(android(trip(), { raw: [[at(30), AT.delhi], [START + 50 * HOUR + 300, AT.delhi]] }));
  assert.equal(r.trips.length, 1);
  assert.ok(Math.abs(r.trips[0].km - clean.km) < 1);
});

test('a few jumps in a row while at home make no trip', () => {
  const r = run(android(quiet(), { jumps: [[at(30), AT.delhi], [at(30) + 60, AT.delhi], [at(30) + 120, AT.delhi]] }));
  assert.deepEqual(names(r), []);
});

test('a jump after hours without points makes no trip', () => {
  const st = story().stay(10);
  const later = { stay: true, a: START + 20 * HOUR, b: START + 40 * HOUR, p: AT.home };
  st.items.push(later);
  const r = run(android(st, { jumps: [[later.a - 120, AT.delhi]] }));
  assert.deepEqual(names(r), []);
});

test('a jump recorded by Google as a flight out and back makes no trip', () => {
  const st = story().stay(30).move(AT.delhi, .1, 'FLYING', { track: false }).move(AT.home, .1, 'FLYING', { track: false }).stay(30);
  assert.deepEqual(names(run(android(st))), []);
});

test('a jump as the first point of the file is dropped', () => {
  const r = run(android(quiet(), { jumps: [[START - 120, AT.delhi]] }));
  assert.deepEqual(names(r), []);
});

test('a jump during a real trip changes neither its name, distance nor length', () => {
  const trip = () => story().stay(48).move(AT.vijayawada, 5).move(AT.home, 5).stay(48);
  const [clean] = run(android(trip())).trips;
  const [dirty] = run(android(trip(), { jumps: [[START + 50 * HOUR + 300, AT.delhi]] })).trips;
  assert.equal(dirty.name, clean.name);
  assert.equal(Math.round(dirty.max), Math.round(clean.max));
  assert.ok(Math.abs(dirty.km - clean.km) < 1);
});

test('a same-day flight there and back is kept', () => {
  const r = run(android(story().stay(48).move(AT.delhi, 2, 'FLYING', { track: false }).stay(3).move(AT.home, 2, 'FLYING', { track: false }).stay(48)));
  assert.deepEqual(names(r), ['Delhi']);
});

test('a quick road trip there and back is kept', () => {
  const r = run(android(story().stay(48).move([17.6, 79.2], .9).move(AT.home, .9).stay(48)));
  assert.equal(r.trips.length, 1);
});

test('in January the year just ended is selected', () => {
  const jan = new Date(2027, 0, 5);
  assert.equal(defaultYear([2027, 2026, 2025], jan), 2026);
  assert.equal(defaultYear([2027], jan), 2027); // nothing older in the file
  assert.equal(defaultYear([2026, 2025], jan), 2026); // no new-year data yet
  assert.equal(defaultYear([2027, 2026], new Date(2027, 1, 1)), 2027); // February onwards
  assert.equal(defaultYear([2026, 2025], new Date(2026, 11, 28)), 2026);
});

/* ---------- flights Google did not record ---------- */
const hop = () => story().stay(48).move(AT.delhi, 2, null, { track: false }).stay(60).move(AT.home, 2, null, { track: false }).stay(48);

test('a flight Google did not record is counted as air', () => {
  for (const write of [android, iphone, records]) assert.deepEqual(run(write(hop())).trips.map(t => legs(t)), [['Air', 'Air']]);
});

test('an unrecorded flight is found when stays have only a visit, no points', () => {
  const [file] = android(hop());
  file.semanticSegments = file.semanticSegments.filter(s => !(s.timelinePath && new Date(s.endTime) - new Date(s.startTime) > 3 * HOUR * 1000));
  assert.deepEqual(run([file]).trips.map(t => legs(t)), [['Air', 'Air']]);
});

test('a drive with a gap in tracking stays a road trip', () => {
  const r = run(android(story().stay(48).move(AT.vijayawada, 4, null, { track: false }).stay(30).move(AT.home, 4, null, { track: false }).stay(48)));
  assert.deepEqual(r.trips.map(t => legs(t)), [['Road', 'Road']]);
});

test('a typed trip goes through its via town, there and back', () => {
  const home = { name: 'Chennai', city: [13.0878, 80.2785] }, vizag = { n: 'Visakhapatnam', p: AT.vizag };
  const t = handTrip(0, 2026, home, vizag, 'Train', [AT.vijayawada]);
  const near = part => Math.min(...part.map(p => hv(p, AT.vijayawada)));
  assert.ok(near(t.p.slice(0, t.far)) < 20, 'on the way there');
  assert.ok(near(t.p.slice(t.far)) < 20, 'on the way back');
  assert.ok(t.km > handTrip(0, 2026, home, vizag, 'Train').km);
});

/* ---------- correcting a stretch that was not recorded ---------- */
const gapTrip = () => run(android(story().stay(48)
  .move(AT.vizag, 9, 'IN_TRAIN', { track: false }).stay(30).move(AT.home, 9, 'IN_TRAIN', { track: false }).stay(48))).trips[0];
const nearest = (part, q) => Math.min(...part.map(p => hv(p, q)));

test('a town on the way bends an unrecorded stretch, there and back, and can be undone', () => {
  const t = gapTrip(), before = t.km;
  assert.deepEqual(reroute(t, [AT.vijayawada]), []);
  assert.ok(nearest(t.p.slice(0, t.far), AT.vijayawada) < 20);
  assert.ok(nearest(t.p.slice(t.far), AT.vijayawada) < 20);
  assert.ok(t.km > before);
  reroute(t, []);
  assert.ok(Math.abs(t.km - before) < .01);
});

test('a town far from the trip is refused and nothing moves', () => {
  const t = gapTrip(), before = t.km;
  assert.deepEqual(reroute(t, [AT.delhi]), [0]);
  assert.ok(Math.abs(t.km - before) < .01);
});

test('a recorded route is not overridden', () => {
  const [t] = run(android(story().stay(48).move(AT.vijayawada, 5).move(AT.home, 5).stay(48))).trips;
  assert.deepEqual(reroute(t, [[17.9, 79.6]]), [0]);
});

test('a typed trip is ordered by its month, and flagged when it repeats another', async () => {
  const { handTrip, sameTrip } = await import('../trips.js');
  const home = { name: 'Home', city: [16.99, 82.25] }, goa = { n: 'Goa', p: [15.5, 73.83] };
  const make = (i, month, place = goa) => Object.assign(handTrip(i, 2026, home, place, 'Air', [], month), { keep: true });
  const march = make(0, 3), june = make(1, 6), unknown = make(2, 0);
  assert.ok(march.a < june.a && june.a < unknown.a, 'no month goes last');
  assert.equal(new Date(unknown.a * 1000).getUTCFullYear(), 2026);
  const file = { name: 'Panaji', stops: [{ n: 'Panaji', p: [15.49, 73.82] }], a: Date.UTC(2026, 2, 4) / 1000, b: Date.UTC(2026, 2, 6) / 1000, keep: true };
  assert.equal(sameTrip(march, [file, march], 330), file);
  assert.equal(sameTrip(june, [file, june], 330), undefined);
  assert.equal(sameTrip(unknown, [file, unknown], 330), file);
  assert.equal(sameTrip(march, [{ ...file, keep: false }, march], 330), undefined);
  assert.equal(sameTrip(make(3, 3, { n: 'Delhi', p: [28.61, 77.21] }), [file], 330), undefined);
});

/* roads and railways */
// a real route has a point every few km
const dense = W => W.slice(1).flatMap((q, j) => Array.from({ length: 40 }, (_, u) => [0, 1].map(k => W[j][k] + (q[k] - W[j][k]) * u / 40))).concat([W.at(-1)]);
// writes the file format that route.js reads, for a single line through the points given
function network(points) {
  const out = [78, 69, 84, 49], u32 = v => out.push(v & 255, v >> 8 & 255, v >> 16 & 255, v >>> 24);
  const put = v => { v = v >= 0 ? v * 2 : -v * 2 - 1; while (v > 127) { out.push(v % 128 + 128); v = Math.floor(v / 128); } out.push(v); };
  const q = points.map(([lat, lon]) => [Math.round(lon * 1e4), Math.round(lat * 1e4)]);
  u32(q.length); u32(q.length - 1);
  let x = 0, y = 0; for (const [a, b] of q) { put(a - x); put(b - y); x = a; y = b; }
  for (let i = 0; i < q.length - 1; i++) { put(i ? 1 : 0); put(1); put(0); }
  return new Uint8Array(out).buffer;
}

test('a route follows the line, and there is none where the line does not go', async () => {
  const { loadNet, route } = await import('../route.js');
  const net = loadNet(network([[13, 80], [14, 80], [15, 80], [15, 81], [15, 82]]));
  const way = route(net, [13.01, 80], [15, 81.99]);
  assert.ok(way.pts.some(p => Math.abs(p[0] - 15) < .001 && Math.abs(p[1] - 80) < .001), 'turns at the corner');
  assert.ok(way.km > hv([13, 80], [15, 82]));
  assert.equal(route(net, [13, 80], [20, 77]), null);
});

test('typed and unrecorded stretches use a router, flights never do', async () => {
  const home = { name: 'Home', city: [13, 80] }, far = { n: 'Far', p: [15, 82] }, asked = [];
  const router = (A, B, mode) => { asked.push(mode); return dense([A, [15, 80], B]); };
  const rail = handTrip(0, 2026, home, far, 'Train', [], 0, router);
  assert.ok(rail.osm && nearest(rail.p, [15, 80]) < 15);
  const air = handTrip(1, 2026, home, far, 'Air', [], 0, router);
  assert.ok(!air.osm && nearest(air.p, [15, 80]) > 50);
  assert.deepEqual(asked, ['Train']);
  const none = handTrip(2, 2026, home, far, 'Road', [], 0, () => null);
  assert.ok(!none.osm);

  const t = gapTrip(), before = t.km;
  reroute(t, [], (A, B) => dense([A, [17.9, 79.6], B]));
  assert.ok(t.osm && t.km > before && nearest(t.p, [17.9, 79.6]) < 15);
  reroute(t, []);
  assert.ok(!t.osm && Math.abs(t.km - before) < .01);
});

test('the shipped rail map takes Chennai to Visakhapatnam along the coast', async () => {
  const { loadNet, route } = await import('../route.js');
  const { readFileSync } = await import('node:fs'), { gunzipSync } = await import('node:zlib');
  const net = loadNet(new Uint8Array(gunzipSync(readFileSync(new URL('../map/rail-2612.net.gz', import.meta.url)))).buffer);
  const way = route(net, [13.0878, 80.2785], [17.6868, 83.2185]);
  assert.ok(way.km > 700 && way.km < 850, String(way.km));
});

test('a typed journey can carry on to more places and come home directly', () => {
  const home = { name: 'Home', city: [17.39, 78.49] }, dubai = { n: 'Dubai', p: [25.2, 55.27] }, newYork = { n: 'New York', p: [40.71, -74.01] };
  const onward = [{ ...newYork, mode: 'Air', via: [] }];
  const back = handTrip(0, 2026, home, dubai, 'Air', [], 0, undefined, { stops: onward });
  const direct = handTrip(0, 2026, home, dubai, 'Air', [], 0, undefined, { stops: onward, back: 'Air' });
  assert.equal(direct.name, 'Dubai + New York');
  assert.ok(direct.km > 26000 && direct.km < 27200, 'long flights follow the great circle: ' + direct.km);
  assert.ok(back.km > direct.km, 'retracing through Dubai is longer than coming straight home');
  assert.ok(nearest(direct.p.slice(0, direct.far), dubai.p) < 40, 'goes through Dubai');
  assert.ok(nearest(direct.p.slice(direct.far), dubai.p) > 1000, 'does not come back that way');
  assert.ok(nearest([direct.p[direct.far]], newYork.p) < 60, 'there ends at the farthest stop');
  const mixed = handTrip(0, 2026, home, { n: 'Mumbai', p: [19.08, 72.88] }, 'Train', [], 0, undefined, { stops: [{ ...dubai, mode: 'Air', via: [] }] });
  assert.equal(mixed.mode, 'Auto');
  assert.deepEqual([...new Set(mixed.auto)].sort(), ['Air', 'Train']);
  const flown = handTrip(0, 2026, home, dubai, 'Train', [], 0, undefined, { as: 'Air' });
  assert.deepEqual([...new Set(flown.auto)], ['Air']);
});

