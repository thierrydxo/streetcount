'use strict';
/* StreetCount — volunteer walk & bike audit app for Ecology Action (prototype).
   Vanilla JS. Hash routes (#map, #count, #audit-ID…) pick a view function that returns HTML;
   clicks are routed through data-a="action". All data lives in localStorage on this device. */

const KEY = 'streetcount-v1';
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad2 = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const dayOffset = n => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const MIN = 60000;

/* ================= state ================= */
function makeSlots(site, i) {
  const needed = site.level === 2 || site.priority ? 3 : 2;
  const plan = [
    { d: 1 + (i % 3), start: '07:00', peak: true },
    { d: 2 + (i % 3), start: '16:00', peak: true },
    { d: 4 + (i % 3), start: '10:00', peak: false },
  ];
  const slots = plan.map((p, k) => ({
    id: `${site.id}-${dayOffset(p.d)}-${k}`, date: dayOffset(p.d), start: p.start, mins: 120, peak: p.peak, needed,
    taken: (i === 5 && k === 0) ? needed : (i + k) % needed,
  }));
  if (['pac-cath', 'arana-gulch', 'westcliff-bay', 'water-ocean'].includes(site.id)) {
    const now = new Date();
    slots.unshift({ id: `${site.id}-${ymd(now)}-now`, date: ymd(now), start: `${pad2(now.getHours())}:00`, mins: 120, peak: false, needed, taken: 0, now: true });
  }
  return slots;
}
const seedSites = () => SEED_SITES.map((s, i) => ({ ...s, slots: makeSlots(s, i), audits: 6 + (i * 7) % 23 }));
const freshState = () => ({
  v: 1, user: null, onboarded: false, theme: 'system', seededOn: ymd(new Date()), sites: seedSites(),
  claims: [], audits: [], active: null, materials: {}, autoApprove: true,
});
function loadState() {
  try { const raw = localStorage.getItem(KEY); if (raw) { const s = JSON.parse(raw); if (s && s.v === 1) return s; } } catch (e) { /* private mode */ }
  return freshState();
}
let state = loadState();
// Some browsers (private windows, embedded previews) block storage entirely.
// Then the app still runs, but nothing survives a reload; quota errors are handled separately.
const STORAGE = (() => { try { localStorage.setItem('__sc', '1'); localStorage.removeItem('__sc'); return true; } catch (e) { return false; } })();
function save() {
  if (!STORAGE) return true;
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
  catch (e) { return false; }
}
// Refresh the sample schedule each new day; keep supervisor-posted sites.
if (state.seededOn !== ymd(new Date())) {
  state.sites = seedSites().map(f => { const o = state.sites.find(s => s.id === f.id); return o ? { ...f, audits: o.audits } : f; })
    .concat(state.sites.filter(s => s.custom));
  state.seededOn = ymd(new Date());
  save();
}
// Requests left pending when the page closed get the simulated approval now.
if (state.autoApprove) state.claims.forEach(c => { if (c.status === 'pending') c.status = 'approved'; });

const ui = { sel: null, filter: 'all', q: '', youTab: 'progress', schedTab: 'up', superTab: 'requests', learn: null, me: null, ci: null, cyc: null, rep: null, pr: null, certified: false, newBadge: null, modalFn: null };

/* ================= helpers ================= */
const site = id => state.sites.find(s => s.id === id);
const lvl = () => state.user?.level || 1;
const slotStart = sl => new Date(`${sl.date}T${sl.start}`).getTime();
const slotEnd = sl => slotStart(sl) + sl.mins * MIN;
const openSlots = s => s.slots.filter(sl => sl.taken < sl.needed && slotEnd(sl) > Date.now());
const activeClaims = () => state.claims.filter(c => c.status === 'pending' || c.status === 'approved');
const fmtDay = d => {
  if (d === ymd(new Date())) return 'Today';
  if (d === dayOffset(1)) return 'Tomorrow';
  return new Date(d + 'T00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
};
const fmtT = ms => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const fmtRange = sl => `${fmtT(slotStart(sl))} – ${fmtT(slotEnd(sl))}`;
const slotWhen = sl => sl.now ? `Now · until ${fmtT(slotEnd(sl))}` : `${fmtDay(sl.date)} · ${fmtRange(sl)}`;
const mdy = ms => { const d = new Date(ms); return `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}/${d.getFullYear()}`; };
const hm24 = ms => { const d = new Date(ms); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
function fmtClock(ms) {
  const t = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60;
  return h ? `${h}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`;
}
const checkinText = a => !a.checkin ? 'Not recorded' : a.checkin.method === 'landmark' ? `Landmark: ${a.checkin.landmark}` : 'Confirmed at site';
const initials = n => (n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');

let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2800);
}
function showModal(fn) { ui.modalFn = fn; refreshModal(true); }
function refreshModal(fresh) {
  const m = $('#modal'); const top = fresh ? 0 : ($('.panel', m)?.scrollTop || 0);
  m.innerHTML = `<div class="bd" data-a="closeModal"></div><div class="panel" role="dialog" aria-modal="true"><div class="grab"></div>${ui.modalFn()}</div>`;
  m.classList.add('open'); $('.panel', m).scrollTop = top;
}
function closeModal() { $('#modal').classList.remove('open'); $('#modal').innerHTML = ''; ui.modalFn = null; }

/* ================= audit maths ================= */
const questionsFor = a => QUESTIONS.filter(q => q.level <= a.volunteer.level);
const dirsOf = a => (a.answers.dirs || 'NS').split('');
function countsFor(a, d) {
  const c = Object.fromEntries(MODES.map(m => [m.id, 0]));
  for (const t of a.taps) if (!d || t.d === d) c[t.m]++;
  return c;
}
const peopleTotal = (a, d) => { const c = countsFor(a, d); return PEOPLE_MODES.reduce((s, k) => s + c[k], 0); };
const ivlMs = a => (+a.answers.interval || 15) * MIN;
const elapsed = a => (a.endedAt || Date.now()) - a.startedAt;
function buckets(a) {
  const n = Math.max(Math.ceil(a.plannedMins * MIN / ivlMs(a)), Math.floor(elapsed(a) / ivlMs(a)) + 1);
  const out = Array.from({ length: n }, () => ({}));
  for (const t of a.taps) {
    const i = Math.min(n - 1, Math.floor((t.t - a.startedAt) / ivlMs(a)));
    const b = out[i][t.d] || (out[i][t.d] = Object.fromEntries(MODES.map(m => [m.id, 0])));
    b[t.m]++;
  }
  return out;
}
const bucketPeople = b => Object.values(b).reduce((s, c) => s + PEOPLE_MODES.reduce((x, k) => x + c[k], 0), 0);
function isAnswered(q, v) {
  if (q.type === 'multi') return Array.isArray(v) && v.length > 0;
  if (q.type === 'text' || q.type === 'photo') return !!v;
  return v !== undefined && v !== null && v !== '';
}
function computeFlags(a) {
  const f = [];
  if (!a.scheduled) f.push('Unscheduled audit (no booked slot)');
  if (a.outsideWindow) f.push('Started outside the booked time window');
  if (a.endReason) f.push(`Ended early after ${Math.round(elapsed(a) / MIN)} of ${a.plannedMins} min: ${a.endReason}`);
  if (!peopleTotal(a)) f.push('No people counted');
  let rapid = 0;
  for (let i = 1; i < a.taps.length; i++) {
    const p = a.taps[i - 1], t = a.taps[i];
    if (t.m === p.m && t.d === p.d && t.t - p.t < 250) rapid++;
  }
  if (rapid >= 3) f.push(`Possible double-taps (${rapid} taps under 0.25 s apart)`);
  const scale = 15 * MIN / ivlMs(a);
  buckets(a).forEach((b, i) => { if (bucketPeople(b) * scale > 400) f.push(`Unusually high count in interval ${i + 1}`); });
  const missing = questionsFor(a).filter(q => !q.optional && !isAnswered(q, a.answers[q.id]));
  if (missing.length) f.push(`Missing set-up answers: ${missing.map(q => q.field).join(', ')}`);
  return f;
}
const answerText = (q, v) => {
  if (v === undefined || v === null || v === '') return '—';
  if (q.type === 'multi') return v.join(', ');
  if (q.type === 'dirs') return v.split('').map(d => `${DIR_LABELS[d][0]} ${DIR_LABELS[d][1]}`).join(', ');
  if (q.type === 'number') return v === 'none' ? (q.none || 'None') : `${v} ${q.unit}`;
  if (q.type === 'photo') return 'Added';
  if (q.id === 'interval') return `${v} min`;
  return String(v);
};

/* ================= export (data dictionary columns) ================= */
const COUNT_HEAD = ['audit_id', 'station_id', 'site_name', 'latitude', 'longitude', 'date', 'start_time', 'end_time', 'volunteer_code', 'volunteer_level',
  'audit_setting', 'pedestrian_facility', 'bike_facility', 'surrounding_land_use', 'directions', 'time_interval_min',
  'incline', 'posted_speed_mph', 'through_lanes', 'bike_lane_width_ft', 'existing_features', 'recommendations',
  'interval_start', 'interval_end', 'direction', 'direction_label', 'walkers', 'joggers_runners', 'cyclists', 'skaters_scooters', 'other_modes', 'helmets_worn', 'crash_near_miss',
  'checkin_method', 'checkin_landmark', 'scheduled', 'quality_flags', 'status'];
function countRows(a) {
  const s = site(a.siteId) || { name: a.siteName, lat: '', lng: '' }, A = a.answers, ivl = ivlMs(a);
  const num = v => v === 'none' ? 0 : v;
  const base = [a.id, a.siteId, s.name, s.lat, s.lng, mdy(a.startedAt), hm24(a.startedAt), hm24(a.endedAt), a.volunteer.code, a.volunteer.level,
    A.setting, A.ped, A.bike, (A.land || []).join('; '), dirsOf(a).map(d => DIR_LABELS[d][0]).join(''), A.interval,
    A.incline, num(A.speed), A.lanes, num(A.bikewidth), (A.features || []).join('; '), A.recs];
  const rows = [];
  buckets(a).forEach((b, i) => dirsOf(a).forEach(d => {
    const c = b[d] || {};
    rows.push([...base, hm24(a.startedAt + i * ivl), hm24(a.startedAt + (i + 1) * ivl), DIR_LABELS[d][0], DIR_LABELS[d][1],
      ...MODES.map(m => c[m.id] || 0), a.checkin?.method || '', a.checkin?.landmark || '', a.scheduled ? 'Y' : 'N', (a.flags || computeFlags(a)).join(' | '), a.status]);
  }));
  return rows;
}
const cycRows = a => a.cyclists.map(c => [a.id, a.siteId, mdy(c.t), hm24(c.t), DIR_LABELS[c.d][0], c.age || '', c.gender || '', c.helmet || '', c.traffic || '']);
const CYC_HEAD = ['audit_id', 'station_id', 'date', 'time', 'direction', 'approx_age', 'gender', 'helmet', 'riding_with_traffic'];
/* Published pages can't download files, so data leaves by clipboard. Copied as tab-separated
   rows: Google Sheets and Excel split those into columns on paste (plain CSV lands in one column). */
const toTSV = rows => rows.map(r => r.map(v => String(v ?? '').replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
function copyText(text, what) {
  // Must run straight from the click so the browser allows clipboard access.
  const manual = () => {
    showModal(() => `<h2 class="h2">Copy ${esc(what)}</h2><p class="small" style="margin:6px 0 10px">Your browser blocked automatic copying. The text below is selected: press Copy (Ctrl/⌘+C), then paste into cell A1 of a spreadsheet.</p>
      <textarea class="input num" id="copybox" rows="9" readonly style="font-size:12px;white-space:pre">${esc(text)}</textarea>`);
    setTimeout(() => { const b = $('#copybox'); if (b) { b.focus(); b.select(); } }, 60);
  };
  const done = () => toast(`Copied ${what}. Paste into cell A1 of a spreadsheet.`);
  // The published page runs in a frame that blocks navigator.clipboard, but the older
  // synchronous copy command usually still works from a click, so try it first.
  const ta = document.createElement('textarea');
  ta.value = text; ta.readOnly = true;
  ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0';
  document.body.appendChild(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
  ta.remove();
  if (ok) return done();
  if (!navigator.clipboard?.writeText) return manual();
  navigator.clipboard.writeText(text).then(done, manual);
}
function copyAudits(list, kind) {
  if (!list.length) return toast('No audits to copy yet');
  if (kind === 'cyc') {
    const rows = list.flatMap(cycRows);
    if (!rows.length) return toast('No cyclist log entries yet');
    return copyText(toTSV([CYC_HEAD, ...rows]), `cyclist log (${rows.length} row${rows.length > 1 ? 's' : ''})`);
  }
  const rows = list.flatMap(countRows);
  copyText(toTSV([COUNT_HEAD, ...rows]), `counts (${rows.length} rows)`);
}
// Copy buttons: data-id limits them to one audit; without it they copy every audit on this device.
const copyButtons = (list, id = '') => `<div class="row" style="gap:8px;flex-wrap:wrap">
  <button class="btn soft sm" data-a="copyCounts" data-id="${id}">${icon('copy', 16)} Copy counts</button>
  ${list.some(a => a.cyclists.length) ? `<button class="btn soft sm" data-a="copyCyc" data-id="${id}">${icon('copy', 16)} Copy cyclist log</button>` : ''}</div>`;

/* ================= photos ================= */
function compress(file, max = 900) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', 0.7));
    };
    img.onerror = rej; img.src = url;
  });
}

/* ================= map =================
   No map tiles: the streets are drawn from streets.json, a simplified OpenStreetMap extract
   of central Santa Cruz (made by tools/make-streets.pl). The single-file build inlines it as
   window.STREETS. Nothing loads from outside, so the map works on a published page and offline. */
let map, pinLayer, streetFeats = [];
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
function decodeStreets(d) {
  return d.f.map(f => {
    const pts = []; let x = 0, y = 0;
    for (let i = 1; i < f.length; i += 2) { if (i === 1) { x = f[1]; y = f[2]; } else { x += f[i]; y += f[i + 1]; } pts.push([y / 1e5, x / 1e5]); }
    return { cls: f[0], pts };
  });
}
function streetStyle(cls, z) {
  const k = Math.pow(2, z - 15), road = css('--map-road'), water = css('--map-water');
  switch (cls) {
    case 'o': case 'w': return { stroke: false, fill: true, fillColor: water, fillOpacity: 1 };
    case 'g': return { stroke: false, fill: true, fillColor: css('--map-park'), fillOpacity: 1 };
    case 's': return { stroke: false, fill: true, fillColor: css('--map-sand'), fillOpacity: 1 };
    case 'c': return { color: css('--map-shore'), weight: Math.max(1, 1.5 * k), opacity: 1, fill: false };
    case 'v': return { color: water, weight: Math.max(2, 5 * k), opacity: 1, fill: false };
    case 'p': return { color: css('--map-path'), weight: Math.max(1, 1.6 * k), opacity: 1, dashArray: z >= 15 ? '5 5' : null, fill: false };
    case 'r': return { color: road, weight: Math.max(1.2, 4.5 * k), opacity: 1, fill: false };
    default: return { color: css('--map-major'), weight: Math.max(2, 8 * k), opacity: 1, fill: false };
  }
}
function drawStreets(data) {
  const renderer = L.canvas({ padding: 0.3 }), z = map.getZoom();
  streetFeats = decodeStreets(data).map(f => {
    const opt = { ...streetStyle(f.cls, z), renderer, interactive: false, lineCap: 'round', lineJoin: 'round' };
    return Object.assign('owgs'.includes(f.cls) ? L.polygon(f.pts, opt) : L.polyline(f.pts, opt), { cls: f.cls }).addTo(map);
  });
  pinLayer.eachLayer(l => l.setZIndexOffset?.(1000));
}
function restyleStreets() { if (!map) return; const z = map.getZoom(); streetFeats.forEach(l => l.setStyle(streetStyle(l.cls, z))); }
function loadStreets() {
  if (window.STREETS) return Promise.resolve(window.STREETS);
  return fetch('streets.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
}
function initMap() {
  if (map) return;
  if (!window.L) { $('#map').innerHTML = '<div class="map-fallback">The map could not load. Sites are listed below.</div>'; return; }
  // The OpenStreetMap credit lives in the legend card (Leaflet's corner spot sits under the site cards).
  map = L.map('map', { zoomControl: false, attributionControl: false, minZoom: 13, maxZoom: 18, maxBounds: [[36.93, -122.09], [37.01, -121.965]], maxBoundsViscosity: 0.9 })
    .setView([36.9705, -122.0265], 14);
  pinLayer = L.layerGroup().addTo(map);
  map.on('click', () => { if (ui.sel) { ui.sel = null; render(); } });
  map.on('zoomend', restyleStreets);
  loadStreets().then(drawStreets).catch(() => toast('Street map could not load. Pins still work.'));
}
function filteredSites() {
  const q = ui.q.trim().toLowerCase();
  return state.sites.filter(s => {
    if (q && !s.name.toLowerCase().includes(q)) return false;
    if (ui.filter === 'open') return openSlots(s).length > 0;
    if (ui.filter === 'l1') return s.level === 1;
    if (ui.filter === 'peak') return openSlots(s).some(x => x.peak);
    if (ui.filter === 'priority') return !!s.priority;
    return true;
  });
}
function drawPins() {
  if (!map) return;
  pinLayer.clearLayers();
  filteredSites().forEach(s => {
    const locked = s.level > lvl(), full = !openSlots(s).length;
    const cls = [full ? 'full' : '', locked ? 'l2' : '', ui.sel === s.id ? 'sel' : ''].join(' ');
    const inner = locked ? icon('lock', 13) : s.priority ? icon('star', 13) : '';
    L.marker([s.lat, s.lng], { title: s.name, icon: L.divIcon({ className: '', html: `<div class="pin ${cls}">${inner}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] }) })
      .on('click', e => { L.DomEvent.stopPropagation(e); selectSite(s.id); }).addTo(pinLayer);
  });
}
function selectSite(id) {
  if (ui.sel !== id) ui.more = false;
  ui.sel = id; if (location.hash !== '#map') { location.hash = '#map'; } else render();
  const s = site(id);
  if (map && s) setTimeout(() => {
    map.invalidateSize();
    const p = map.latLngToContainerPoint([s.lat, s.lng]), sz = map.getSize();
    map.panBy([p.x - sz.x / 2, p.y - sz.y * 0.24], { animate: true });
  }, 30);
}

/* ================= views ================= */
const VIEWS = {};
const FILTERS = [
  { id: 'all', label: 'All' }, { id: 'open', label: 'Open slots' }, { id: 'l1', label: 'Level 1' },
  { id: 'peak', label: 'Peak hours', icon: 'clock' }, { id: 'priority', label: 'Priority', icon: 'star' },
];

VIEWS.map = () => {
  const sel = ui.sel && site(ui.sel);
  // While a site card is open, only the search bar and filters float over the map:
  // zoom buttons and the pin key would otherwise sit on top of the card.
  return `
  <div class="map-top">
    <label class="search">${icon('search')}<input data-in="q" placeholder="Search streets or intersections" value="${esc(ui.q)}" autocomplete="off" aria-label="Search sites"></label>
    <div class="chips">${FILTERS.map(f => `<button class="chip ${ui.filter === f.id ? 'on' : ''}" data-a="filter" data-v="${f.id}">${f.icon ? icon(f.icon, 15) : ''}${f.label}</button>`).join('')}</div>
  </div>
  <a class="osm" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>
  ${sel ? '' : `<div class="map-fabs"><button class="iconbtn" data-a="zoom" data-v="1" aria-label="Zoom in">${icon('plus')}</button><button class="iconbtn" data-a="zoom" data-v="-1" aria-label="Zoom out">${icon('minus')}</button></div>`}
  <div class="sheet-wrap">${sel ? siteSheet(sel) : peekList()}</div>`;
};
function peekList() {
  const list = filteredSites();
  const key = `<div class="pin-key" aria-label="Pin colors"><span><i style="background:var(--accent)"></i>Open</span><span><i style="background:var(--dark)"></i>Level 2</span><span><i style="background:#8C8C96"></i>Full</span></div>`;
  if (!list.length) return `${key}<div class="peek"><div class="card">No sites match. Try another filter.</div></div>`;
  return `${key}<div class="peek">${list.map(s => {
    const n = openSlots(s).length;
    return `<button class="card" data-a="sel" data-id="${s.id}">
      <div class="eyebrow">${esc(s.kind)}${s.priority ? ' · Priority' : ''}</div>
      <div style="font-weight:800;font-size:16.5px;margin-top:4px">${esc(s.name)}</div>
      <div class="small" style="margin-top:4px">${n ? `${n} open slot${n > 1 ? 's' : ''}` : 'Fully booked'} · Level ${s.level}</div>
    </button>`;
  }).join('')}</div>`;
}
function miniStat(label, v, max, sub) {
  return `<div><small>${label}</small><b class="num">${v}</b>${max ? `<div class="bar"><i style="width:${Math.min(100, v / max * 100)}%"></i></div>` : ''}${sub ? `<small class="sub">${sub}</small>` : ''}</div>`;
}
// Site card, mockup layout: name, three stats, two buttons. Slots and the background sheet sit behind Details.
function siteSheet(s) {
  const locked = s.level > lvl(), now = Date.now();
  const slots = s.slots.filter(sl => slotEnd(sl) > now).sort((a, b) => slotStart(a) - slotStart(b));
  const open = openSlots(s).length, perHr = k => Math.round(s.last[k] / s.last.hours);
  const live = state.claims.find(c => c.siteId === s.id && c.status === 'approved' && now >= slotStart(c) - 30 * MIN && now <= slotStart(c) + c.mins * MIN);
  const cta = live ? `<button class="btn primary grow" data-a="checkin" data-id="${live.id}">${icon('pin', 20)} Check in now</button>`
    : locked ? `<button class="btn primary grow" disabled>${icon('lock', 18)} Level 2 site</button>`
    : `<button class="btn primary grow" data-a="moreSlots">${icon('calendar', 20)} Claim a slot</button>`;
  return `<div class="bsheet">
    <div class="grab"></div>
    <div class="row between" style="align-items:flex-start">
      <div class="grow">
        <div class="eyebrow">${esc(s.kind)}${s.priority ? ' · Priority site' : ''}</div>
        <h2 class="h2" style="margin-top:4px">${esc(s.name)}</h2>
        <p class="small" style="margin-top:4px">${esc(s.setting)} · Level ${s.level} · ${s.audits} audits</p>
      </div>
      <button class="iconbtn flat" data-a="unsel" aria-label="Close site">${icon('x')}</button>
    </div>
    <div class="mini-stats">
      ${miniStat('Walkers / hr', perHr('walk'), 180)}
      ${miniStat('Cyclists / hr', perHr('bike'), 180)}
      ${miniStat('Open slots', open, 0, open ? (slots.find(sl => sl.taken < sl.needed)?.now ? 'One is now' : 'Next ' + fmtDay(slots.find(sl => sl.taken < sl.needed).date).replace(/,.*$/, '')) : 'Fully booked')}
    </div>
    ${locked ? `<p class="small" style="margin:-4px 0 12px">${icon('lock', 14, 'inl')} Finish Level 2 training to audit here. <button class="link" data-a="upgrade">Upgrade</button></p>` : ''}
    <div class="row">${cta}<button class="btn ghost" data-a="more" aria-expanded="${!!ui.more}">${ui.more ? 'Less' : 'Details'}</button></div>
    ${ui.more ? `<div id="site-more">
      <h3 class="h3" style="margin:18px 0 2px">Time slots</h3>
      ${slots.map(sl => slotRow(s, sl, locked)).join('') || '<p class="small">No upcoming slots.</p>'}
      <h3 class="h3" style="margin:18px 0 6px">Where to stand</h3>
      <p style="font-size:15px;line-height:1.45">${esc(s.stand)}</p>
      <p class="small" style="margin-top:6px">${esc(s.notes)} Last count: ${s.last.walk} walkers, ${s.last.bike} cyclists in ${s.last.hours} hr${s.custom ? '' : ' (sample data)'}.</p>
      <div class="row" style="margin-top:12px;gap:18px;flex-wrap:wrap">
        <a class="link" href="https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}" target="_blank" rel="noopener" style="text-decoration:none">Directions ↗</a>
        ${locked ? '' : `<button class="link" data-a="startHere" data-id="${s.id}">Start an unscheduled audit</button>`}
      </div>
    </div>` : ''}
  </div>`;
}

function slotRow(s, sl, locked) {
  const mine = activeClaims().find(c => c.slotId === sl.id) || state.claims.find(c => c.slotId === sl.id && c.status === 'completed');
  let right;
  if (mine) right = `<span class="tag ${mine.status === 'pending' ? 'warn' : 'ok'}">${mine.status === 'pending' ? 'Pending' : mine.status === 'completed' ? 'Done' : 'Approved'}</span>`;
  else if (sl.taken >= sl.needed) right = '<span class="tag">Full</span>';
  else if (locked) right = `<span class="tag">${icon('lock', 12)} Level 2</span>`;
  else right = `<button class="btn soft sm" data-a="claim" data-site="${s.id}" data-slot="${sl.id}">Claim</button>`;
  return `<div class="kv" style="align-items:center"><div><div style="font-weight:700">${slotWhen(sl)}</div>
    <div class="small">${sl.peak ? 'Peak' : 'Off-peak'} · ${sl.mins / 60} hr · ${Math.max(0, sl.needed - sl.taken)} of ${sl.needed} spots open</div></div>${right}</div>`;
}

/* ---------- schedule ---------- */
VIEWS.schedule = () => {
  const now = Date.now();
  const cEnd = c => slotStart(c) + c.mins * MIN;
  const up = activeClaims().filter(c => cEnd(c) > now).sort((a, b) => slotStart(a) - slotStart(b));
  const past = state.claims.filter(c => !up.includes(c)).sort((a, b) => slotStart(b) - slotStart(a));
  const list = ui.schedTab === 'up' ? up : past;
  return `<div class="screen pad">
    <div class="eyebrow">Your audits</div><h1 class="h1">Schedule</h1>
    <div class="seg" style="margin:16px 0">
      <button class="${ui.schedTab === 'up' ? 'on' : ''}" data-a="schedTab" data-v="up">Upcoming (${up.length})</button>
      <button class="${ui.schedTab === 'past' ? 'on' : ''}" data-a="schedTab" data-v="past">Past (${past.length})</button>
    </div>
    <div class="stack">${list.map(c => claimCard(c, now)).join('') || `<div class="card" style="text-align:center;padding:28px 18px">
      <div style="color:var(--accent);display:grid;place-items:center">${icon('calendar', 34)}</div>
      <h3 class="h3" style="margin-top:10px">${ui.schedTab === 'up' ? 'No slots booked' : 'Nothing here yet'}</h3>
      <p class="small" style="margin:6px 0 14px">Tap a pin on the map to see time slots and claim one.</p>
      <button class="btn primary" data-a="go" data-v="map">Find a site</button></div>`}</div>
  </div>`;
};
function claimCard(c, now) {
  const s = site(c.siteId) || { name: 'Removed site' }, st = slotStart(c), d = new Date(st);
  const live = now >= st - 30 * MIN && now <= st + c.mins * MIN;
  const tag = { pending: ['warn', 'Waiting for approval'], approved: ['ok', 'Approved'], completed: ['ok', 'Completed'], declined: ['', 'Declined'], cancelled: ['', 'Cancelled'] }[c.status];
  const canAct = c.status === 'approved' || c.status === 'pending';
  return `<div class="card row" style="align-items:flex-start">
    <div class="datebox"><small>${d.toLocaleDateString('en-US', { month: 'short' })}</small><b>${d.getDate()}</b><small>${d.toLocaleDateString('en-US', { weekday: 'short' })}</small></div>
    <div class="grow">
      <div style="font-weight:800;font-size:16.5px">${esc(s.name)}</div>
      <div class="small" style="margin-top:3px">${fmtT(st)} – ${fmtT(st + c.mins * MIN)} · ${c.peak ? 'Peak' : 'Off-peak'}</div>
      <div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap"><span class="tag ${tag[0]}">${tag[1]}</span>${live && canAct ? '<span class="tag or">Happening now</span>' : ''}</div>
      ${canAct ? `<div class="row" style="margin-top:12px;gap:8px;flex-wrap:wrap">
        <button class="btn primary sm" data-a="checkin" data-id="${c.id}" ${c.status !== 'approved' ? 'disabled' : ''}>${icon('pin', 16)} Check in</button>
        <button class="btn ghost sm" data-a="sel" data-id="${c.siteId}">Site info</button>
        <button class="link" data-a="cancelClaim" data-id="${c.id}" style="margin-left:auto">Cancel</button></div>` : ''}
    </div></div>`;
}

/* ---------- learn ---------- */
const GUIDE = [
  { id: 'materials', t: 'Before you go', s: 'Materials checklist', icon: 'check' },
  { id: 'stand', t: 'Where to stand', s: 'Positioning at your site', icon: 'pin',
    body: ['Follow your supervisor first. If there is no instruction, stand near a major access point or high-traffic corner.', 'Never block the sidewalk, path, curb ramp or bike lane. Sit back from the curb.', 'At intersections, stand where you can see the crosswalk line you are counting.', 'Bikeways: pick a spot with few parallel routes. Residential areas: near parks and schools.'] },
  { id: 'count', t: 'How to count', s: 'Rules for clean data', icon: 'target',
    body: ['Count a person once, when they cross your imaginary line.', 'Pick the direction they are travelling, then tap the tile. Groups: tap once per person.', 'Someone walking a bike counts as a walker. A child in a bike seat is not a separate cyclist.', 'Tap Undo right away if you mis-tap. Rapid double-taps are flagged for review.', 'Helmets and near misses are notes on people you already counted, not extra people.'] },
  { id: 'facilities', t: 'Bike & walk facilities', s: 'Photo-free field guide', icon: 'bike',
    defs: [['Painted bike lane', 'A lane marked with a painted line and bike symbol.'], ['Separated bike lane', 'Bike lane with a curb, posts or parked cars between bikes and traffic.'], ['Shared lane', 'No bike lane; bikes ride with cars. May have "sharrow" arrows.'], ['Shared-use path', 'Off-street path used by both walkers and cyclists.'], ['Sidewalk', 'Raised walkway beside the road for people on foot.'], ['Refuge island', 'Raised island in the middle of a crossing where people can wait.'], ['Flashing beacon', 'Push-button lights that flash to warn drivers at a crosswalk.']] },
  { id: 'levels', t: 'Volunteer levels', s: 'Level 1 and Level 2', icon: 'star' },
  { id: 'safety', t: 'Stay safe', s: 'If something feels wrong', icon: 'shield',
    body: ['Your safety comes before the data. Leave if a site feels unsafe and choose "Unsafe conditions" when ending early.', 'Report blockades, damage, crashes or suspicious behavior with the camera button while counting.', 'Tell your supervisor how long you were on site and anything unusual. They may check in at random.', 'Bring water, sun protection and weather-appropriate clothing.'] },
  { id: 'after', t: 'After your audit', s: 'Review, certify, submit', icon: 'send',
    body: ['Review the one-screen summary and check the counts look right.', 'Certify the data is honest (the honesty and integrity waiver) and tap Submit.', 'No signal? The audit is queued and sends automatically when you are back online.', 'Repeat for each site you were assigned.'] },
];
VIEWS.learn = () => `<div class="screen pad">
  <div class="eyebrow">Field guide</div><h1 class="h1">Learn</h1>
  <p class="lead">Everything from the training and SOP, in your pocket.</p>
  <div class="stack" style="margin-top:18px">
  ${GUIDE.map(g => `<div class="card" style="padding:0">
    <button class="list-item" style="padding:14px 16px" data-a="learn" data-v="${g.id}" aria-expanded="${ui.learn === g.id}">
      <span class="li-ic">${icon(g.icon, 20)}</span><span class="grow"><b style="display:block;font-size:16px">${g.t}</b><span class="small">${g.s}</span></span>
      <span style="transform:rotate(${ui.learn === g.id ? 180 : 0}deg);transition:transform .2s">${icon('chevD', 20)}</span></button>
    ${ui.learn === g.id ? `<div style="padding:0 16px 16px">${guideBody(g)}</div>` : ''}
  </div>`).join('')}
  </div>
  <button class="btn ghost block" style="margin-top:18px" data-a="replay">${icon('play', 18)} Replay orientation & practice</button>
</div>`;
function guideBody(g) {
  if (g.id === 'materials') return materialsList() + '<p class="small" style="margin-top:8px">Your checks are remembered for next time.</p>';
  if (g.id === 'levels') return `<table class="dt"><tr><th></th><th>Level 1</th><th>Level 2</th></tr>
    <tr><td>Qualify</td><td style="text-align:left">In-app orientation</td><td style="text-align:left">Level 2 training</td></tr>
    <tr><td>Collect</td><td style="text-align:left">Core set-up + counts</td><td style="text-align:left">+ road details, cyclist log</td></tr>
    <tr><td>Sites</td><td style="text-align:left">Level 1 sites</td><td style="text-align:left">All sites</td></tr></table>`;
  if (g.defs) return g.defs.map(([k, v]) => `<div class="kv" style="display:block"><b style="display:block;text-align:left">${k}</b><span class="small">${v}</span></div>`).join('');
  return `<ul style="margin:0;padding-left:20px;line-height:1.5;font-size:15px">${g.body.map(b => `<li style="margin-bottom:6px">${b}</li>`).join('')}</ul>`;
}
const materialsList = () => MATERIALS.map((m, i) => `<div class="check ${state.materials[i] ? 'on' : ''}" data-a="mat" data-i="${i}" role="checkbox" aria-checked="${!!state.materials[i]}" tabindex="0"><span class="bx">${icon('check', 16)}</span>${esc(m)}</div>`).join('');

/* ---------- you / profile ---------- */
const earned = () => BADGES.filter(b => state.audits.length >= b.n);
VIEWS.you = () => {
  const u = state.user, au = state.audits, e = earned();
  const title = e.length ? e[e.length - 1].name : 'New volunteer';
  const streets = new Set(au.map(a => a.siteId)).size;
  return `<div class="screen">
  <div class="ph">
    <div class="row between"><div class="brand" style="color:#fff"><span class="lg">${icon('leaf', 18)}</span><span><small style="display:block;font-weight:600;font-size:12px;color:var(--dark-ink-2)">Volunteering for</small>Ecology Action</span></div>
      <button class="iconbtn flat" style="color:#fff" data-a="settings" aria-label="Settings">${icon('gear')}</button></div>
    <div class="row" style="margin-top:18px;gap:16px"><div class="avatar">${esc(initials(u.name))}</div>
      <div><div style="font-size:22px;font-weight:800">${esc(u.name)}</div><div style="color:var(--dark-ink-2);font-size:14.5px;margin-top:3px">${title} · Level ${u.level} auditor${u.role === 'supervisor' ? ' · Supervisor' : ''}</div></div></div>
    <div class="pstats"><div><b class="num">${au.length}</b><small>Audits</small></div><div><b class="num">${streets}</b><small>Sites</small></div><div><b class="num" style="color:var(--accent)">${e.length}</b><small>Badges</small></div></div>
  </div>
  <div class="tabs">${[['progress', 'Progress'], ['audits', 'Audits'], ['stats', 'Stats']].map(([k, l]) => `<button class="${ui.youTab === k ? 'on' : ''}" data-a="youTab" data-v="${k}">${l}</button>`).join('')}</div>
  <div class="pad">${{ progress: youProgress, audits: youAudits, stats: youStats }[ui.youTab]()}</div>
  </div>`;
};
function youProgress() {
  const n = state.audits.length, e = earned(), next = BADGES.find(b => b.n > n);
  const week = state.audits.filter(a => a.submittedAt > Date.now() - 7 * 864e5).length;
  return `<div class="row between"><h2 class="h2">Badges</h2><span class="small">${e.length} of ${BADGES.length} earned</span></div>
  <div class="badges">${BADGES.map(b => `<div class="badge ${n >= b.n ? 'on' : ''}"><div class="b">${icon(b.icon, 26)}</div><b>${b.name}</b><small>${b.n} audit${b.n > 1 ? 's' : ''}</small></div>`).join('')}</div>
  <div class="card" style="background:var(--bg)">
    ${next ? `<div class="row between"><b>Next badge: ${next.name}</b><b style="color:var(--accent)">${next.n - n} to go</b></div>
    <div class="pbar"><i style="width:${n / next.n * 100}%"></i></div><div class="small">${n} of ${next.n} audits</div>` : '<b>Every badge earned. Neighborhood Hero!</b>'}
    <div class="divider"></div>
    <div class="row between"><b>Weekly goal · ${Math.min(week, 3)} of 3</b><div class="goal">${[0, 1, 2].map(i => `<i class="${i < week ? 'on' : ''}"></i>`).join('')}</div></div>
  </div>
  ${lvl() < 2 ? `<div class="card" style="margin-top:14px;background:var(--dark);color:#fff;border:0">
    <div class="eyebrow">Level up</div><h3 class="h2" style="margin-top:6px;color:#fff">Become a Level 2 auditor</h3>
    <p style="color:var(--dark-ink-2);font-size:14.5px;margin:6px 0 14px;line-height:1.4">Unlock every site, road-detail questions and the cyclist log after Level 2 training.</p>
    <button class="btn primary" data-a="upgrade">Enter training code</button></div>` : ''}`;
}
function auditListItem(a) {
  const s = site(a.siteId);
  return `<button class="list-item" data-a="go" data-v="audit-${a.id}"><span class="li-ic">${icon('target', 20)}</span>
    <span class="grow"><b style="display:block">${esc(s?.name || a.siteName)}</b><span class="small">${fmtDay(ymd(new Date(a.startedAt)))} · ${peopleTotal(a)} people · ${Math.round(elapsed(a) / MIN)} min</span></span>
    ${a.flags?.length ? `<span class="tag warn">${a.flags.length} flag${a.flags.length > 1 ? 's' : ''}</span>` : ''}<span class="tag ${a.status === 'queued' ? 'warn' : 'ok'}">${a.status === 'queued' ? 'Queued' : 'Sent'}</span></button>`;
}
function youAudits() {
  if (!state.audits.length) return `<div style="text-align:center;padding:30px 10px"><h3 class="h3">No audits yet</h3><p class="small" style="margin:6px 0 14px">Your submitted audits appear here.</p><button class="btn primary" data-a="go" data-v="map">Find a site</button></div>`;
  return `<div class="row between" style="margin-bottom:4px"><h2 class="h2">Your audits</h2></div>
  <div style="margin-bottom:8px">${copyButtons(state.audits)}</div>
  ${state.audits.map(auditListItem).join('')}`;
}
function youStats() {
  const tot = Object.fromEntries(MODES.map(m => [m.id, 0])); let ms = 0;
  state.audits.forEach(a => { const c = countsFor(a); MODES.forEach(m => tot[m.id] += c[m.id]); ms += elapsed(a); });
  const people = PEOPLE_MODES.reduce((s, k) => s + tot[k], 0), max = Math.max(1, ...PEOPLE_MODES.map(k => tot[k]));
  return `<div class="mini-stats" style="margin-top:0">${miniStat('People counted', people, Math.max(people, 1))}${miniStat('Hours on site', (ms / 36e5).toFixed(1), Math.max(ms / 36e5, 1))}${miniStat('Near misses', tot.near, Math.max(tot.near, 1))}</div>
  <h3 class="h3" style="margin:6px 0 6px">People by mode</h3>
  ${PEOPLE_MODES.map(k => { const m = MODES.find(x => x.id === k); return `<div class="hbar"><span>${m.label}</span><span class="t"><i style="width:${tot[k] / max * 100}%"></i></span><b>${tot[k]}</b></div>`; }).join('')}
  <div class="hbar"><span>Helmets worn</span><span class="t"><i style="width:${tot.bike ? Math.min(100, tot.helmet / tot.bike * 100) : 0}%"></i></span><b>${tot.helmet}</b></div>
  <p class="small" style="margin-top:12px">${tot.bike ? `${Math.round(tot.helmet / tot.bike * 100)}% of cyclists you counted wore helmets.` : 'Count some cyclists to see helmet rates.'}</p>`;
}

/* ---------- audit detail (volunteer or supervisor) ---------- */
VIEWS.audit = id => {
  const a = state.audits.find(x => x.id === id);
  if (!a) return `<div class="screen pad"><p>Audit not found.</p></div>`;
  const s = site(a.siteId);
  return `<div class="screen">
    <div class="pad" style="padding-bottom:0"><button class="link" data-a="back">${icon('chevL', 18)}</button></div>
    <div class="pad" style="padding-top:4px">
      <div class="eyebrow">Audit · ${mdy(a.startedAt)}</div><h1 class="h1">${esc(s?.name || a.siteName)}</h1>
      <p class="small" style="margin-top:6px">${hm24(a.startedAt)}–${hm24(a.endedAt)} · ${esc(a.volunteer.name)} (${esc(a.volunteer.code)}, Level ${a.volunteer.level}) · <span class="tag ${a.status === 'queued' ? 'warn' : 'ok'}">${a.status === 'queued' ? 'Queued' : 'Sent'}</span></p>
      ${summaryBlock(a)}
      <div class="card" style="margin-top:14px"><h3 class="h3" style="margin-bottom:4px">Site set-up</h3>
        <div class="kv"><span class="muted">Check-in</span><b>${esc(checkinText(a))}</b></div>
        ${questionsFor(a).filter(q => q.type !== 'photo').map(q => `<div class="kv"><span class="muted">${q.field}</span><b>${esc(answerText(q, a.answers[q.id]))}</b></div>`).join('')}</div>
      ${a.answers.photo ? `<img src="${a.answers.photo}" alt="Site photo" style="width:100%;border-radius:16px;margin-top:14px">` : ''}
      ${a.cyclists.length ? `<div class="card" style="margin-top:14px"><h3 class="h3">Cyclist log (${a.cyclists.length})</h3>
        <table class="dt" style="margin-top:6px"><tr><th>Time</th><th>Dir</th><th>Age</th><th>Gender</th><th>Helmet</th><th>W/ traffic</th></tr>
        ${a.cyclists.map(c => `<tr><td>${hm24(c.t)}</td><td>${DIR_LABELS[c.d][0]}</td><td>${c.age || '—'}</td><td>${c.gender || '—'}</td><td>${c.helmet || '—'}</td><td>${c.traffic || '—'}</td></tr>`).join('')}</table></div>` : ''}
      ${a.reports.length ? `<div class="card" style="margin-top:14px"><h3 class="h3">Reports (${a.reports.length})</h3>${a.reports.map(r => `<div class="kv" style="display:block"><b style="display:block;text-align:left">${esc(r.type)} · ${hm24(r.t)}</b>${r.note ? `<span class="small">${esc(r.note)}</span>` : ''}${r.photo ? `<img src="${r.photo}" alt="Report photo" style="width:100%;border-radius:12px;margin-top:8px">` : ''}</div>`).join('')}</div>` : ''}
      <div style="margin-top:14px">${flagList(a.flags || [])}</div>
      <div style="margin-top:16px">${copyButtons([a], a.id)}</div>
    </div></div>`;
};
function summaryBlock(a) {
  const dirs = dirsOf(a), per = dirs.map(d => countsFor(a, d)), all = countsFor(a), b = buckets(a), mx = Math.max(1, ...b.map(bucketPeople));
  return `<div class="card" style="margin-top:14px">
    <table class="dt"><tr><th>Counts</th>${dirs.map(d => `<th>${DIR_LABELS[d][2]} ${DIR_LABELS[d][0]}</th>`).join('')}<th>Total</th></tr>
    ${MODES.map((m, i) => `<tr ${i === 5 ? 'style="border-top:2px solid var(--line)"' : ''}><td>${m.label}</td>${per.map(c => `<td>${c[m.id]}</td>`).join('')}<td><b>${all[m.id]}</b></td></tr>`).join('')}
    <tr class="tot"><td>Total people</td>${dirs.map(d => `<td>${peopleTotal(a, d)}</td>`).join('')}<td>${peopleTotal(a)}</td></tr></table>
  </div>
  <div class="card" style="margin-top:14px"><div class="row between"><h3 class="h3">People per interval</h3><span class="small">${a.answers.interval || 15}-min</span></div>
    <div class="bars">${b.map(x => `<div class="b ${bucketPeople(x) ? '' : 'lo'}" style="height:${bucketPeople(x) / mx * 100}%" title="${bucketPeople(x)} people"></div>`).join('')}</div>
    <div class="bar-labels">${b.map((x, i) => `<span>${b.length <= 10 || i % 2 === 0 ? hm24(a.startedAt + i * ivlMs(a)) : ''}</span>`).join('')}</div></div>`;
}
const flagList = f => f.length ? `<h3 class="h3" style="margin-bottom:8px">Quality flags</h3>${f.map(x => `<div class="flag">${icon('alert', 18)}<span>${esc(x)}</span></div>`).join('')}`
  : `<div class="flag okf">${icon('check', 18)}<span>No quality flags</span></div>`;

/* ---------- onboarding ---------- */
const HERO = `<div class="hero-map"><svg viewBox="0 0 360 190" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <g stroke="#3A3A42" stroke-width="9"><path d="M0 50h360M0 130h360M60 0v190M180 0v190M300 0v190"/></g>
  <path d="M50 30v90" stroke="#fff" stroke-width="3" stroke-dasharray="6 6"/>
  <path d="M60 50h120v80h110" fill="none" stroke="#FC5200" stroke-width="7" stroke-linejoin="round"/>
  <circle cx="60" cy="50" r="7" fill="#fff"/><circle cx="290" cy="130" r="7" fill="#fff"/>
  <circle cx="180" cy="130" r="20" fill="#FC5200" opacity=".25"/><circle cx="180" cy="130" r="10" fill="#FC5200" stroke="#fff" stroke-width="3"/></svg></div>`;
VIEWS.welcome = () => `<div class="screen pad">
  <div class="row between"><div class="brand"><span class="lg">${icon('leaf', 18)}</span>Ecology Action</div>${state.onboarded ? '<button class="link" data-a="go" data-v="map">Close</button>' : '<button class="link" style="color:var(--ink-2)" data-a="go" data-v="signin">Skip</button>'}</div>
  <div style="margin-top:16px">${HERO}</div>
  <div class="eyebrow" style="margin-top:22px">Volunteer orientation</div>
  <h1 class="h1" style="font-size:34px">Welcome, volunteer</h1>
  <p class="lead">Help measure how safe streets feel to walk and bike. This short orientation shows you how it works.</p>
  <div class="steps" style="margin-top:14px">
    ${[['Find and claim a site', 'Tap a pin to see the time, length and level, then claim a slot.'], ['Check in and set up', 'Confirm you are on site, then answer one question per screen.'], ['Count by tapping tiles', 'Tap once each time someone walks, bikes or rolls past.'], ['Confirm and submit', 'Review, certify and send. No signal? It sends later.']]
    .map(([b, s], i) => `<div class="st"><span class="n">${i + 1}</span><div><b>${b}</b><small>${s}</small></div></div>`).join('')}
  </div>
  <button class="btn primary block" style="margin-top:18px" data-a="startPractice">Start orientation ${icon('chevR', 20)}</button>
  <p class="small" style="text-align:center;margin-top:10px">Level 1 volunteers finish orientation before claiming sites</p>
  <p class="small" style="text-align:center;margin-top:14px;padding-top:12px;border-top:1px solid var(--line)">Concept prototype by PBL EcoAction Consulting for Ecology Action. Not an official Ecology Action app.</p>
</div>`;

const PRACTICE = [
  { m: 'walk', d: 0, n: 1, text: 'Someone walks north past you.' },
  { m: 'bike', d: 1, n: 1, text: 'A cyclist rides south in the bike lane.' },
  { m: 'scoot', d: 0, n: 1, text: 'A kid on a kick scooter heads north.' },
  { m: 'walk', d: 1, n: 2, text: 'Two friends walk south together. Tap once for each person.' },
  { m: 'run', d: 0, n: 1, text: 'A jogger runs north.' },
];
VIEWS.practice = () => {
  const p = ui.pr || (ui.pr = { i: 0, got: 0, dir: 0, c: {}, msg: '' });
  if (p.i >= PRACTICE.length) return `<div class="screen pad" style="text-align:center">
    <div class="done-hero" style="border-radius:24px;margin-top:10px"><div class="ring">${icon('check', 40)}</div><h1 class="h1" style="color:#fff">You're ready to count</h1>
    <p style="color:var(--dark-ink-2);margin-top:8px">Orientation complete. Level 1 sites are unlocked.</p></div>
    <div class="card" style="margin-top:16px;text-align:left"><b>Remember</b><ul style="margin:8px 0 0;padding-left:20px;line-height:1.5;font-size:15px"><li>Count each person once, as they cross your line.</li><li>Check the direction before you tap.</li><li>Undo right away if you mis-tap.</li></ul></div>
    <button class="btn primary block" style="margin-top:18px" data-a="practiceDone">${state.onboarded ? 'Back to the map' : 'Continue to sign in'} ${icon('chevR', 20)}</button></div>`;
  const step = PRACTICE[p.i], tilesP = ['walk', 'run', 'bike', 'scoot'].map(id => MODES.find(m => m.id === id));
  return `<div class="count">
    <div class="count-top">
      <div class="qmeta"><span>Practice ${p.i + 1} of ${PRACTICE.length}</span><span>Orientation</span></div>
      <div class="prog"><i style="width:${p.i / PRACTICE.length * 100}%"></i></div>
      <div class="card" style="margin-top:16px;background:var(--dark);color:#fff;border:0">
        <div class="eyebrow">What you see</div><div style="font-size:20px;font-weight:800;margin-top:6px;line-height:1.25">${step.text}</div>
        ${step.n > 1 ? `<div class="small" style="color:var(--dark-ink-2);margin-top:6px">${p.got} of ${step.n} tapped</div>` : ''}
      </div>
      <div class="seg" style="margin-top:14px">${['N', 'S'].map((d, i) => `<button class="${p.dir === i ? 'on' : ''}" data-a="prDir" data-i="${i}">${DIR_LABELS[d][2]} ${DIR_LABELS[d][1]}</button>`).join('')}</div>
      <p class="small" style="margin-top:10px;min-height:20px;font-weight:700;color:${p.msg.startsWith('✓') ? 'var(--ok)' : 'var(--bad)'}">${esc(p.msg)}</p>
    </div>
    <div class="tiles">${tilesP.map(m => `<button class="tile" data-a="prTap" data-m="${m.id}"><span>${icon(m.icon, 26)}</span><span class="plus">+1</span><span class="lbl">${m.label}</span><span class="n">${p.c[m.id] || 0}</span></button>`).join('')}</div>
    <div class="count-bottom"><button class="btn ghost grow" data-a="go" data-v="${state.onboarded ? 'map' : 'signin'}">Skip practice</button></div>
  </div>`;
};
VIEWS.signin = () => `<div class="screen pad">
  <div class="brand"><span class="lg">${icon('leaf', 18)}</span>Ecology Action</div>
  <div class="eyebrow" style="margin-top:28px">Sign in</div>
  <h1 class="h1">Enter your volunteer code</h1>
  <p class="lead">Ecology Action emails each volunteer a personal code after sign-up.</p>
  <label class="fl" for="si-name">Your name</label><input class="input" id="si-name" autocomplete="name" placeholder="First and last name">
  <label class="fl" for="si-code">Volunteer code</label><input class="input" id="si-code" autocapitalize="characters" placeholder="EA-1001" style="text-transform:uppercase;letter-spacing:.06em;font-weight:700">
  <p id="si-err" class="small" style="color:var(--bad);min-height:20px;margin-top:6px"></p>
  <button class="btn primary block" data-a="signin">Sign in ${icon('chevR', 20)}</button>
  <div class="card" style="margin-top:20px;background:var(--bg)"><div class="eyebrow" style="color:var(--ink-2)">Prototype demo codes</div>
    <div class="kv"><span>Level 1 volunteer</span><b>EA-1001</b></div><div class="kv"><span>Level 2 volunteer</span><b>EA-2001</b></div><div class="kv"><span>Supervisor</span><b>SUP-0001</b></div>
    <p class="small" style="margin-top:8px">Data in this prototype is saved on this device only.</p></div>
</div>`;

/* ---------- audit flow: set-up questions ---------- */
VIEWS.setup = () => {
  const a = state.active, s = site(a.siteId), qs = questionsFor(a), q = qs[a.q];
  if (q.type === 'number' && a.answers[q.id] === undefined) { a.answers[q.id] = q.def; save(); }
  const ok = q.optional || isAnswered(q, a.answers[q.id]);
  return `<div class="qtop">
    <div class="row between"><button class="iconbtn flat" data-a="exitAudit" aria-label="Leave audit">${icon('x')}</button>
      <span class="small num" style="font-weight:600">${s.lat.toFixed(4)}, ${s.lng.toFixed(4)} · ${mdy(Date.now())}</span><span style="width:44px"></span></div>
    <div class="qmeta"><span>Question ${a.q + 1} of ${qs.length}</span><span>${esc(q.section)}</span></div>
    <div class="prog"><i style="width:${(a.q + 1) / qs.length * 100}%"></i></div>
  </div>
  <div class="screen pad">
    <div class="eyebrow">${esc(q.field)}${q.level === 2 ? ' · Level 2' : ''}${q.optional ? ' · Optional' : ''}</div>
    <h1 class="h1">${esc(q.title)}</h1>
    <p class="small" style="margin:8px 0 16px">${esc(q.help)}</p>
    ${qBody(q, a, s)}
  </div>
  <div class="footer-bar"><button class="btn ghost" data-a="qBack">${icon('chevL', 20)} Back</button>
    <button class="btn primary" data-a="qNext" ${ok ? '' : 'disabled'}>${a.q === qs.length - 1 ? 'Start counting' : (q.optional && !isAnswered(q, a.answers[q.id]) ? 'Skip' : 'Next')} ${icon('chevR', 20)}</button></div>`;
};
function bgHint(q, s) {
  const v = { setting: s.setting, ped: s.ped, bike: s.bike, land: (s.land || []).join(', '), dirs: { NS: 'North & south', EW: 'East & west', NSEW: 'All four' }[s.dirs] }[q.id];
  return v ? `<div class="hint-box" style="margin-bottom:14px">${icon('info', 18)}<div>Background sheet says <b>${esc(v)}</b>. Confirm what you see today.</div></div>` : '';
}
function qBody(q, a, s) {
  const v = a.answers[q.id];
  if (q.type === 'single' || q.type === 'multi' || q.type === 'dirs') {
    const multi = q.type === 'multi';
    const on = o => multi ? (v || []).includes(o.v) : v === o.v;
    const diagram = q.type === 'dirs' ? dirDiagram(v) : '';
    return bgHint(q, s) + diagram + `<div class="stack" role="${multi ? 'group' : 'radiogroup'}">${q.options.map(o => `
      <button class="opt ${multi ? 'multi' : ''} ${on(o) ? 'on' : ''}" data-a="opt" data-v="${esc(o.v)}" role="${multi ? 'checkbox' : 'radio'}" aria-checked="${on(o)}">
        ${o.icon ? `<span class="oi">${icon(o.icon, 22)}</span>` : ''}
        <span><b>${esc(o.label || o.v)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span>
        <span class="tick">${icon('check', 16)}</span></button>`).join('')}</div>`;
  }
  if (q.type === 'number') {
    const none = v === 'none';
    return `<div class="stepper"><button data-a="num" data-v="-1" aria-label="Decrease" ${none ? 'disabled' : ''}>${icon('minus', 26)}</button>
      <div class="val"><b class="num">${none ? '—' : v}</b><small>${q.unit}</small></div>
      <button data-a="num" data-v="1" aria-label="Increase" ${none ? 'disabled' : ''}>${icon('plus', 26)}</button></div>
      ${q.none ? `<button class="opt ${none ? 'on' : ''}" data-a="numNone" role="checkbox" aria-checked="${none}"><span class="oi">${icon('ban', 22)}</span><span><b>${q.none}</b></span><span class="tick">${icon('check', 16)}</span></button>` : ''}`;
  }
  if (q.type === 'text') return `<textarea class="input" rows="6" data-in="ans" data-id="${q.id}" placeholder="e.g. Add a crosswalk on the east leg; trim hedge blocking sight lines">${esc(v || '')}</textarea>`;
  if (q.type === 'photo') return `<label class="photo-drop">${v ? `<img src="${v}" alt="Site photo">` : `${icon('camera', 34)}<span>Tap to take or choose a photo</span>`}
    <input type="file" accept="image/*" capture="environment" data-change="photo" hidden></label>
    ${v ? '<button class="link" data-a="clearPhoto" style="margin-top:8px">Remove photo</button>' : ''}`;
  return '';
}
function dirDiagram(v) {
  const has = d => (v || '').includes(d);
  const arr = (d, x1, y1, x2, y2, lx, ly) => `<g opacity="${has(d) ? 1 : .25}"><path d="M${x1} ${y1}L${x2} ${y2}" stroke="var(--accent)" stroke-width="5" stroke-linecap="round" marker-end="url(#ah)"/><text x="${lx}" y="${ly}" font-size="14" font-weight="800" fill="var(--ink)" text-anchor="middle">${DIR_LABELS[d][0]}</text></g>`;
  return `<svg viewBox="0 0 200 200" width="190" height="190" style="display:block;margin:0 auto 14px" aria-hidden="true">
    <defs><marker id="ah" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--accent)"/></marker></defs>
    <rect x="80" y="0" width="40" height="200" fill="var(--line)"/><rect x="0" y="80" width="200" height="40" fill="var(--line)"/>
    ${arr('N', 92, 70, 92, 20, 70, 40)}${arr('S', 108, 130, 108, 180, 130, 165)}${arr('E', 130, 92, 180, 92, 165, 75)}${arr('W', 70, 108, 20, 108, 38, 135)}
    <circle cx="100" cy="100" r="7" fill="var(--ink)"/></svg>`;
}

/* ---------- audit flow: live counting ---------- */
const timerText = a => `${fmtClock(Date.now() - a.startedAt)} of ${fmtClock(a.plannedMins * MIN)}`;
const ivlText = a => { const n = Math.ceil(a.plannedMins * MIN / ivlMs(a)); const k = Math.floor((Date.now() - a.startedAt) / ivlMs(a)) + 1; return `Interval ${Math.min(k, n)}${k > n ? '+' : ''} of ${n} · ${a.answers.interval || 15} min`; };
VIEWS.count = () => {
  const a = state.active, s = site(a.siteId), dirs = dirsOf(a), d = dirs[a.dir] || dirs[0], c = countsFor(a, d);
  return `<div class="count">
    <div class="count-top">
      <div class="row between"><button class="iconbtn flat" data-a="exitAudit" aria-label="Leave audit">${icon('x')}</button>
        <div class="timer num ${Date.now() - a.startedAt >= a.plannedMins * MIN ? 'done' : ''}" id="timer"><i></i><span id="timerTxt">${timerText(a)}</span></div>
        <button class="iconbtn flat" data-a="report" aria-label="Report a hazard or incident">${icon('camera')}</button></div>
      <div class="eyebrow" style="margin-top:10px">${esc(s.name)}</div>
      <h1 class="h1" style="font-size:26px;margin-top:4px">Count everyone who passes</h1>
      <p class="small" style="margin:4px 0 12px">Tap a tile each time someone goes by.</p>
      <div class="seg" role="tablist">${dirs.map((x, i) => `<button role="tab" aria-selected="${i === a.dir}" class="${i === a.dir ? 'on' : ''}" data-a="dir" data-i="${i}">${DIR_LABELS[x][2]} ${dirs.length > 2 ? DIR_LABELS[x][0] : DIR_LABELS[x][1]}</button>`).join('')}</div>
    </div>
    <div class="ivl" style="margin-top:10px"><span id="ivlTxt">${ivlText(a)}</span>
      ${a.volunteer.level >= 2 ? `<button class="tag ${a.cycLog ? 'or' : ''}" style="border:0" data-a="toggleLog">Cyclist log: ${a.cycLog ? 'on' : 'off'}</button>` : ''}</div>
    <div class="tiles">${MODES.map(m => `<button class="tile ${m.dark ? 'dark' : ''} ${m.note ? 'note' : ''}" data-a="tap" data-m="${m.id}">
      <span>${icon(m.icon, 26)}</span><span class="plus">+1</span><span class="lbl">${m.label}${m.sub ? `<small>${m.sub}</small>` : ''}</span>
      <span class="n ${m.note ? 'sm' : ''}" id="n-${m.id}">${c[m.id]}</span></button>`).join('')}</div>
    <div class="count-bottom"><button class="btn ghost" data-a="undo">${icon('undo', 20)} Undo</button>
      <button class="btn primary" data-a="finish">Finish · <span id="totalTxt" class="num">${peopleTotal(a)}</span> counted</button></div>
  </div>`;
};

/* ---------- audit flow: review & submit ---------- */
VIEWS.review = () => {
  const a = state.active, s = site(a.siteId), qs = questionsFor(a), flags = computeFlags(a);
  const answered = qs.filter(q => isAnswered(q, a.answers[q.id])).length;
  return `<div class="screen pad">
    <div style="text-align:center;margin-top:6px"><div class="ring" style="width:72px;height:72px;border-radius:50%;background:var(--accent);color:#fff;display:grid;place-items:center;margin:0 auto">${icon('check', 36)}</div>
      <h1 class="h1" style="margin-top:14px">Collection complete</h1>
      <p class="small" style="margin-top:6px">${esc(s.name)}<br>${fmtDay(ymd(new Date(a.startedAt)))} · ${fmtT(a.startedAt)} – ${fmtT(a.endedAt)} · ${dirsOf(a).length === 4 ? 'all directions' : dirsOf(a).map(d => DIR_LABELS[d][1]).join(' & ')}</p></div>
    ${summaryBlock(a)}
    <div class="card" style="margin-top:14px">
      <div class="kv"><span class="muted">Site set-up</span><b>${answered} of ${qs.length} answered</b></div>
      <div class="kv"><span class="muted">Site photo</span><b>${a.answers.photo ? 'Added' : 'None'}</b></div>
      <div class="kv"><span class="muted">Reports</span><b>${a.reports.length}</b></div>
      ${a.volunteer.level >= 2 ? `<div class="kv"><span class="muted">Cyclist log entries</span><b>${a.cyclists.length}</b></div>` : ''}
      <div class="kv"><span class="muted">Check-in</span><b>${esc(checkinText(a))}</b></div>
    </div>
    <div style="margin-top:14px">${flagList(flags)}</div>
    <div class="check ${ui.certified ? 'on' : ''}" data-a="certify" role="checkbox" aria-checked="${ui.certified}" tabindex="0" style="margin-top:14px"><span class="bx">${icon('check', 16)}</span>
      <span>I certify this data is honest and was collected following the Ecology Action procedure.</span></div>
    <button class="btn primary block" style="margin-top:12px" data-a="submit" ${ui.certified ? '' : 'disabled'}>${icon('send', 20)} Submit to Ecology Action</button>
    <p class="small" style="text-align:center;margin-top:8px">${navigator.onLine ? 'No signal? It saves and sends later.' : 'You are offline. It will be queued and sent later.'}</p>
    <button class="link" style="display:block;margin:10px auto 0" data-a="resume">Keep counting instead</button>
  </div>`;
};

/* ---------- done ---------- */
VIEWS.done = id => {
  const a = state.audits.find(x => x.id === id); if (!a) return VIEWS.map();
  const b = ui.newBadge;
  return `<div class="screen">
    <div class="done-hero"><div class="ring">${icon(a.status === 'queued' ? 'wifiOff' : 'check', 40)}</div>
      <div class="eyebrow">${a.status === 'queued' ? 'Saved offline' : 'Audit sent'}</div>
      <h1 class="h1" style="color:#fff">${a.status === 'queued' ? 'Queued to send' : 'Thanks for counting!'}</h1>
      <p style="color:var(--dark-ink-2);margin-top:6px">${esc(site(a.siteId)?.name || '')}</p>
      <div class="big-stats"><div><b class="num">${peopleTotal(a)}</b><small>People</small></div><div><b class="num">${Math.round(elapsed(a) / MIN)}</b><small>Minutes</small></div><div><b class="num">${state.audits.length}</b><small>Total audits</small></div></div></div>
    <div class="pad">
      ${b ? `<div class="card row" style="border-color:var(--accent);background:var(--accent-soft)"><div class="badge on"><div class="b" style="margin:0">${icon(b.icon, 26)}</div></div><div><div class="eyebrow">Badge unlocked</div><b style="font-size:18px">${b.name}</b></div></div>` : ''}
      <p class="small" style="margin:14px 0">Tell your supervisor you're done: time on site, how much you filled in, and anything unsafe you saw.</p>
      <div class="stack"><button class="btn primary block" data-a="go" data-v="audit-${a.id}">View summary</button><button class="btn ghost block" data-a="go" data-v="map">Back to map</button></div>
    </div></div>`;
};

/* ---------- supervisor console ---------- */
VIEWS.super = () => {
  const au = state.audits, flagged = au.filter(a => a.flags?.length).length, people = au.reduce((s, a) => s + peopleTotal(a), 0);
  return `<div class="screen">
    <div class="ph"><div class="row between"><div><div class="eyebrow">Ecology Action</div><div style="font-size:24px;font-weight:800;margin-top:4px">Supervisor console</div></div>
      <button class="iconbtn flat" style="color:#fff" data-a="go" data-v="you" aria-label="Close console">${icon('x')}</button></div>
      <div class="pstats"><div><b class="num">${au.length}</b><small>Audits in</small></div><div><b class="num">${people}</b><small>People counted</small></div><div><b class="num" style="color:var(--accent)">${flagged}</b><small>Flagged</small></div></div></div>
    <div class="tabs">${[['requests', 'Requests'], ['results', 'Results'], ['post', 'Post a site']].map(([k, l]) => `<button class="${ui.superTab === k ? 'on' : ''}" data-a="superTab" data-v="${k}">${l}</button>`).join('')}</div>
    <div class="pad">${{ requests: superRequests, results: superResults, post: superPost }[ui.superTab]()}
      <p class="small" style="margin-top:18px">Prototype: this console reads data saved on this device. A real rollout needs a shared database so supervisors see every volunteer's audits.</p></div>
  </div>`;
};
function superRequests() {
  const list = state.claims.slice().sort((a, b) => b.at - a.at);
  return `<div class="check ${state.autoApprove ? 'on' : ''}" data-a="autoApprove" role="checkbox" aria-checked="${state.autoApprove}" tabindex="0"><span class="bx">${icon('check', 16)}</span>
    <span>Auto-approve requests from volunteers at the right level<br><span class="small">Turn off to approve each slot by hand.</span></span></div>
  <div class="divider"></div>
  ${list.map(c => { const s = site(c.siteId); return `<div class="list-item" style="align-items:flex-start"><span class="li-ic">${icon('user', 20)}</span>
    <span class="grow"><b style="display:block">${esc(c.who)} · ${esc(s?.name || '')}</b><span class="small">${fmtDay(c.date)} · ${fmtT(slotStart(c))} · ${c.mins / 60} hr</span>
    ${c.status === 'pending' ? `<span class="row" style="gap:8px;margin-top:8px"><button class="btn primary sm" data-a="approve" data-id="${c.id}">Approve</button><button class="btn ghost sm" data-a="decline" data-id="${c.id}">Decline</button></span>` : ''}</span>
    <span class="tag ${c.status === 'pending' ? 'warn' : c.status === 'declined' || c.status === 'cancelled' ? '' : 'ok'}">${c.status}</span></div>`; }).join('') || '<p class="small">No slot requests yet.</p>'}`;
}
function superResults() {
  return `<div class="row between" style="margin-bottom:6px"><h2 class="h2">Submitted audits</h2></div>
  <div style="margin-bottom:8px">${copyButtons(state.audits)}</div>
  ${state.audits.map(auditListItem).join('') || '<p class="small">No audits submitted yet.</p>'}
  <p class="small" style="margin-top:12px">CSV columns follow the Initiative #1 data dictionary: one row per interval and direction, plus a separate cyclist log.</p>`;
}
function superPost() {
  const c = map ? map.getCenter() : { lat: 36.9705, lng: -122.0265 };
  return `<h2 class="h2">Post a site</h2><p class="small" style="margin-top:4px">Location, time (peak or slow), length and volunteer level needed.</p>
  <label class="fl" for="ps-name">Site name</label><input class="input" id="ps-name" placeholder="e.g. Ocean St & Broadway">
  <div class="row" style="gap:10px"><div class="grow"><label class="fl" for="ps-kind">Type</label><select class="input" id="ps-kind"><option>Intersection</option><option>Corridor</option><option>Path</option><option>Trail</option></select></div>
    <div class="grow"><label class="fl" for="ps-level">Level needed</label><select class="input" id="ps-level"><option value="1">Level 1</option><option value="2">Level 2</option></select></div></div>
  <div class="row" style="gap:10px"><div class="grow"><label class="fl" for="ps-lat">Latitude</label><input class="input num" id="ps-lat" inputmode="decimal" value="${c.lat.toFixed(5)}"></div>
    <div class="grow"><label class="fl" for="ps-lng">Longitude</label><input class="input num" id="ps-lng" inputmode="decimal" value="${c.lng.toFixed(5)}"></div></div>
  <p class="small" style="margin-top:6px">Pre-filled with the map's center. Pan the map first, or type coordinates.</p>
  <div class="row" style="gap:10px"><div class="grow"><label class="fl" for="ps-date">Date</label><input class="input" type="date" id="ps-date" value="${dayOffset(1)}"></div>
    <div class="grow"><label class="fl" for="ps-time">Start</label><input class="input" type="time" id="ps-time" value="16:00"></div></div>
  <div class="row" style="gap:10px"><div class="grow"><label class="fl" for="ps-len">Length</label><select class="input" id="ps-len"><option value="60">1 hour</option><option value="120" selected>2 hours</option><option value="180">3 hours</option></select></div>
    <div class="grow"><label class="fl" for="ps-need">Volunteers</label><input class="input" type="number" id="ps-need" min="1" max="10" value="2"></div></div>
  <div class="row" style="gap:10px"><div class="grow"><label class="fl" for="ps-peak">Traffic time</label><select class="input" id="ps-peak"><option value="1">Peak</option><option value="0">Slow</option></select></div>
    <div class="grow"><label class="fl" for="ps-dirs">Directions</label><select class="input" id="ps-dirs"><option value="NS">North & south</option><option value="EW">East & west</option><option value="NSEW">All four</option></select></div></div>
  <label class="fl" for="ps-stand">Where to stand (background sheet)</label><textarea class="input" id="ps-stand" rows="2" placeholder="e.g. NE corner by the bus stop"></textarea>
  <div class="check" data-a="psPriority" id="ps-pri" role="checkbox" aria-checked="false" tabindex="0" style="margin-top:8px"><span class="bx">${icon('check', 16)}</span><span>Priority site (harder location, extra incentive)</span></div>
  <button class="btn primary block" style="margin-top:12px" data-a="postSite">Publish site</button>`;
}

/* ================= render ================= */
const NAV = [['map', 'Map', 'map'], ['schedule', 'Schedule', 'calendar'], ['mid', 'Audit', 'target'], ['learn', 'Learn', 'book'], ['you', 'You', 'user']];
let lastKey = '';
function render() {
  // Plain #name routes (published pages only carry #name in the URL); "#audit-ID" passes an argument.
  const h = location.hash.replace(/^#\/?/, ''), cut = h.search(/[-/]/);
  let name = cut < 0 ? h : h.slice(0, cut), arg = cut < 0 ? undefined : h.slice(cut + 1);
  if (!name) name = 'map';
  if (!state.onboarded && !['welcome', 'practice', 'signin'].includes(name)) name = 'welcome';
  if (state.onboarded && name === 'signin') name = 'map';
  if (['setup', 'count', 'review'].includes(name) && !state.active) name = 'map';
  if (name === 'super' && state.user?.role !== 'supervisor') name = 'you';
  if (!VIEWS[name]) name = 'map';
  const key = name + '/' + (arg || '') + '/' + (state.active?.q ?? '');
  const keepScroll = key === lastKey ? $('.screen')?.scrollTop : 0; lastKey = key;
  ui.route = name;
  const app = $('#app'); app.classList.toggle('on-map', name === 'map');
  $('#map').style.visibility = name === 'map' ? 'visible' : 'hidden';
  $('#view').innerHTML = VIEWS[name](arg);
  if (keepScroll) { const sc = $('.screen'); if (sc) sc.scrollTop = keepScroll; }
  const nav = $('#nav'), navOn = ['map', 'schedule', 'learn', 'you', 'audit', 'super'].includes(name);
  nav.hidden = !navOn;
  if (navOn) {
    const live = !!state.active;
    nav.innerHTML = NAV.map(([k, l, ic]) => k === 'mid'
      ? `<button class="mid ${live ? 'live' : ''}" data-a="mid" aria-label="${live ? 'Resume audit' : 'Start an audit'}"><span class="bub">${icon(ic, 26)}</span><span>${live ? 'Resume' : l}</span></button>`
      : `<button class="${name === k ? 'on' : ''}" data-a="go" data-v="${k}" ${name === k ? 'aria-current="page"' : ''}>${icon(ic, 24)}<span>${l}</span></button>`).join('');
  }
  if (name === 'map') { initMap(); if (map) { map.invalidateSize(); drawPins(); } }
  wakeLock(name === 'count');
}
function go(path) { if (location.hash === '#' + path) render(); else location.hash = '#' + path; }
window.addEventListener('hashchange', render);

// Save the app for offline use when it is served from a real web host (not a file or a Claude page).
if ('serviceWorker' in navigator && location.protocol === 'https:' && window.top === window && !/(^|\.)claude\.ai$/.test(location.hostname)) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

let lock = null;
async function wakeLock(on) {
  try {
    if (on && !lock && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); }
    else if (!on && lock) { await lock.release(); lock = null; }
  } catch (e) { /* not supported or denied */ }
}

/* ================= actions ================= */
function beginCheckIn(siteId, claim) {
  if (state.active) { toast('Finish or leave your current audit first'); return go(state.active.status === 'setup' ? 'setup' : state.active.status === 'counting' ? 'count' : 'review'); }
  ui.ci = { siteId, claimId: claim?.id || null, mins: claim?.mins || 60, step: 'materials' };
  showModal(checkInModal);
}
function checkInModal() {
  const ci = ui.ci, s = site(ci.siteId);
  if (ci.step === 'materials') return `<div class="eyebrow">Check in · ${esc(s.name)}</div><h2 class="h2" style="margin-top:6px">Got everything?</h2>
    <p class="small" style="margin:6px 0 8px">From the SOP materials list. Coordinate with your supervisor if something is missing.</p>
    ${materialsList()}
    ${!ci.claimId ? `<label class="fl">Session length</label><div class="pick">${[15, 30, 60, 120].map(m => `<button class="${ci.mins === m ? 'on' : ''}" data-a="ciMins" data-v="${m}">${m < 60 ? m + ' min' : m / 60 + ' hr'}</button>`).join('')}</div>` : ''}
    <button class="btn primary block" style="margin-top:16px" data-a="ciNext">Next: confirm location ${icon('chevR', 20)}</button>`;
  // Step 2: the volunteer confirms they are at the site, or names a nearby landmark a supervisor can check.
  return `<div class="eyebrow">Check in · Confirm location</div><h2 class="h2" style="margin-top:6px">Are you at ${esc(s.name)}?</h2>
    <div class="card" style="margin-top:12px;background:var(--bg);border:0"><div class="eyebrow" style="color:var(--ink-2)">Where to stand</div><p style="margin-top:6px;font-size:15px;line-height:1.4">${esc(s.stand)}</p></div>
    <button class="btn primary block" style="margin-top:14px" data-a="ciHere">${icon('check', 20)} I'm at the site</button>
    <div class="row" style="margin:16px 0 4px;gap:10px;color:var(--ink-3);font-size:13px;font-weight:700"><span class="grow" style="height:1px;background:var(--line)"></span>OR<span class="grow" style="height:1px;background:var(--line)"></span></div>
    <label class="fl" for="ci-landmark">Describe a nearby landmark</label>
    <input class="input" id="ci-landmark" maxlength="140" autocomplete="off" placeholder="e.g. Bus shelter on the NE corner" value="${esc(ci.landmark || '')}">
    <p id="ci-err" class="small" style="color:var(--bad);min-height:18px;margin-top:6px"></p>
    <button class="btn ghost block" data-a="ciLandmark">${icon('pin', 20)} Check in with landmark</button>
    <p class="small" style="margin-top:10px">Supervisors use this to confirm where the count happened.</p>`;
}
function startAudit() {
  const { siteId, claimId, mins, checkin } = ui.ci, c = claimId && state.claims.find(x => x.id === claimId), now = Date.now();
  let outside = false;
  if (c) { const st = slotStart(c); outside = now < st - 30 * MIN || now > st + c.mins * MIN; }
  const u = state.user;
  state.active = {
    id: uid('A'), siteId, siteName: site(siteId).name, claimId: c ? c.id : null, scheduled: !!c, outsideWindow: outside,
    volunteer: { name: u.name, code: u.code, level: u.level }, checkin, createdAt: now,
    plannedMins: c ? c.mins : mins, answers: {}, q: 0, status: 'setup', dir: 0, taps: [], cyclists: [], reports: [], cycLog: u.level >= 2, startedAt: null,
  };
  save(); closeModal(); go('setup');
}
function resumeActive() { const a = state.active; go(a.status === 'setup' ? 'setup' : a.status === 'counting' ? 'count' : 'review'); }
function cycModal() {
  const e = ui.cyc, n = state.active.cyclists.length + 1;
  const pick = (f, opts) => `<div class="pick ${opts.length === 2 ? 'two' : ''}">${opts.map(([v, l]) => `<button class="${e[f] === v ? 'on' : ''}" data-a="cycPick" data-f="${f}" data-v="${v}">${v}<small style="display:block;font-size:11px;font-weight:600;opacity:.75">${l}</small></button>`).join('')}</div>`;
  return `<div class="row between"><div><div class="eyebrow">Cyclist log · Level 2</div><h2 class="h2" style="margin-top:4px">Cyclist #${n}</h2></div><button class="link" data-a="cycSkip">Skip</button></div>
    <label class="fl">Approx. age</label>${pick('age', [['C', 'Child'], ['T', 'Teen'], ['YA', 'Young adult'], ['A', 'Adult']])}
    <label class="fl">Gender</label>${pick('gender', [['M', 'Male'], ['F', 'Female']])}
    <label class="fl">Helmet</label>${pick('helmet', [['Y', 'Yes'], ['N', 'No']])}
    <label class="fl">Riding with traffic</label>${pick('traffic', [['Y', 'Yes'], ['N', 'No']])}
    <button class="btn primary block" style="margin-top:16px" data-a="cycSave">Save</button>`;
}
function saveCyc() {
  const a = state.active, e = ui.cyc; if (!a || !e) return;
  a.cyclists.push({ t: e.t, d: e.d, age: e.age, gender: e.gender, helmet: e.helmet, traffic: e.traffic });
  if (e.helmet === 'Y') a.taps.push({ t: Date.now(), m: 'helmet', d: e.d, auto: true });
  ui.cyc = null; save(); closeModal(); render();
}
function reportModal() {
  const r = ui.rep;
  return `<div class="eyebrow">Report</div><h2 class="h2" style="margin-top:4px">What did you see?</h2>
    <div class="stack" style="margin-top:12px">${REPORT_TYPES.map(t => `<button class="opt ${r.type === t ? 'on' : ''}" style="padding:10px 14px" data-a="repType" data-v="${t}"><span><b style="font-size:15.5px">${t}</b></span><span class="tick">${icon('check', 16)}</span></button>`).join('')}</div>
    <label class="fl" for="rep-note">Notes</label><textarea class="input" id="rep-note" rows="3" data-in="rnote" placeholder="Where exactly, what happened">${esc(r.note)}</textarea>
    <label class="photo-drop" style="height:140px;margin-top:12px">${r.photo ? `<img src="${r.photo}" alt="Report photo">` : `${icon('camera', 28)}<span>Add photo or video still</span>`}<input type="file" accept="image/*" capture="environment" data-change="rphoto" hidden></label>
    <button class="btn primary block" style="margin-top:14px" data-a="repSave" ${r.type ? '' : 'disabled'}>Save report</button>
    <p class="small" style="margin-top:8px">If anyone is in danger, call 911 first, then tell your supervisor.</p>`;
}
function endModal() {
  const a = state.active, left = a.plannedMins - Math.floor((Date.now() - a.startedAt) / MIN);
  return `<div class="eyebrow" style="color:var(--warn)">${left} min left in your window</div><h2 class="h2" style="margin-top:6px">End early?</h2>
    <p class="small" style="margin:6px 0 12px">Short sessions are still useful. Tell Ecology Action why, so the data is read correctly.</p>
    <div class="stack">${['Unsafe conditions', 'Weather', 'Supervisor asked me to stop', 'Had to leave', 'Practice / test run'].map(r => `<button class="opt" style="padding:12px 14px" data-a="endWith" data-v="${r}"><span><b style="font-size:15.5px">${r}</b></span>${icon('chevR', 18)}</button>`).join('')}</div>
    <button class="btn ghost block" style="margin-top:14px" data-a="closeModal">Keep counting</button>`;
}
function endCount(reason) {
  const a = state.active; a.endedAt = Date.now(); a.status = 'review'; if (reason) a.endReason = reason;
  ui.certified = false; save(); closeModal(); go('review');
}
function settingsModal() {
  const u = state.user;
  return `<h2 class="h2">Settings</h2>
    <label class="fl">Appearance</label><div class="seg">${[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => `<button class="${state.theme === k ? 'on' : ''}" data-a="theme" data-v="${k}">${l}</button>`).join('')}</div>
    <div class="stack" style="margin-top:18px">
      ${u.role === 'supervisor' ? `<button class="btn dark block" data-a="openSuper">${icon('users', 20)} Supervisor console</button>`
        : `<div><label class="fl" for="sup-code">Supervisor access</label><div class="row" style="gap:8px"><input class="input" id="sup-code" placeholder="SUP-0001" style="text-transform:uppercase"><button class="btn dark" data-a="supCode">Open</button></div></div>`}
      ${u.level < 2 ? `<button class="btn ghost block" data-a="upgrade">Enter Level 2 training code</button>` : ''}
      <button class="btn ghost block" data-a="copyCounts" data-id="">${icon('copy', 18)} Copy my audits for a spreadsheet</button>
      <button class="btn ghost block" data-a="signout">${icon('logout', 18)} Sign out</button>
      <button class="link" style="color:var(--bad)" data-a="reset">Reset all demo data on this device</button>
    </div>
    <p class="small" style="margin-top:12px">StreetCount concept prototype by PBL EcoAction Consulting, not an official Ecology Action app · fields from the Initiative #1 data dictionary · procedure from the SOP · map data © OpenStreetMap contributors.</p>`;
}
const upgradeModal = () => `<div class="eyebrow">Level 2</div><h2 class="h2" style="margin-top:4px">Enter your training code</h2>
  <p class="small" style="margin:6px 0 12px">Supervisors give this code when you finish Level 2 training. Demo code: <b>${L2_TRAINING_CODE}</b></p>
  <input class="input" id="l2-code" placeholder="Training code" style="text-transform:uppercase">
  <p id="l2-err" class="small" style="color:var(--bad);min-height:20px;margin-top:6px"></p>
  <button class="btn primary block" data-a="l2Submit">Unlock Level 2</button>`;
function quickStartModal() {
  const now = Date.now();
  const ready = state.claims.filter(c => c.status === 'approved' && slotStart(c) + c.mins * MIN > now).sort((a, b) => slotStart(a) - slotStart(b)).slice(0, 3);
  return `<div class="eyebrow">Start an audit</div><h2 class="h2" style="margin-top:4px">Where are you counting?</h2>
    ${ready.length ? `<h3 class="h3" style="margin:14px 0 4px">Your booked slots</h3>${ready.map(c => `<button class="list-item" data-a="checkin" data-id="${c.id}"><span class="li-ic">${icon('calendar', 20)}</span><span class="grow"><b style="display:block">${esc(site(c.siteId)?.name)}</b><span class="small">${fmtDay(c.date)} · ${fmtT(slotStart(c))}</span></span>${icon('chevR', 18)}</button>`).join('')}`
      : '<p class="small" style="margin-top:8px">You have no approved slots yet.</p>'}
    <button class="btn primary block" style="margin-top:14px" data-a="pickOnMap">${icon('map', 20)} Pick a site on the map</button>`;
}

const ACTIONS = {
  go: el => { closeModal(); go(el.dataset.v); },
  back: () => history.length > 1 ? history.back() : go('you'),
  closeModal,
  filter: el => { ui.filter = el.dataset.v; ui.sel = null; render(); },
  sel: el => { closeModal(); selectSite(el.dataset.id); },
  unsel: () => { ui.sel = null; ui.more = false; render(); },
  more: () => { ui.more = !ui.more; render(); },
  moreSlots: () => { ui.more = true; render(); $('#site-more')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  zoom: el => { if (map) map.setZoom(map.getZoom() + +el.dataset.v); },
  claim: el => {
    const s = site(el.dataset.site), sl = s?.slots.find(x => x.id === el.dataset.slot);
    if (!sl || sl.taken >= sl.needed) return;
    sl.taken++;
    const c = { id: uid('C'), siteId: s.id, slotId: sl.id, date: sl.date, start: sl.start, mins: sl.mins, peak: sl.peak, status: 'pending', at: Date.now(), who: state.user.name, code: state.user.code };
    state.claims.push(c); save(); render(); toast('Request sent to Ecology Action');
    if (state.autoApprove) setTimeout(() => { const x = state.claims.find(k => k.id === c.id); if (x && x.status === 'pending') { x.status = 'approved'; save(); render(); toast('Slot approved ✓  See it in Schedule'); } }, 2200);
  },
  startHere: el => {
    const s = site(el.dataset.id), now = Date.now();
    const c = state.claims.find(c => c.siteId === s.id && c.status === 'approved' && now >= slotStart(c) - 30 * MIN && now <= slotStart(c) + c.mins * MIN);
    if (c || state.active) return beginCheckIn(s.id, c);
    showModal(() => `<div class="eyebrow">No slot booked right now</div><h2 class="h2" style="margin-top:6px">Start an unscheduled audit?</h2>
      <p class="small" style="margin:8px 0 16px">You can still count here. Ecology Action will see it flagged as unscheduled so a supervisor can review it.</p>
      <div class="stack"><button class="btn primary block" data-a="unsched" data-id="${s.id}">Start unscheduled audit</button><button class="btn ghost block" data-a="closeModal">Book a slot instead</button></div>`);
  },
  unsched: el => beginCheckIn(el.dataset.id, null),
  schedTab: el => { ui.schedTab = el.dataset.v; render(); },
  checkin: el => { const c = state.claims.find(x => x.id === el.dataset.id); if (c) beginCheckIn(c.siteId, c); },
  cancelClaim: el => {
    const c = state.claims.find(x => x.id === el.dataset.id); if (!c) return;
    c.status = 'cancelled'; const sl = site(c.siteId)?.slots.find(x => x.id === c.slotId); if (sl) sl.taken = Math.max(0, sl.taken - 1);
    save(); render(); toast('Slot cancelled');
  },
  mat: el => { const i = el.dataset.i; state.materials[i] = !state.materials[i]; save(); if (ui.modalFn) refreshModal(); else render(); },
  ciMins: el => { ui.ci.mins = +el.dataset.v; refreshModal(); },
  ciNext: () => { ui.ci.step = 'confirm'; refreshModal(true); },
  ciHere: () => { ui.ci.checkin = { method: 'confirmed', at: Date.now() }; startAudit(); },
  ciLandmark: () => {
    const v = $('#ci-landmark').value.trim();
    if (v.length < 3) { $('#ci-err').textContent = 'Describe a landmark you can see, or tap "I\'m at the site".'; $('#ci-landmark').focus(); return; }
    ui.ci.checkin = { method: 'landmark', landmark: v, at: Date.now() }; startAudit();
  },
  mid: () => { if (state.active) return resumeActive(); showModal(quickStartModal); },
  pickOnMap: () => { closeModal(); ui.sel = null; go('map'); toast('Tap a site, then "Start audit here"'); },
  // set-up questions
  opt: el => {
    const a = state.active, q = questionsFor(a)[a.q], v = el.dataset.v;
    if (q.type === 'multi') { const arr = a.answers[q.id] || []; a.answers[q.id] = arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v]; }
    else a.answers[q.id] = v;
    save(); render();
  },
  num: el => {
    const a = state.active, q = questionsFor(a)[a.q];
    a.answers[q.id] = Math.min(q.max, Math.max(q.min, +(((+a.answers[q.id] || q.def) + q.step * +el.dataset.v).toFixed(1))));
    save(); render();
  },
  numNone: () => { const a = state.active, q = questionsFor(a)[a.q]; a.answers[q.id] = a.answers[q.id] === 'none' ? q.def : 'none'; save(); render(); },
  clearPhoto: () => { delete state.active.answers.photo; save(); render(); },
  qBack: () => { const a = state.active; if (a.q > 0) { a.q--; save(); render(); } else ACTIONS.exitAudit(); },
  qNext: () => {
    const a = state.active, qs = questionsFor(a);
    if (a.q < qs.length - 1) { a.q++; save(); render(); $('.screen')?.scrollTo(0, 0); return; }
    a.status = 'counting'; a.startedAt = Date.now(); a.dir = 0; save(); go('count');
    toast('Timer started. Happy counting!');
  },
  exitAudit: () => showModal(() => `<h2 class="h2">Leave this audit?</h2><p class="small" style="margin:8px 0 16px">${state.active.status === 'counting' ? 'The timer keeps running while you are away. ' : ''}Your progress is saved on this device. Resume from the Audit button.</p>
    <div class="stack"><button class="btn primary block" data-a="closeModal">Keep going</button><button class="btn ghost block" data-a="leaveAudit">Save and leave</button><button class="link" style="color:var(--bad)" data-a="discardAudit">Discard this audit</button></div>`),
  leaveAudit: () => { closeModal(); go('map'); },
  discardAudit: () => showModal(() => `<h2 class="h2">Discard audit?</h2><p class="small" style="margin:8px 0 16px">All counts and answers for this session will be deleted. This cannot be undone.</p>
    <div class="stack"><button class="btn primary block" style="background:var(--bad);color:#fff" data-a="discardYes">Discard</button><button class="btn ghost block" data-a="closeModal">Cancel</button></div>`),
  discardYes: () => { state.active = null; save(); closeModal(); go('map'); toast('Audit discarded'); },
  // counting
  dir: el => { state.active.dir = +el.dataset.i; save(); render(); },
  tap: el => {
    const a = state.active, m = el.dataset.m, d = dirsOf(a)[a.dir], t = Date.now();
    a.taps.push({ t, m, d }); save();
    navigator.vibrate?.(12);
    $('#n-' + m).textContent = countsFor(a, d)[m];
    $('#totalTxt').textContent = peopleTotal(a);
    el.classList.add('flash'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('flash'), 320);
    if (m === 'bike' && a.cycLog) { ui.cyc = { t, d }; showModal(cycModal); }
    if (m === 'near') { ui.rep = { type: 'Crash or near miss', note: '', photo: null }; setTimeout(() => toast('Near miss logged. Tap the camera to add details.'), 50); }
  },
  undo: () => {
    const a = state.active, t = a.taps.pop(); if (!t) return toast('Nothing to undo');
    if (t.m === 'bike') a.cyclists = a.cyclists.filter(c => c.t !== t.t);
    if (t.m === 'near' && ui.rep?.type === 'Crash or near miss' && !ui.rep.note && !ui.rep.photo) ui.rep = null;
    save(); render(); toast(`Removed 1 ${MODES.find(m => m.id === t.m).label.toLowerCase()} · ${DIR_LABELS[t.d][1]}`);
  },
  toggleLog: () => { state.active.cycLog = !state.active.cycLog; save(); render(); },
  cycPick: el => { ui.cyc[el.dataset.f] = el.dataset.v; const e = ui.cyc; if (e.age && e.gender && e.helmet && e.traffic) { refreshModal(); setTimeout(saveCyc, 220); } else refreshModal(); },
  cycSave: saveCyc,
  cycSkip: () => { ui.cyc = null; closeModal(); },
  report: () => { ui.rep = ui.rep || { type: null, note: '', photo: null }; showModal(reportModal); },
  repType: el => { ui.rep.type = el.dataset.v; refreshModal(); },
  repSave: () => {
    const a = state.active, r = ui.rep; if (!r?.type) return;
    a.reports.push({ t: Date.now(), d: dirsOf(a)[a.dir], type: r.type, note: r.note, photo: r.photo });
    ui.rep = null; if (!save()) { a.reports[a.reports.length - 1].photo = null; save(); toast('Saved without photo (storage full)'); } else toast('Report saved');
    closeModal();
  },
  finish: () => { const a = state.active; if (Date.now() - a.startedAt < a.plannedMins * MIN) showModal(endModal); else endCount(); },
  endWith: el => endCount(el.dataset.v),
  resume: () => { const a = state.active; a.status = 'counting'; delete a.endedAt; delete a.endReason; save(); go('count'); },
  certify: () => { ui.certified = !ui.certified; render(); },
  submit: () => {
    const a = state.active; if (!ui.certified || !a) return;
    a.certified = true; a.flags = computeFlags(a); a.submittedAt = Date.now(); a.status = navigator.onLine ? 'sent' : 'queued';
    const c = a.claimId && state.claims.find(x => x.id === a.claimId); if (c) c.status = 'completed';
    const s = site(a.siteId); if (s) s.audits++;
    state.audits.unshift(a); state.active = null; ui.certified = false;
    ui.newBadge = BADGES.find(b => b.n === state.audits.length) || null;
    if (!save()) { delete a.answers.photo; a.reports.forEach(r => { r.photo = null; }); if (!save()) toast('Storage full: export audits, then reset'); else toast('Saved without photos (storage full)'); }
    go('done-' + a.id);
  },
  // onboarding
  startPractice: () => { ui.pr = null; go('practice'); },
  prDir: el => { ui.pr.dir = +el.dataset.i; render(); },
  prTap: el => {
    const p = ui.pr, step = PRACTICE[p.i], m = el.dataset.m;
    p.c[m] = (p.c[m] || 0) + 1; navigator.vibrate?.(12);
    if (m === step.m && p.dir === step.d) {
      p.got++;
      if (p.got >= step.n) { p.i++; p.got = 0; p.msg = '✓ Correct! Next one.'; } else p.msg = '✓ Keep going…';
    } else { p.c[m]--; p.msg = p.dir !== step.d ? 'Check the direction first, then tap.' : 'Not quite. Which mode is that?'; }
    render();
  },
  practiceDone: () => go(state.onboarded ? 'map' : 'signin'),
  replay: () => go('welcome'),
  signin: () => {
    const name = $('#si-name').value.trim(), code = $('#si-code').value.trim().toUpperCase(), err = $('#si-err');
    if (!name) { err.textContent = 'Enter your name.'; return; }
    let info = DEMO_CODES[code];
    if (!info && /^EA-[12]\d{3}$/.test(code)) info = { level: +code[3], role: 'volunteer' };
    if (!info && /^SUP-\d{4}$/.test(code)) info = { level: 2, role: 'supervisor' };
    if (!info) { err.textContent = 'That code was not recognized. Codes look like EA-1001.'; return; }
    state.user = { name, code, level: info.level, role: info.role }; state.onboarded = true; save();
    go(info.role === 'supervisor' ? 'super' : 'map'); toast(`Welcome, ${name.split(' ')[0]}!`);
  },
  // profile
  youTab: el => { ui.youTab = el.dataset.v; render(); },
  settings: () => showModal(settingsModal),
  theme: el => { state.theme = el.dataset.v; save(); applyTheme(); refreshModal(); },
  upgrade: () => showModal(upgradeModal),
  l2Submit: () => {
    if ($('#l2-code').value.trim().toUpperCase() !== L2_TRAINING_CODE) { $('#l2-err').textContent = 'Code not recognized. Ask your supervisor.'; return; }
    state.user.level = 2; save(); closeModal(); render(); toast('Level 2 unlocked. All sites are open to you.');
  },
  supCode: () => {
    if (!/^SUP-\d{4}$/.test($('#sup-code').value.trim().toUpperCase())) return toast('Supervisor code not recognized');
    state.user.role = 'supervisor'; save(); closeModal(); go('super');
  },
  openSuper: () => { closeModal(); go('super'); },
  copyCounts: el => copyAudits(el.dataset.id ? state.audits.filter(a => a.id === el.dataset.id) : state.audits, 'counts'),
  copyCyc: el => copyAudits(el.dataset.id ? state.audits.filter(a => a.id === el.dataset.id) : state.audits, 'cyc'),
  signout: () => { state.user = null; state.onboarded = false; save(); closeModal(); go('welcome'); },
  reset: () => showModal(() => `<h2 class="h2">Reset demo data?</h2><p class="small" style="margin:8px 0 16px">Deletes every audit, slot request and setting saved on this device. Export first if you need the data. This cannot be undone.</p>
    <div class="stack"><button class="btn primary block" style="background:var(--bad);color:#fff" data-a="resetYes">Delete everything</button><button class="btn ghost block" data-a="closeModal">Cancel</button></div>`),
  resetYes: () => { try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } state = freshState(); closeModal(); applyTheme(); go('welcome'); },
  learn: el => { ui.learn = ui.learn === el.dataset.v ? null : el.dataset.v; render(); },
  // supervisor
  superTab: el => { ui.superTab = el.dataset.v; render(); },
  autoApprove: () => { state.autoApprove = !state.autoApprove; save(); render(); },
  approve: el => { const c = state.claims.find(x => x.id === el.dataset.id); if (c) { c.status = 'approved'; save(); render(); toast('Approved'); } },
  decline: el => {
    const c = state.claims.find(x => x.id === el.dataset.id); if (!c) return;
    c.status = 'declined'; const sl = site(c.siteId)?.slots.find(x => x.id === c.slotId); if (sl) sl.taken = Math.max(0, sl.taken - 1);
    save(); render(); toast('Declined');
  },
  psPriority: el => { el.classList.toggle('on'); el.setAttribute('aria-checked', el.classList.contains('on')); },
  postSite: () => {
    const v = id => $('#' + id).value.trim(), name = v('ps-name'), lat = parseFloat(v('ps-lat')), lng = parseFloat(v('ps-lng'));
    if (!name) return toast('Give the site a name');
    if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return toast('Check the coordinates');
    const level = +v('ps-level'), pri = $('#ps-pri').classList.contains('on'), id = 'site-' + Date.now().toString(36);
    const s = { id, custom: true, name, kind: v('ps-kind'), lat, lng, level, priority: pri, dirs: v('ps-dirs'), setting: '—', ped: '—', bike: '—', land: [],
      stand: v('ps-stand') || 'Ask your supervisor on arrival.', notes: 'Posted by an Ecology Action supervisor.', last: { walk: 0, bike: 0, other: 0, hours: 1 }, audits: 0,
      slots: [{ id: `${id}-0`, date: v('ps-date') || dayOffset(1), start: v('ps-time') || '16:00', mins: +v('ps-len'), peak: v('ps-peak') === '1', needed: Math.max(1, +v('ps-need') || 2), taken: 0 }] };
    state.sites.push(s); save(); toast('Site published'); ui.filter = 'all'; selectSite(id);
  },
};

/* ================= events ================= */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]'); if (!el || el.disabled) return;
  const fn = ACTIONS[el.dataset.a]; if (fn) { e.preventDefault(); fn(el, e); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && ui.modalFn) closeModal();
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="checkbox"][data-a]:not(button)')) { e.preventDefault(); e.target.click(); }
  if (e.key === 'Enter' && e.target.matches('#si-code, #si-name')) ACTIONS.signin();
});
document.addEventListener('input', e => {
  const k = e.target.dataset.in; if (!k) return;
  if (k === 'q') { ui.q = e.target.value; ui.sel = null; drawPins(); const w = $('.sheet-wrap'); if (w) w.innerHTML = peekList(); }
  if (k === 'ans' && state.active) { state.active.answers[e.target.dataset.id] = e.target.value; save(); }
  if (k === 'rnote' && ui.rep) ui.rep.note = e.target.value;
});
document.addEventListener('change', async e => {
  const k = e.target.dataset.change, f = e.target.files?.[0]; if (!k || !f) return;
  try {
    const url = await compress(f);
    if (k === 'photo' && state.active) { state.active.answers.photo = url; if (!save()) { delete state.active.answers.photo; toast('Not enough storage for the photo'); } render(); }
    if (k === 'rphoto' && ui.rep) { ui.rep.photo = url; refreshModal(); }
  } catch (err) { toast('Could not read that image'); }
});
window.addEventListener('online', () => {
  let n = 0; state.audits.forEach(a => { if (a.status === 'queued') { a.status = 'sent'; n++; } });
  if (n) { save(); toast(`Back online: ${n} queued audit${n > 1 ? 's' : ''} sent`); if (ui.route !== 'count') render(); }
});

// live timer on the count screen
setInterval(() => {
  const a = state.active; if (ui.route !== 'count' || !a || a.status !== 'counting') return;
  const tt = $('#timerTxt'); if (tt) tt.textContent = timerText(a);
  const iv = $('#ivlTxt'); if (iv) iv.textContent = ivlText(a);
  const over = Date.now() - a.startedAt >= a.plannedMins * MIN;
  $('#timer')?.classList.toggle('done', over);
  if (over && !a.doneNotified) { a.doneNotified = true; save(); navigator.vibrate?.([80, 60, 80]); toast('Time window complete. Tap Finish when ready.'); }
}, 1000);

// "System" follows whoever else sets data-theme (the claude.ai viewer does) or the OS;
// Light/Dark in Settings override it. hostTheme remembers the outside value to restore.
let hostTheme = document.documentElement.getAttribute('data-theme');
let themeWriting = false;
function applyTheme() {
  const r = document.documentElement, want = state.theme === 'system' ? hostTheme : state.theme;
  themeWriting = true;
  if (want) r.setAttribute('data-theme', want); else r.removeAttribute('data-theme');
  themeWriting = false;
  restyleStreets();
}
new MutationObserver(() => {
  if (themeWriting) return;
  hostTheme = document.documentElement.getAttribute('data-theme');
  if (state.theme !== 'system') applyTheme(); else restyleStreets();
}).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
applyTheme();
render();
if (!STORAGE) setTimeout(() => toast('This browser is blocking storage: audits will not be kept after you close the page'), 600);
