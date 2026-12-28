import { readTimeline, years, defaultYear, homes, findTrips, reroute, handTrip, networks, sameTrip, Places, rangeText, modeText, MON } from './trips.js';
import { Film, makeVideo, palette, W, H, FPS } from './film.js';
import { loadNet, route } from './route.js';
const $ = id => document.getElementById(id), cv = $('cv'), ctx = cv.getContext('2d', { alpha: false }), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const S = { D: null, places: null, homeList: [], home: null, trips: [], all: [], extra: [], hand: false, film: null, f: 0, on: false, job: 0, sample: true, blob: null, off: 0 };
const show = (id, v) => { $(id).hidden = !v; };
const fail = t => { $('err').textContent = t; show('err', !!t); if (t) $('err').scrollIntoView({ block: 'nearest' }); };

/* ---------- preview ---------- */
let last = 0;
function tick(now) { if (S.on && S.film) { S.f += Math.min(100, now - last) / 1000 * FPS; if (S.f >= S.film.NF) S.f = 0; paint(); } last = now; requestAnimationFrame(tick); }
function paint() { S.film.draw(ctx, S.f); $('seek').value = S.f / S.film.NF * 1000; }
function run(on) { S.on = on; $('play').textContent = on ? 'Pause' : 'Play'; }
$('play').onclick = () => S.film && run(!S.on);
$('seek').oninput = e => { if (!S.film) return; run(false); S.f = e.target.value / 1000 * (S.film.NF - 1); paint(); };
const live = () => S.trips.filter(t => t.keep);
const opts = () => ({ title: $('title').value.trim() || 'My travels', year: S.sample ? '' : +$('year').value || '', dates: !S.sample && !S.hand && !!$('dates').value, off: S.off, length: S.sample ? 26 : +$('len').value });
let wait;
const later = () => { clearTimeout(wait); wait = setTimeout(build, 350); };
async function build() {
  const T = live(), me = ++S.job; numbers(); $('make1').disabled = !T.length; if (!T.length || !S.home) { S.film = null; run(false); $('tag').textContent = 'Add or tick a trip to see the preview'; return; }
  const film = new Film(T, S.home, opts()); $('tag').textContent = 'Loading the map';
  await film.ready(p => { if (me === S.job) $('tag').textContent = `Loading the map ${Math.round(p * 100)}%`; });
  if (me !== S.job) return; S.film = film; S.f = calm ? film.I * .42 : 0; fresh(); paint(); run(!calm);
  $('tag').textContent = S.sample ? 'Sample trips, not a real person' : `${Math.round(film.NF / FPS)} second preview`;
}
function fresh() { show('out', false); show('vid', false); show('cv', true); show('bar', true); $('vid').pause(); if (S.blob) { URL.revokeObjectURL($('vid').src); $('vid').removeAttribute('src'); S.blob = null; } }

/* ---------- roads and railways, fetched only when a trip needs them ---------- */
const FILES = { Road: 'map/road-2612.net.gz', Train: 'map/rail-2612.net.gz' }, nets = {}, ways = new Map();
function router(A, B, mode, limit) {
  if (!nets[mode]) return null;
  const k = [mode, ...A, ...B, limit].join(); if (!ways.has(k)) ways.set(k, route(nets[mode], A, B, { limit })?.pts ?? null);
  return ways.get(k);
}
async function network(mode) {
  const r = await fetch(FILES[mode]); if (!r.ok) throw new Error('network ' + r.status);
  let b = await r.arrayBuffer(); const u = new Uint8Array(b, 0, 2);
  if (u[0] === 31 && u[1] === 139) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); // still packed
  return loadNet(b);
}
// draw the current trips along roads and rail, one request at a time. Without the files the lines stay simple
let laying = Promise.resolve();
const lay = () => (laying = laying.then(async () => {
  const want = new Set(S.trips.flatMap(t => [...networks(t)])); if (!want.size) return;
  for (const m of want) if (!nets[m]) { $('tag').textContent = 'Loading roads and railways'; nets[m] = await network(m); }
  for (const t of S.trips) { if (t.hand) Object.assign(t, remake(t)); else reroute(t, (t.vias || []).map(q => q.p), router); await new Promise(r => setTimeout(r)); }
  [...$('list').children].forEach((li, i) => { li.querySelector(':scope > span').textContent = Math.round(S.trips[i].km).toLocaleString('en-IN') + ' km'; }); numbers(); await build();
}).catch(e => { console.warn(e); return build(); }));

/* ---------- the trip list ---------- */
function numbers() { const T = live(); $('sN').textContent = T.length; $('sK').textContent = Math.floor(T.reduce((s, t) => s + t.km, 0)).toLocaleString('en-IN'); $('sP').textContent = new Set(T.flatMap(t => t.name.split(' + '))).size; colours(); }
function colours() { const c = palette(live().length); let n = 0; [...$('list').children].forEach((li, i) => { const t = S.trips[i]; li.className = t.keep ? '' : 'off'; li.querySelector('i').style.background = t.keep ? c[n++] : 'transparent'; const w = li.querySelector('.dup'); if (w) { const u = t.keep && sameTrip(t, S.trips, S.off); w.textContent = u ? `You already have a trip to ${u.name}${u.hand ? '' : ', ' + rangeText(u.a, u.b, S.off)}. Untick one if it's the same journey.` : t.name === S.home?.name ? "That's your home town, so untick this one." : ''; w.hidden = !w.textContent; } }); }
function list() {
  $('list').replaceChildren(...S.trips.map((t, i) => {
    const li = document.createElement('li'), k = Object.assign(document.createElement('input'), { type: 'checkbox', checked: t.keep, id: 'k' + i }), bar = document.createElement('i'), box = document.createElement('div'), nm = Object.assign(document.createElement('input'), { value: t.name, maxLength: 40, id: 'n' + i }), sm = document.createElement('small'), md = Object.assign(document.createElement('select'), { id: 'm' + i }), km = document.createElement('span');
    k.setAttribute('aria-label', 'Include ' + t.name); nm.setAttribute('aria-label', 'Name of trip ' + (i + 1)); md.setAttribute('aria-label', 'Travel mode for ' + t.name);
    const mixed = t.hand && new Set([...t.hops.map(h => h.mode), t.back || t.hops[0].mode]).size > 1; for (const m of t.hand && !mixed ? ['Road', 'Train', 'Air', 'Boat'] : ['Auto', 'Road', 'Train', 'Air', 'Boat']) md.append(new Option(mixed && m === 'Auto' ? 'Mixed' : m, m)); md.value = (t.hand ? t.as || (mixed ? 'Auto' : t.hops[0].mode) : t.mode) || 'Auto';
    const how = () => { const m = [...new Set(t.acts.map(a => a[2].toLowerCase()))]; return t.hops.length > 1 || m.length > 1 ? `${t.stops.map(s => s.n).join(' → ')}, by ${m.length > 1 ? m.slice(0, -1).join(', ') + ' and ' + m.at(-1) : m[0]}` : modeText(t); };
    const sub = () => { sm.textContent = t.hand ? how() + (t.through ? ' via ' + t.through : '') + (t.back ? ', home direct' : '') + (t.month ? ', ' + MON[t.month - 1] : '') + (S.hand ? '' : ', added by you') : rangeText(t.a, t.b, S.off) + ', ' + modeText(t).toLowerCase() + (t.through ? ' via ' + t.through : ''); }; const dist = () => { km.textContent = Math.round(t.km).toLocaleString('en-IN') + ' km'; }; sub(); dist();
    k.onchange = () => { t.keep = k.checked; colours(); later(); }; nm.onchange = () => { const v = nm.value.trim(); if (!v) { nm.value = t.name; return; } t.name = v; if (t.stops.length === 1) t.stops[0].n = v; if (t.hand) { if (t.hops.length === 1) t.hops[0].n = v; else t.renamed = v; } later(); }; md.onchange = () => { if (t.hand) { t.as = md.value === 'Auto' ? null : md.value; Object.assign(t, remake(t)); dist(); numbers(); } else t.mode = md.value; sub(); later(); lay(); };
    box.append(nm, sm); li.append(k, bar, box, md, km); if (!t.hand) li.append(routeFix(t, i, () => { sub(); dist(); numbers(); later(); })); else li.append(journey(t, i), Object.assign(document.createElement('p'), { className: 'dup', role: 'status', hidden: true })); return li;
  }));
}
// for typed trips: carry on to more places, and say how you got home
const MODES = ['Road', 'Train', 'Air', 'Boat'];
function journey(t, i) {
  const box = document.createElement('div'); box.className = 'route';
  box.innerHTML = `<button type="button" aria-expanded="false">Add another stop</button><button type="button">Remove last stop</button><label class="note">Came home <select></select></label><div class="pop" hidden><label class="note">Got there by <select></select></label><input id="s${i}" autocomplete="off" placeholder="The next place"><ul hidden></ul></div>`;
  const [add, drop, homeward, pop] = box.children, back = homeward.querySelector('select'), how = pop.querySelector('select'), inp = pop.querySelector('input');
  back.append(new Option('the same way', ''), ...MODES.map(m => new Option('direct, by ' + m.toLowerCase(), m))); back.value = t.back || ''; back.setAttribute('aria-label', 'How you came home from ' + t.name);
  how.append(...MODES.map(m => new Option(m, m))); how.value = t.hops.at(-1).mode; inp.setAttribute('aria-label', 'Next place after ' + t.stops.at(-1).n);
  drop.hidden = t.hops.length < 2;
  const redo = () => { t.renamed = undefined; Object.assign(t, remake(t)); list(); numbers(); later(); lay(); };
  add.onclick = () => { pop.hidden = !pop.hidden; add.setAttribute('aria-expanded', !pop.hidden); if (!pop.hidden) inp.focus(); };
  drop.onclick = () => { t.hops.pop(); redo(); };
  back.onchange = () => { t.back = back.value || null; redo(); };
  suggest(inp, pop.querySelector('ul'), q => {
    if (q.n === t.hops.at(-1).n || q.n === S.home.name) return fail(q.n === S.home.name ? 'That is your home town. Use "Came home" to say how you got back.' : 'You are already there. Pick the next place.');
    fail(''); t.hops.push({ n: q.n, p: q.p, mode: how.value, via: [] }); redo();
  });
  return box;
}
// for file trips: name towns on the way where the recorded line is wrong
function routeFix(t, i, changed) {
  const box = document.createElement('div'); box.className = 'route';
  box.innerHTML = `<button type="button" aria-expanded="false">Add a town on the way</button><button type="button" hidden>Undo</button><div class="pop" hidden><input id="r${i}" autocomplete="off" placeholder="A town you passed through"><ul hidden></ul></div><p class="note" role="status" hidden></p>`;
  const [open, undo, pop, msg] = box.children, inp = pop.querySelector('input');
  inp.setAttribute('aria-label', 'Town on the way to ' + t.name);
  const apply = () => {
    const missed = reroute(t, (t.vias || []).map(q => q.p), router), bad = missed.map(n => t.vias[n].n);
    if (bad.length) t.vias = t.vias.filter((_, n) => !missed.includes(n));
    t.through = (t.vias || []).map(q => q.n).join(', '); undo.hidden = !t.through;
    msg.textContent = bad.length ? `${bad.join(', ')} doesn't fit a gap in this trip, so the recorded line stays.` : ''; msg.hidden = !bad.length; changed(); lay();
  };
  open.onclick = () => { pop.hidden = !pop.hidden; open.setAttribute('aria-expanded', !pop.hidden); if (!pop.hidden) inp.focus(); };
  undo.onclick = () => { t.vias = []; apply(); };
  undo.hidden = !t.through;
  suggest(inp, pop.querySelector('ul'), q => { (t.vias ||= []).push(q); inp.value = ''; apply(); });
  return box;
}
// typed trips are made again when the home town changes, and in typing-only mode when the year does
const remake = t => { const [first, ...stops] = t.hops, n = handTrip(t.seq, S.hand ? +$('year').value : t.year, S.home, first, first.mode, first.via, t.month, router, { stops, back: t.back, as: t.as }); return Object.assign(n, { keep: t.keep, through: t.through, renamed: t.renamed }, t.renamed && { name: t.renamed }); };
function pickTrips() {
  const min = +$('min').value, year = +$('year').value, found = S.hand ? [] : S.all.filter(t => t.max >= min); for (const t of found) t.keep ??= true;
  S.trips = [...found, ...S.extra.filter(t => t.year === year)].sort((a, b) => a.a - b.a);
  const other = [...new Set(S.extra.filter(t => t.year !== year).map(t => t.year))];
  fail(!S.hand && !S.trips.length ? 'No trips that far from home in this file. Try a shorter distance, another year, or another home town.' : other.length ? `Some trips you added are for ${other.join(' and ')}. Choose that year to see them.` : ''); list(); numbers(); build(); lay();
}
function find() { S.home = S.homeList[+$('home').value || 0]; if (!S.home) return fail('This file has too little data for that year.'); S.all = findTrips(S.D, +$('year').value, S.home, S.places); S.extra = S.extra.map(remake); const far = S.all.filter(t => t.max >= 60).length; $('min').value = far >= 6 ? '60' : '25'; pickTrips(); }
function setYear() { const year = +$('year').value; S.homeList = homes(S.D, year, S.places); if (!S.homeList.length && S.home && S.extra.some(t => t.year === year)) S.homeList = [S.home]; $('home').replaceChildren(...S.homeList.map((h, i) => new Option(h.name, i))); find(); }
async function open(files) {
  fail(''); if (!files.length) return; $('pick').textContent = $('addFile').textContent = 'Reading'; await new Promise(r => setTimeout(r, 30));
  try {
    const J = []; for (const f of files) J.push(JSON.parse(await f.text())); const D = readTimeline(J), Y = years(D); if (!Y.length) throw new Error('empty');
    S.places = await placesReady; S.D = D; S.off = D.off; S.hand = false; S.sample = false; const typed = S.extra.map(t => t.year); $('year').replaceChildren(...[...new Set([...Y, ...typed])].sort((a, b) => b - a).map(y => new Option(y, y))); $('year').value = Y.find(y => y === typed.at(-1)) || defaultYear(Y); editor(); setYear();
  } catch (e) { console.warn(e); fail(e.message === 'format' ? "This file isn't a Google Timeline export. Look for Timeline.json on Android or location-history.json on iPhone." : e.message === 'empty' ? 'This Timeline file is empty. Timeline may have been switched off on that phone. You can type your trips instead.' : e instanceof SyntaxError ? "This file couldn't be read. It may be incomplete, so try exporting it again." : 'Something went wrong while reading this file. Please try again, or type your trips instead.'); }
  $('pick').textContent = 'Choose file'; $('addFile').textContent = 'Add my Timeline file'; $('file').value = '';
}
function editor() { show('start', false); show('edit', true); document.querySelector('.stage').classList.add('busy'); show('adder', S.hand); show('hqBox', S.hand); show('more', !S.hand); show('addFile', S.hand); $('addTitle').textContent = S.hand ? 'Add your trips' : 'Add a trip that the file missed'; show('homeL', !S.hand); show('minL', !S.hand); show('datesL', !S.hand); show('routeHelp', !S.hand); $('head').textContent = S.hand ? 'Your trips' : 'We found your trips'; document.getElementById('make').scrollIntoView({ block: 'start' }); }
$('file').onchange = e => open([...e.target.files]);
for (const id of ['pick', 'addFile']) $(id).onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('file').click(); } };
$('more').onclick = () => { show('adder', true); show('more', false); $('tq').focus(); };
const drop = $('drop'); for (const n of ['dragenter', 'dragover']) addEventListener(n, e => { e.preventDefault(); drop.classList.add('on'); }); for (const n of ['dragleave', 'drop']) addEventListener(n, e => { e.preventDefault(); drop.classList.remove('on'); }); addEventListener('drop', e => open([...e.dataTransfer.files]));
$('year').onchange = () => { if (!S.hand) return setYear(); if (S.home) S.extra = S.extra.map(remake); pickTrips(); }; $('home').onchange = find; $('min').onchange = pickTrips; $('len').onchange = $('dates').onchange = later; $('title').oninput = later;
$('again').onclick = () => location.reload();

/* ---------- typing trips by hand ---------- */
$('hand').onclick = async () => { S.places = await placesReady; S.hand = true; S.sample = false; S.trips = []; S.extra = []; S.home = null; const y = new Date().getFullYear(), Y = [0, 1, 2, 3, 4, 5].map(i => y - i); $('year').replaceChildren(...Y.map(v => new Option(v, v))); $('year').value = defaultYear(Y); fail(''); editor(); list(); build(); $('hq').focus({ preventScroll: true }); };
function suggest(inp, ul, pick) {
  const draw = () => { const L = S.places ? S.places.search(inp.value) : []; ul.replaceChildren(...L.map(q => { const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b.textContent = q.n + ', ' + (country(q.c)); b.onclick = () => { ul.hidden = true; pick(q); }; li.append(b); return li; })); ul.hidden = !L.length; };
  inp.oninput = draw; inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ul.querySelector('button')?.click(); } if (e.key === 'Escape') ul.hidden = true; }; addEventListener('click', e => { if (!inp.parentElement.contains(e.target)) ul.hidden = true; });
}
const names = (() => { try { return new Intl.DisplayNames(['en'], { type: 'region' }); } catch { return null; } })(), country = c => names?.of(c) || c;
suggest($('hq'), $('hl'), q => { S.home = { name: q.n, city: q.p, p: q.p }; $('hq').value = q.n; S.extra = S.extra.map(remake); pickTrips(); $('tq').focus(); });
let vias = [];
const showVias = () => { $('viaText').textContent = 'Going through ' + vias.map(q => q.n).join(', '); show('vias', !!vias.length); };
suggest($('vq'), $('vl'), q => { vias.push(q); $('vq').value = ''; showVias(); $('tq').focus(); });
$('viaClear').onclick = () => { vias = []; showVias(); };
suggest($('tq'), $('tl'), q => { if (!S.home) { fail('Choose your home town first.'); $('hq').focus(); return; } fail(''); if (q.n === S.home.name) return fail('That is your home town. Pick a place you travelled to.'); S.extra.push(Object.assign(handTrip(S.extra.length, +$('year').value, S.home, q, $('tm').value, vias.map(v => v.p), +$('tw').value, router), { keep: true, through: vias.map(v => v.n).join(', ') })); vias = []; showVias(); $('tq').value = $('tw').value = ''; pickTrips(); $('tq').focus(); });

/* ---------- making and saving ---------- */
let stop = false, lock = null;
$('cancel').onclick = () => { stop = true; };
$('make1').onclick = async () => {
  clearTimeout(wait); await laying; await build(); const film = S.film; if (!film) return; run(false); stop = false; fail(''); show('work', true); $('make1').disabled = true; const t0 = performance.now(); try { lock = await navigator.wakeLock?.request('screen'); } catch { }
  try {
    const b = await makeVideo(film, !!$('size').value, p => { $('pg').value = p; const s = (performance.now() - t0) / 1000, l = p > .04 ? s / p - s : 0; $('pt').textContent = `${Math.round(p * 100)}%` + (l ? `, about ${l > 90 ? Math.round(l / 60) + ' minutes' : Math.max(1, Math.round(l)) + ' seconds'} left` : ''); }, () => stop);
    if (b) { S.blob = b; $('vid').src = URL.createObjectURL(b); show('vid', true); show('cv', false); show('bar', false); $('tag').textContent = `${(b.size / 1e6).toFixed(0)} MB, ${b.type === 'video/mp4' ? 'MP4' : 'WebM'}`; $('cap').value = caption(); saving(); show('out', true); $('out').scrollIntoView({ block: 'nearest' }); }
  } catch (e) { console.warn(e); fail(e.message === 'unsupported' ? "This browser can't make videos. Please open the page in an up-to-date Chrome or Safari." : 'The video stopped before it finished. Try "Smaller file, 720p", or close other apps and try again.'); }
  show('work', false); $('pg').value = 0; $('make1').disabled = false; try { await lock?.release(); } catch { }
};
const file = () => new File([S.blob], `my-travels-${$('year').value}.${S.blob.type === 'video/mp4' ? 'mp4' : 'webm'}`, { type: S.blob.type });
function saving() { let can = false; try { can = navigator.canShare?.({ files: [file()] }); } catch { } show('share', !!can); }
$('save').onclick = () => { const a = Object.assign(document.createElement('a'), { href: $('vid').src, download: file().name }); document.body.append(a); a.click(); a.remove(); };
$('share').onclick = () => navigator.share({ files: [file()] }).catch(() => { });
$('copy').onclick = async () => { try { await navigator.clipboard.writeText($('cap').value); $('copy').textContent = 'Copied'; } catch { $('cap').select(); $('copy').textContent = 'Selected, now copy'; } setTimeout(() => { $('copy').textContent = 'Copy caption'; }, 2000); };
function caption() { const F = S.film, km = F.sum.at(-1), r = km >= 1000 ? Math.floor(km / 500) * 500 : Math.floor(km / 50) * 50, y = $('year').value, P = F.groups.slice(0, 6).map(g => g.nm), pc = Math.round(km / 40075 * 100), by = ['Train', 'Road', 'Air', 'Boat'].filter(m => F.by[m] >= 1).map(m => m.toLowerCase()), n = live().length; return [`${n} ${n === 1 ? 'trip' : 'trips'} in ${y}. ${r.toLocaleString('en-IN')}+ km.` + (pc >= 15 ? ` That's about ${pc}% of the way around the Earth.` : ''), P.join(', ') + (F.groups.length > 6 ? ' and more.' : '.'), `By ${by.length > 1 ? by.slice(0, -1).join(', ') + ' and ' + by.at(-1) : by[0]}.`, `#${y}Recap #TravelReels #MyYearOnTheMap`].join('\n\n'); }

/* ---------- start with a sample, so the page shows what it makes ---------- */
const placesReady = fetch('cities.csv').then(r => { if (!r.ok) throw 0; return r.text(); }).then(t => new Places(t));
if (/iPhone|iPad/.test(navigator.userAgent)) $('iphone').parentElement.prepend($('iphone'));
placesReady.then(P => {
  if (!S.sample) return; const at = n => P.all.find(q => q.n === n && q.c === 'IN'), h = at('Hyderabad'), y = new Date().getFullYear(); S.home = { name: h.n, city: h.p, p: h.p };
  S.trips = [['Visakhapatnam', 'Train', [[17.97, 79.6], [16.51, 80.65], [17.0, 81.8]]], ['Hampi', 'Road', [[16.2, 77.36]]], ['Goa', 'Air'], ['Bengaluru', 'Train', [[15.83, 78.04], [14.68, 77.6]]], ['Jaipur', 'Air'], ['Srisailam', 'Road']].map(([n, m, via], i) => { const q = at(n) || (n === 'Bengaluru' ? { n, p: [12.972, 77.594] } : null); return q && Object.assign(handTrip(i, y, S.home, q, m, via), { keep: true }); }).filter(Boolean); build(); requestAnimationFrame(tick);
}).catch(() => { $('tag').textContent = 'The map could not load. Please refresh the page.'; });
