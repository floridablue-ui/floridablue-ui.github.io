// 바코드 오프라인 앱: 한 번 열면 파일을 폰에 보관해 인터넷 없이도 열림.
// 인터넷이 될 때는 뒤에서 새 버전을 받아 두고, 앱에 "새 버전 있음"을 알림.
const CACHE = 'barcode-v17';
const FILES = ['./index.html', './JsBarcode.all.min.js', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png', './scan/zxing.js', './scan/bw2d.js', './scan/zxing_reader.wasm'];

self.addEventListener('install', e => {
  // 서버에 바뀌었는지 물어보고 받음 (안 바뀐 파일은 다시 받지 않음)
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' }))))
    .then(() => self.skipWaiting()));
});

// 예전 버전 보관분과 사진 읽기 도구(약 11MB)는 지워서 폰 저장 공간을 비움
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function tell(msg) {
  for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(msg);
}

let pendingUpdate = false;
self.addEventListener('message', e => {
  // 페이지가 막 열려 알림을 못 받았을 수 있으니, 인사 신호를 받으면 한 번 더 알려 줌
  if (pendingUpdate && e.source) { pendingUpdate = false; e.source.postMessage({ updated: true }); }
});

const offline = () => new Response('오프라인입니다', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;

  // 화면 열기는 항상 index.html 하나로 (주소 뒤 ?… 가 붙어도 캐시가 늘지 않게)
  const nav = req.mode === 'navigate';
  const key = nav ? new URL('./index.html', self.registration.scope).href : url.origin + url.pathname;
  e.respondWith(
    caches.open(CACHE).then(async c => {
      const hit = await c.match(key);
      const net = fetch(nav ? key : req, { cache: 'no-cache' }).then(res => {
        if (res && res.ok) {
          // 화면 파일이 바뀌었으면 앱에 "새 버전 있음" 알림 (sw.js가 그대로인 배포도 알 수 있게)
          const tag = r => r && (r.headers.get('etag') || r.headers.get('last-modified'));
          if (nav && hit && tag(res) && tag(res) !== tag(hit)) { pendingUpdate = true; setTimeout(() => { if (pendingUpdate) { pendingUpdate = false; tell({ updated: true }); } }, 3000); }
          c.put(key, res.clone());
        }
        return res;
      }).catch(() => undefined);
      if (hit) { e.waitUntil(net); return hit; }
      return (await net) || offline();
    })
  );
});
