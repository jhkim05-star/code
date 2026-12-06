/* 앱 모음(루트) 서비스워커.
 * 안드로이드(Chrome·삼성 인터넷)에서 「설치」가 되도록 두는 최소 서비스워커입니다.
 * - 앱 모음 화면과 그 아이콘만 다룹니다. 각 앱(reading/ 등)의 요청은 건드리지 않고 그대로 네트워크로 보냅니다.
 * - 화면은 네트워크 우선, 오프라인일 때만 저장해 둔 화면을 보여 줍니다.
 * - localStorage·IndexedDB와 다른 앱의 캐시는 지우지 않습니다. 정리는 'hub-'로 시작하는 자기 캐시만 합니다.
 */
const CACHE = 'hub-v1';
const ROOT = new URL('./', self.location).href;
const OWN = ['', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'icons/maskable-192.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'].map(p => ROOT + p);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(OWN)).catch(() => {}));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('hub-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

// 앱 모음 「업데이트 확인」 버튼이 보내는 메시지
self.addEventListener('message', e => {
  const t = e.data && e.data.type;
  if (t === 'SKIP_WAITING' || t === 'ACTIVATE_UPDATE' || t === 'ACTIVATE') self.skipWaiting();
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  url.search = '';
  const key = url.href === ROOT + 'index.html' ? ROOT : url.href;
  if (!OWN.includes(key)) return; // 각 앱과 version.json 등은 그대로 네트워크로
  e.respondWith((async () => {
    try {
      const res = await fetch(req, { cache: 'no-cache' });
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)).catch(() => {}); }
      return res;
    } catch (err) {
      const hit = await caches.match(key);
      if (hit) return hit;
      throw err;
    }
  })());
});
