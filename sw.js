/* Offline support. Every file the app needs is saved on first visit, so it opens and
   counts with no signal at the site. Change VERSION whenever any file changes: phones then
   fetch the new set in the background and use it from the next launch. */
const VERSION = 'v1';
const CACHE = 'streetcount-' + VERSION;
const FILES = [
  './', 'index.html', 'styles.css', 'app.js', 'data.js', 'icons.js', 'streets.json',
  'vendor/leaflet.min.css', 'vendor/leaflet.min.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png',
];
const FONT_CACHE = 'streetcount-fonts';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('streetcount-') && k !== CACHE && k !== FONT_CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Google Fonts: keep a copy once loaded. Offline without it, the system font is used.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONT_CACHE).then(c => c.match(req).then(hit => hit || fetch(req).then(res => { c.put(req, res.clone()); return res; }))));
    return;
  }
  if (url.origin !== location.origin) return;

  // App files: answer from the saved copy, fall back to the network.
  // Page loads (any #route) all get index.html.
  const key = req.mode === 'navigate' ? 'index.html' : req;
  e.respondWith(caches.open(CACHE).then(c => c.match(key, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
    if (res.ok && req.mode !== 'navigate') c.put(req, res.clone());
    return res;
  }))));
});
