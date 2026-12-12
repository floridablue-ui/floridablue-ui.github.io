// 바코드 오프라인 앱: 한 번 열면 파일을 폰에 보관해 인터넷 없이도 열림.
// 인터넷이 될 때는 뒤에서 새 버전을 받아 다음 실행부터 반영.
const CACHE = 'barcode-v1';
const FILES = ['./', './index.html', './JsBarcode.all.min.js', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async c => {
      const hit = await c.match(req, { ignoreSearch: true }) ||
        (req.mode === 'navigate' ? await c.match('./index.html') : undefined);
      const net = fetch(req).then(res => {
        if (res && res.ok) c.put(req, res.clone());
        return res;
      }).catch(() => undefined);
      if (hit) { e.waitUntil(net); return hit; }
      return (await net) || new Response('오프라인입니다', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    })
  );
});
