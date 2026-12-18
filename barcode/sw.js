// 바코드 오프라인 앱: 한 번 열면 파일을 폰에 보관해 인터넷 없이도 열림.
// 인터넷이 될 때는 뒤에서 새 버전을 받아 다음 실행부터 반영.
const CACHE = 'barcode-v5';
const FILES = ['./', './index.html', './JsBarcode.all.min.js', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];

// 사진 글자 읽기 도구 (크고 바뀌지 않는 파일): 따로 보관하고, 한 번 받으면 다시 받지 않음.
// 도구를 바꿀 때는 OCR_CACHE 이름의 숫자를 올릴 것.
const OCR_CACHE = 'barcode-ocr-1';
const OCR_FILES = ['tesseract.min.js', 'worker.min.js', 'eng.traineddata.gz'];
const OCR_CORES = ['tesseract-core-simd-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'];
const isOcr = url => url.pathname.includes('/ocr/');

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== OCR_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 앱이 열릴 때 "글자 읽기 도구를 미리 저장해 둬" 라는 신호를 받으면, 없는 파일만 받아 둠.
let warming = null;
async function warmOcr(core) {
  const c = await caches.open(OCR_CACHE);
  const list = OCR_FILES.concat(OCR_CORES.includes(core) ? [core] : []);
  for (const f of list) {
    const url = new URL('./ocr/' + f, self.registration.scope).href;
    if (await c.match(url)) continue;
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (res.ok) await c.put(url, res);
    } catch (err) { return; } // 인터넷이 없으면 다음에 다시
  }
}
self.addEventListener('message', e => {
  const core = e.data && e.data.warmOcr;
  if (!core) return;
  if (!warming) warming = warmOcr(core).finally(() => { warming = null; });
  e.waitUntil(warming);
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;

  if (isOcr(url)) {
    e.respondWith(
      caches.open(OCR_CACHE).then(async c => {
        const hit = await c.match(req, { ignoreSearch: true });
        if (hit) return hit;
        try {
          const res = await fetch(req);
          if (res && res.ok) c.put(req, res.clone());
          return res;
        } catch (err) {
          return new Response('오프라인입니다', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
        }
      })
    );
    return;
  }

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
