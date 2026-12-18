// 바코드 오프라인 앱: 한 번 열면 파일을 폰에 보관해 인터넷 없이도 열림.
// 인터넷이 될 때는 뒤에서 새 버전을 받아 두고, 앱에 "새 버전 있음"을 알림.
const CACHE = 'barcode-v6';
const FILES = ['./index.html', './JsBarcode.all.min.js', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];

// 사진 글자 읽기 도구 (크고 바뀌지 않는 파일): 따로 보관하고, 한 번 받으면 다시 받지 않음.
// 도구를 바꿀 때는 OCR_CACHE 이름의 숫자를 올릴 것.
const OCR_CACHE = 'barcode-ocr-1';
const OCR_FILES = ['tesseract.min.js', 'worker.min.js'];
const OCR_BIG = ['eng.traineddata.gz'];
const OCR_CORES = ['tesseract-core-simd-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'];
const isOcr = url => url.pathname.includes('/ocr/');

self.addEventListener('install', e => {
  // 브라우저의 HTTP 캐시(최대 10분)를 건너뛰고 서버에서 바로 받음
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== OCR_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function tell(msg) {
  for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(msg);
}

// 앱이 열릴 때 "글자 읽기 도구를 미리 저장해 둬" 신호를 받으면, 없는 파일만 받아 둠.
// 작은 파일 먼저, 실패한 파일은 건너뛰고 다음 파일 계속. 진행 상황은 앱에 알림.
let warming = null;
async function warmOcr(core) {
  const c = await caches.open(OCR_CACHE);
  const list = OCR_FILES.concat(OCR_CORES.includes(core) ? [core] : [], OCR_BIG);
  let have = 0, failed = false;
  for (const f of list) {
    const url = new URL('./ocr/' + f, self.registration.scope).href;
    if (await c.match(url)) { have++; continue; }
    await tell({ ocrWarm: have, of: list.length });
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (res.ok) { await c.put(url, res); have++; } else failed = true;
    } catch (err) { failed = true; }
  }
  await tell({ ocrWarm: have, of: list.length, done: have === list.length, failed });
}
self.addEventListener('message', e => {
  const core = e.data && e.data.warmOcr;
  if (!core) return;
  if (!warming) warming = warmOcr(core).finally(() => { warming = null; });
  e.waitUntil(warming);
});

const offline = () => new Response('오프라인입니다', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;

  if (isOcr(url)) {
    e.respondWith(
      caches.open(OCR_CACHE).then(async c => {
        const key = url.origin + url.pathname;
        const hit = await c.match(key);
        if (hit) return hit;
        try {
          const res = await fetch(req);
          if (res && res.ok) c.put(key, res.clone());
          return res;
        } catch (err) { return offline(); }
      })
    );
    return;
  }

  // 화면 열기는 항상 index.html 하나로 (주소 뒤 ?… 가 붙어도 캐시가 늘지 않게)
  const nav = req.mode === 'navigate';
  const key = nav ? new URL('./index.html', self.registration.scope).href : url.origin + url.pathname;
  e.respondWith(
    caches.open(CACHE).then(async c => {
      const hit = await c.match(key);
      const net = fetch(nav ? key : req, { cache: 'no-cache' }).then(res => {
        if (res && res.ok) c.put(key, res.clone());
        return res;
      }).catch(() => undefined);
      if (hit) { e.waitUntil(net); return hit; }
      return (await net) || offline();
    })
  );
});
