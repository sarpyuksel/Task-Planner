/* Flow · Service worker: internet yokken uygulama açılabilsin.
   Kural: sitenin kendi dosyaları her zaman önce ağdan istenir, önbellek yalnızca ağ yoksa kullanılır.
   Bu yüzden yeni sürüm yayınlanınca eski sürüm takılı kalmaz; sürüm numarası artırmak gerekmez. */
const DEPO = "flow-v1";
const SABIT = ["cdnjs.cloudflare.com", "unpkg.com", "www.gstatic.com", "fonts.gstatic.com"];   // adresinde sürüm olan dosyalar
const YENILENEN = ["cdn.tailwindcss.com", "fonts.googleapis.com"];
const BEKLE = 6000;                                    // ağ bu sürede yanıt vermezse önbellekten aç
const cevrimdisiSayfa = new Set();                     // önbellekten açılan sayfanın dosyaları da önbellekten: sürümler karışmasın

self.addEventListener("install", e => {
  self.skipWaiting();
  // İlk ziyarette dosyalar worker'dan önce indi; uygulamanın kendisi önbelleğe alınır
  const dosyalar = ["./", "style.css", "manifest.webmanifest", "icons/icon-192.png",
    ...["stats", "classify", "ai", "print", "firebase-config", "sync-core", "sync"].map(x => `js/${x}.js`)];
  e.waitUntil((async () => {
    const d = await caches.open(DEPO);
    await d.addAll(dosyalar.map(u => new Request(u, { cache: "no-cache" })));
    // Sayfanın CDN'den aldığı kütüphaneler; biri inmezse kurulum yine tamamlanır, sonraki ziyarette saklanır
    const html = await (await d.match("./")).text();
    const cdn = [...html.matchAll(/<(?:script src|link href)="(https:[^"]+)"([^>]*)>/g)];
    await Promise.allSettled(cdn.map(async ([, u, ek]) => sakla(u, await fetch(u, { mode: ek.includes("crossorigin") ? "cors" : "no-cors" }))));
  })());
});
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(a => Promise.all(a.filter(k => k.startsWith("flow-") && k !== DEPO).map(k => caches.delete(k)))).then(() => self.clients.claim())));

const sakla = async (istek, yanit) => {
  if (yanit && (yanit.ok || yanit.type === "opaque")) await (await caches.open(DEPO)).put(istek, yanit.clone()).catch(() => {});
  return yanit;
};
const depodan = async (istek, ayar) => (await caches.open(DEPO)).match(istek, ayar);

async function onceAg(e, anahtar) {
  const sayfa = e.request.mode === "navigate";
  if (!sayfa && cevrimdisiSayfa.has(e.clientId)) { const v = await depodan(anahtar); if (v) return v; }
  let sure;
  const ag = fetch(e.request, { cache: "no-cache" }).then(y => { e.waitUntil(sakla(anahtar, y.clone())); return y; });
  ag.catch(() => {});
  try {
    return await (sayfa ? Promise.race([ag, new Promise((_, r) => { sure = setTimeout(r, BEKLE); })]) : ag);
  } catch (hata) {
    const v = await depodan(anahtar);
    if (!v) return ag;
    if (sayfa && e.resultingClientId) cevrimdisiSayfa.add(e.resultingClientId);
    return v;
  } finally { clearTimeout(sure); }
}

self.addEventListener("fetch", e => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== "GET") return;
  if (url.origin === self.location.origin) {
    if (!url.href.startsWith(self.registration.scope)) return;
    e.respondWith(onceAg(e, request.mode === "navigate" ? new Request(self.registration.scope) : request));
  } else if (SABIT.includes(url.hostname)) {
    e.respondWith(depodan(request).then(v => v || fetch(request).then(y => sakla(request, y))));
  } else if (YENILENEN.includes(url.hostname)) {
    const ag = fetch(request).then(y => sakla(request, y));
    e.waitUntil(ag.catch(() => {}));
    e.respondWith(depodan(request).then(v => v || ag));
  }                                                    // diğer her şey (Firestore, giriş, Gemini) doğrudan ağa gider
});
