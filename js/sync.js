/* Flow · Cihazlar arası senkron motoru (Firebase Authentication + Cloud Firestore).
   Klasik betik; Firebase SDK'sı yalnızca senkron açıkken ya da Ayarlar'dan istenince yüklenir.
   Birleştirme kuralları js/sync-core.js içindedir.

   Buluttaki yer : users/{uid}/kayitlar/{belgeNo} (her görev, plan satırı, kategori, alışkanlık ayrı belge)
   Yerel kayıt   : flow_senkron = { uid, eposta, acik, cihaz, imlec, golge, zaman, silinen }
   Okuma tasarrufu: yalnızca son eşitlemeden sonra değişen belgeler dinlenir (guncel > imlec).
   Belgeler buluttan hiç silinmez, içi boş "silindi" işaretine çevrilir; böylece uzun süre
   çevrimdışı kalan cihaz silmeyi öğrenir ve kaydı geri getiremez. */
(function (kok) {
  "use strict";
  const C = kok.FlowSyncCore;
  const SDK = "https://www.gstatic.com/firebasejs/13.5.1/";
  const ANAHTAR = "flow_senkron", YEDEK = "flow_yedek_senkron_";
  const YEDEK_SINIRI = 4;
  const HIZLI = 200, METIN_BEKLE = 1500, METIN_ENCOK = 8000;                   // ms
  const YAZMA_SINIRI = 15000, BAGLANTI_SINIRI = 10000;
  const PARCA = 400, PARCA_BOYU = 4e6;                                         // tek seferde gönderilen belge / bayt
  const ORTUSME = 120;                                                         // sn; sınırdaki belgeler kaçmasın
  const METIN = /(^|\|)(title|details|note|name|desc|time)$/;

  const HATALAR = {
    "permission-denied": "Bu Google hesabının buluta erişim izni yok. firestore.rules dosyasındaki kimlik (UID) bu hesabınki olmalı.",
    "unauthenticated": "Oturum kapanmış. Google ile yeniden giriş yap.",
    "resource-exhausted": "Günlük ücretsiz kota doldu. Değişikliklerin bu cihazda duruyor; kota yenilenince gönderilecek.",
    "auth/popup-closed-by-user": "Giriş penceresi kapatıldı.",
    "auth/cancelled-popup-request": "Giriş penceresi kapatıldı.",
    "auth/popup-blocked": "Tarayıcı giriş penceresini engelledi. Bu site için açılır pencerelere izin verip yeniden dene.",
    "auth/unauthorized-domain": "Bu adres Firebase'de yetkili değil. Authentication → Settings → Authorized domains listesine ekle.",
    "auth/operation-not-allowed": "Firebase'de Google ile giriş açılmamış.",
    "auth/network-request-failed": "İnternete ulaşılamadı.",
    "sdk": "Firebase yüklenemedi. İnternet bağlantını kontrol edip yeniden dene.",
    "depo": "Tarayıcı depolamasında yer kalmadı; senkron bilgisi kaydedilemedi. JSON yedeği indir.",
    "yedek": "Yerel yedek alınamadığı için senkron başlatılmadı (depolama dolu olabilir). Önce JSON yedeği indir.",
  };
  const kodu = e => String((e && e.code) || "").replace(/^firestore\//, "");
  const hataMetni = e => HATALAR[kodu(e)] || "Beklenmeyen bir senkron hatası oluştu" + (kodu(e) ? ` (${kodu(e)}).` : ".");
  const kodlu = code => Object.assign(new Error(code), { code });

  /* ---------------- yerel yedekler ---------------- */
  const yedekAnahtarlari = () => Object.keys(localStorage).filter(k => k.startsWith(YEDEK)).sort();
  function yedekAl(etiket, veri) {
    const eskiler = yedekAnahtarlari();
    let ts = Date.now(); while (localStorage.getItem(YEDEK + ts) !== null) ts++;
    try { localStorage.setItem(YEDEK + ts, JSON.stringify({ etiket, veri })); } catch (e) { return false; }
    eskiler.slice(0, Math.max(0, eskiler.length + 1 - YEDEK_SINIRI)).forEach(k => localStorage.removeItem(k));
    return true;
  }
  const yedekler = () => yedekAnahtarlari().reverse().map(k => {
    try { const y = JSON.parse(localStorage.getItem(k)); return { anahtar: k, zaman: +k.slice(YEDEK.length), etiket: y.etiket, veri: y.veri }; }
    catch (e) { return null; }
  }).filter(Boolean);

  /* ---------------- motor ----------------
     app: { ayar, varsayilanKats, uid(on), normalize(gorev), oku(), depodanOku(), uygula(veri), benimse(anahtar, metin), yedekVerisi(veri?), yeniDurum(durum) } */
  function motor(app) {
    let M = null, sdkSozu = null, fbApp = null, auth = null, db = null, birakDinleme = null;
    let kayit = null, L = {}, G = {}, Z = {}, silinen = new Set();
    let lider = false, sirada = false, kilit = false, basladi = false;
    let nesil = 0, sunucu = false, ucus = false, gecBaglanti = false, deneme = 0;
    let zamanlayici = null, hedef = 0, ilkMetin = 0, kaydetSayaci = null, tekrarSayaci = null, baglantiSayaci = null;
    let aday = null;                                                           // ilk bağlanmada seçim bekleyen { user, gelenler }
    let sonNolar = null; const bekleyenSilinen = new Set();                    // öncü olmayan pencerede silinenler
    let ui = { kurulu: !!app.ayar, acik: false, durum: null, hata: "", eposta: "", uid: "", sdk: "yok", mesgul: false, secim: null, sonEsitleme: 0 };
    const sayac = kok.FlowSync.sayac;
    const kanal = typeof BroadcastChannel === "function" ? new BroadcastChannel("flow-senkron") : null;

    const takip = () => !!(kayit && kayit.golge);
    const acik = () => !!(kayit && kayit.acik);

    function yay(ek) {
      const bekleyen = takip() && (ucus || C.fark(L, G, silinen).length > 0);
      const durum = !acik() ? null
        : ui.hata && !(ek && ek.hata === "") ? "hata"
        : !navigator.onLine || (!sunucu && gecBaglanti) ? "cevrimdisi"
        : bekleyen || !sunucu ? "gonderiliyor" : "senkron";
      if (durum === "senkron" && ui.durum !== "senkron") ui.sonEsitleme = Date.now();
      ui = { ...ui, acik: acik(), eposta: (kayit && kayit.eposta) || "", durum, ...ek };
      if (ek && ek.hata) ui.durum = acik() ? "hata" : null;
      app.yeniDurum(ui);
      if (kanal && lider) kanal.postMessage({ durum: ui.durum, hata: ui.hata, sonEsitleme: ui.sonEsitleme });
    }

    /* ---------- kalıcılık ---------- */
    const kayitOku = () => {
      try { const k = JSON.parse(localStorage.getItem(ANAHTAR)); return k && k.uid ? k : null; } catch (e) { return null; }
    };
    function kaydet() {
      clearTimeout(kaydetSayaci); kaydetSayaci = null;
      if (!kayit || !lider) return;
      const tam = { ...kayit, golge: G, zaman: Z, silinen: [...silinen] };
      try { localStorage.setItem(ANAHTAR, JSON.stringify(tam)); kayit = tam; }
      catch (e) {
        // Eski gölgeyle devam etmek yanlış birleştirmeye yol açar; gölge silinir, sonraki açılışta yeniden sorulur
        localStorage.removeItem(ANAHTAR);
        try { localStorage.setItem(ANAHTAR, JSON.stringify({ uid: kayit.uid, eposta: kayit.eposta, cihaz: kayit.cihaz, acik: kayit.acik })); } catch (e2) {}
        yay({ hata: HATALAR.depo });
      }
    }
    const kaydetSonra = () => { if (!kaydetSayaci) kaydetSayaci = setTimeout(kaydet, 400); };

    /* ---------- yerel değişiklik ---------- */
    const nolari = d => new Set([
      ...d.cats.map(o => C.belgeNo("kategori", o.id)), ...d.tasks.map(o => C.belgeNo("gorev", o.id)),
      ...d.habits.map(o => C.belgeNo("aliskanlik", o.id)), ...Object.values(d.plan).flatMap(v => (v || []).map(o => C.belgeNo("plan", o.id)))]);

    function yerelDegisti(d) {
      if (kilit) return;
      if (!lider || !takip()) {
        if (!basladi || !takip()) return;
        const n = nolari(d);
        if (sonNolar) sonNolar.forEach(no => { if (!n.has(no)) bekleyenSilinen.add(no); });
        n.forEach(no => bekleyenSilinen.delete(no));
        sonNolar = n;
        return;
      }
      const duzgun = C.kimlikDuzelt(d, app.uid);
      const yeni = C.belgele(duzgun, L);
      const yollar = C.yerelIsle(L, yeni, Z, silinen, Date.now());
      L = yeni;
      if (duzgun !== d) setTimeout(() => { if (app.oku() === d) app.uygula(duzgun); }, 0);
      if (!yollar.length) return;
      if (yollar.includes("silindi")) kaydet(); else kaydetSonra();            // silme niyeti hemen kalıcı olsun
      if (acik()) { zamanla(yollar.every(y => METIN.test(y))); yay(); }
    }
    function zamanla(metin) {
      const simdi = Date.now();
      let an;
      if (metin) {
        if (!ilkMetin) ilkMetin = simdi;
        an = Math.min(simdi + METIN_BEKLE, ilkMetin + METIN_ENCOK);
        if (zamanlayici && hedef < an && hedef - simdi <= HIZLI) return;       // hızlı gönderim zaten yolda
      } else an = simdi + HIZLI;
      clearTimeout(zamanlayici); hedef = an;
      zamanlayici = setTimeout(hemenGonder, Math.max(0, an - simdi));
    }
    function hemenGonder() { clearTimeout(zamanlayici); zamanlayici = null; ilkMetin = 0; return gonder(); }

    /* ---------- öncü pencere: aynı tarayıcıda yalnızca bir pencere eşitler ---------- */
    let aliniyor = false, kilitNo = 0, tutulan = 0;                            // aynı anda iki istek birbirini düşürmesin
    function liderOl(al) {
      if (lider || (al ? aliniyor : sirada)) return;
      if (!navigator.locks) { lider = true; liderBasla(); return; }
      if (al) aliniyor = true; else sirada = true;
      const no = ++kilitNo;
      navigator.locks.request("flow-senkron", al ? { steal: true } : {}, () => {
        if (al) aliniyor = false; else sirada = false;
        tutulan = no;
        const ilk = !lider;
        lider = true;
        if (ilk) liderBasla();
        return new Promise(() => {});                                          // pencere kapanana ya da alınana kadar
      }).catch(() => {
        if (tutulan !== no) return;                                            // kilit bu pencerenin daha yeni isteğine geçmiş
        tutulan = 0; lider = false;
        kopar(); clearTimeout(zamanlayici); zamanlayici = null;
        sonNolar = nolari(app.oku());
        liderOl(false);
      });
    }
    function liderBasla() {
      kayit = kayitOku();
      if (!kayit) return yay();
      if (!kayit.golge) { if (acik()) girisliBasla(); return yay(); }
      G = kayit.golge; Z = kayit.zaman || {}; silinen = new Set([...(kayit.silinen || []), ...bekleyenSilinen]);
      bekleyenSilinen.clear();
      const ekran = app.oku(), depo = app.depodanOku();
      const taban = depo || ekran;                                             // başka pencerenin son yazdığı veri
      const d = C.kimlikDuzelt(taban, app.uid);
      L = C.belgele(d, G);
      Object.keys(L).forEach(no => silinen.delete(no));
      // Bilerek silinmediği hâlde eksik olan kayıt (bozuk/boş depolama) buluttan silinmez, geri konur
      const eksik = new Set(Object.keys(G).filter(no => G[no] && !L[no] && !silinen.has(no)));
      eksik.forEach(no => { L[no] = G[no]; });
      const simdi = Date.now();
      C.fark(L, G, silinen).forEach(({ no, tip, yol }) => {
        if (tip === "yama") Object.keys(yol).forEach(y => { Z[no] = Z[no] || {}; Z[no][y] = Z[no][y] || simdi; });
      });
      const sonuc = eksik.size ? C.durumla(L, d, app.normalize, eksik) : d;
      if (sonuc !== ekran && JSON.stringify(sonuc) !== JSON.stringify(ekran)) app.uygula(sonuc);
      yay();
      if (acik()) baglan();
    }
    async function girisliBasla() {                                            // gölge kaybolmuş: ilk bağlanma gibi davran
      try {
        await hazirla(); await auth.authStateReady();
        if (auth.currentUser) await ilkBaglanma(auth.currentUser); else yay({ hata: HATALAR.unauthenticated });
      } catch (e) { yay({ hata: hataMetni(e) }); }
    }

    /* ---------- Firebase ---------- */
    function hazirla() {
      if (sdkSozu) return sdkSozu;
      yay({ sdk: "yukleniyor" });
      sdkSozu = Promise.all(["app", "auth", "firestore"].map(m => import(SDK + `firebase-${m}.js`))).then(([a, au, f]) => {
        M = { ...au, f };
        const { emulator, ...ayar } = app.ayar;
        fbApp = a.initializeApp(ayar);
        auth = au.getAuth(fbApp);
        auth.languageCode = "tr";
        if (emulator) au.connectAuthEmulator(auth, emulator.auth, { disableWarnings: true });
        yay({ sdk: "hazir" });
      }).catch(() => { sdkSozu = null; yay({ sdk: "yok" }); throw kodlu("sdk"); });
      return sdkSozu;
    }
    function dbAc() {
      if (db) return db;
      db = M.f.initializeFirestore(fbApp, { localCache: M.f.memoryLocalCache() });
      if (app.ayar.emulator) M.f.connectFirestoreEmulator(db, ...app.ayar.emulator.firestore);
      return db;
    }
    const koleksiyon = uid => M.f.collection(dbAc(), "users", uid, "kayitlar");

    // Bağlantıyı kapatınca SDK'nın bekleyen yazmaları da düşer; onlar L-G farkında durduğu için kaybolmaz.
    // Böylece eski bir yazma, buluttaki yenilikler görülmeden kendiliğinden gönderilmez.
    function kopar() {
      nesil++; sunucu = false; ucus = false;
      clearTimeout(baglantiSayaci); clearTimeout(tekrarSayaci);
      if (birakDinleme) { birakDinleme(); birakDinleme = null; }
      if (db) { const d = db; db = null; M.f.terminate(d).catch(() => {}); }
    }
    function yenidenDene(e) {
      const k = kodu(e);
      kopar();
      if (["permission-denied", "unauthenticated"].includes(k)) return;        // elle düzeltilmesi gerekir
      const bekle = k === "resource-exhausted" ? 15 * 60000 : Math.min(600000, 5000 * 2 ** deneme++);
      tekrarSayaci = setTimeout(baglan, bekle);
    }

    async function baglan() {
      if (!lider || !acik() || !takip()) return;
      kopar();
      const n = nesil;
      gecBaglanti = false;
      if (!navigator.onLine) return yay({ hata: "" });
      yay({ hata: "" });
      baglantiSayaci = setTimeout(() => { if (n === nesil && !sunucu) { gecBaglanti = true; yay(); } }, BAGLANTI_SINIRI);
      try {
        await hazirla();
        await auth.authStateReady();
        if (n !== nesil) return;
        if (!auth.currentUser || auth.currentUser.uid !== kayit.uid) throw kodlu("unauthenticated");
      } catch (e) {
        if (n !== nesil) return;
        if (kodu(e) === "sdk") { gecBaglanti = true; yay(); return yenidenDene(e); }
        yay({ hata: hataMetni(e) });
        return yenidenDene(e);
      }
      const im = kayit.imlec || { s: 0, n: 0 };
      const sorgu = M.f.query(koleksiyon(kayit.uid), M.f.where("guncel", ">", new M.f.Timestamp(Math.max(0, im.s - ORTUSME), im.n)));
      sayac.istek++;
      birakDinleme = M.f.onSnapshot(sorgu, { includeMetadataChanges: true }, snap => {
        if (n !== nesil) return;
        const gelen = [];
        snap.docChanges({ includeMetadataChanges: true }).forEach(c => {
          if (c.type !== "removed" && !c.doc.metadata.hasPendingWrites) gelen.push(cevir(c.doc));
        });
        sunucu = !snap.metadata.fromCache;
        if (sunucu) { gecBaglanti = false; deneme = 0; }
        else if (!gecBaglanti) {
          clearTimeout(baglantiSayaci);
          baglantiSayaci = setTimeout(() => { if (n === nesil && !sunucu) { gecBaglanti = true; yay(); } }, BAGLANTI_SINIRI);
        }
        isle(gelen.filter(g => g.silindi || g.belge.tur));
        if (sunucu && !zamanlayici) gonder(); else yay();
      }, e => { if (n === nesil) { yay({ hata: hataMetni(e) }); yenidenDene(e); } });
    }
    function cevir(doc) {
      const v = doc.data();
      sayac.okuma++;
      const d = C.duzle(v);
      return { no: doc.id, ...d, guncel: v.guncel, benim: !!kayit && d.cihaz === kayit.cihaz };
    }
    const sonImlec = (gelen, im) => gelen.reduce((a, { guncel: t }) =>
      t && (!a || t.seconds > a.s || (t.seconds === a.s && t.nanoseconds > a.n)) ? { s: t.seconds, n: t.nanoseconds } : a, im);

    function isle(gelen) {
      if (!gelen.length) return;
      yerelDegisti(app.oku());                                                 // ekrandaki son hâl L'ye geçmiş olsun
      const ekran = app.oku();
      const silinecek = gelen.filter(g => g.silindi && L[g.no] && G[g.no]).length;
      if (silinecek >= 10 && silinecek * 2 >= Object.keys(L).length) yedekAl("Başka cihazdan toplu silme öncesi", app.yedekVerisi(ekran));
      const degisen = C.birlestir({ L, G, Z, silinen }, gelen, Date.now());
      kayit.imlec = sonImlec(gelen, kayit.imlec);
      if (degisen.size) app.uygula(C.durumla(L, ekran, app.normalize, degisen));   // önce veri, sonra gölge yazılır
      kaydet();
    }

    async function gonder() {
      if (ucus || !sunucu || !lider || !acik()) return yay();
      silinen.forEach(no => { if (!G[no]) silinen.delete(no); });
      const isler = [];
      let boy = 0;
      for (const is of C.fark(L, G, silinen)) {
        const b = is.yol ? JSON.stringify(is.yol).length * 2 : 100;
        if (isler.length && (isler.length >= PARCA || boy + b > PARCA_BOYU)) break;
        isler.push(is); boy += b;
      }
      if (!isler.length) return yay({ hata: "" });
      const n = nesil, f = M.f, yer = koleksiyon(kayit.uid), parti = f.writeBatch(db), simdi = Date.now();
      isler.forEach(({ no, tip, yol }) => {
        const ref = f.doc(yer, no), ortak = { guncel: f.serverTimestamp(), cihaz: kayit.cihaz };
        if (tip === "sil") parti.set(ref, { tur: G[no].tur, id: G[no].id, silindi: true, ...ortak });
        else if (tip === "yeni") parti.set(ref, { ...C.icIce(yol, v => v), ...ortak });
        else {
          const z = {};
          Object.keys(yol).forEach(y => { z[y] = (Z[no] && Z[no][y]) || simdi; });
          parti.set(ref, { ...C.icIce(yol, v => v === undefined ? f.deleteField() : v), z, ...ortak }, { merge: true });
        }
      });
      ucus = true; yay();
      let sure;
      try {
        await Promise.race([parti.commit(), new Promise((_, r) => { sure = setTimeout(() => r(kodlu("zaman")), YAZMA_SINIRI); })]);
        if (n !== nesil) return;
        sayac.yazma += isler.length; sayac.istek++;
        C.onayla({ L, G, Z, silinen }, isler);
        ucus = false;
        kaydet();
        yay({ hata: "" });
        if (!zamanlayici) await gonder();
      } catch (e) {
        if (n !== nesil) return;
        ucus = false;
        if (kodu(e) === "zaman") { gecBaglanti = true; yay(); }
        else yay({ hata: hataMetni(e) });
        yenidenDene(e);
      } finally { clearTimeout(sure); }
    }

    /* ---------- giriş ve ilk bağlanma ---------- */
    async function giris() {
      yay({ mesgul: true, hata: "" });
      try {
        await hazirla();
        const s = new M.GoogleAuthProvider();
        s.setCustomParameters({ prompt: "select_account" });
        const { user } = await M.signInWithPopup(auth, s);
        kayit = kayit || kayitOku();
        if (kayit && kayit.uid === user.uid && kayit.golge) {                  // aynı hesap: kaldığı yerden sürer
          kayit.acik = true; kayit.eposta = user.email || "";
          if (lider) { kaydet(); yay({ mesgul: false }); baglan(); }
          else { localStorage.setItem(ANAHTAR, JSON.stringify(kayit)); yay({ mesgul: false }); liderOl(true); }
        } else await ilkBaglanma(user);
      } catch (e) { yay({ mesgul: false, hata: hataMetni(e) }); }
    }
    async function ilkBaglanma(user) {
      yay({ mesgul: true, uid: user.uid });
      try {
        const snap = await M.f.getDocsFromServer(koleksiyon(user.uid));
        sayac.istek++;
        const gelenler = snap.docs.map(cevir).filter(g => g.silindi || g.belge.tur);
        aday = { user, gelenler };
        const canli = {};
        gelenler.forEach(g => { if (!g.silindi) canli[g.no] = g.belge; });
        const bulut = C.durumla(canli, null, app.normalize);
        const yerel = app.oku();
        const cihazBos = C.bosMu(yerel, app.varsayilanKats), bulutBos = C.bosMu(bulut, app.varsayilanKats);
        const baskaHesap = !!(kayit && kayit.uid !== user.uid);
        if (cihazBos && !bulutBos) return secimYap("bulut");
        if (bulutBos && (cihazBos || !baskaHesap)) return secimYap("cihaz");
        const say = d => ({ gorev: d.tasks.length, satir: Object.values(d.plan).reduce((a, v) => a + (v || []).length, 0), aliskanlik: d.habits.length });
        aday.bulut = bulut;
        yay({ mesgul: false, secim: { eposta: user.email || "", baskaHesap, eskiHesap: baskaHesap ? kayit.eposta : "", bulutBos, yerel: say(yerel), bulut: say(bulut) } });
      } catch (e) {
        const red = kodu(e) === "permission-denied";
        yay({ mesgul: false, hata: hataMetni(e), reddedilenUid: red ? user.uid : "" });
      }
    }
    // tur: "birlestir" | "bulut" | "cihaz" | null (vazgeç)
    function secimYap(tur) {
      if (!aday) return;
      const { user, gelenler } = aday;
      const eskiKayit = kayit;
      if (!tur) {
        aday = null; kopar(); M.signOut(auth).catch(() => {});
        if (kayit && kayit.acik) { kayit = { ...kayit, acik: false }; try { localStorage.setItem(ANAHTAR, JSON.stringify(kayit)); } catch (e) {} }
        return yay({ secim: null, mesgul: false, hata: "" });
      }
      const ekran = app.oku(), d = C.kimlikDuzelt(ekran, app.uid);
      if (!yedekAl("Senkron açılmadan önce · bu cihaz", app.yedekVerisi(ekran)) ||
          (tur === "cihaz" && aday.bulut && !yedekAl("Senkron açılmadan önce · buluttaki veri", app.yedekVerisi(aday.bulut))))
        return yay({ secim: null, mesgul: false, hata: HATALAR.yedek });
      const simdi = Date.now(), canli = {};
      G = {}; Z = {}; silinen = new Set();
      let sonuc;
      if (tur === "birlestir") {
        L = C.belgele(C.varsayilanlariAyikla(d, app.varsayilanKats), {});
        C.birlestir({ L, G, Z, silinen }, gelenler, simdi);
        sonuc = d;
      } else {
        gelenler.forEach(g => { G[g.no] = g.silindi ? null : g.belge; if (!g.silindi) canli[g.no] = g.belge; });
        if (tur === "bulut") { L = { ...canli }; sonuc = null; }
        else { L = C.belgele(d, canli); C.yerelIsle(canli, L, Z, silinen, simdi); sonuc = d; }
      }
      if (!Object.values(L).some(b => b.tur === "kategori"))                   // en az bir kategori kalsın
        Object.assign(L, C.belgele(C.kimlikDuzelt({ cats: app.varsayilanKats, tasks: [], habits: [], logs: {}, plan: {} }, app.uid), {}));
      const veri = C.durumla(L, sonuc, app.normalize);
      kayit = { uid: user.uid, eposta: user.email || "", acik: true, imlec: sonImlec(gelenler, null), golge: G,
                cihaz: (eskiKayit && eskiKayit.cihaz) || "c_" + Math.random().toString(36).slice(2, 10) };
      aday = null; basladi = true;
      app.uygula(veri);
      yay({ secim: null, mesgul: false, hata: "", reddedilenUid: "" });
      if (lider) { kaydet(); baglan(); }
      else { localStorage.setItem(ANAHTAR, JSON.stringify({ ...kayit, zaman: Z, silinen: [...silinen] })); liderOl(true); }
    }

    async function cikis() {
      if (!kayit) return;
      await Promise.race([hemenGonder(), new Promise(r => setTimeout(r, 2000))]).catch(() => {});
      kayit.acik = false; kaydet(); kopar();
      try { await hazirla(); await M.signOut(auth); } catch (e) {}
      yay({ hata: "", uid: "" });
    }

    // Buluttaki bütün kayıtları siler (bağlı cihazlardan da kalkar). Yarıda kalırsa yerel veriden geri yazılır.
    async function buluttanSil() {
      if (!acik() || !lider || !sunucu) throw kodlu("cevrimdisi");
      clearTimeout(zamanlayici); zamanlayici = null;
      const bitis = Date.now() + 60000;
      kilit = true;
      L = {}; Z = {}; silinen = new Set(Object.keys(G).filter(no => G[no]));
      try {
        while (C.fark(L, G, silinen).length || ucus) {
          if (Date.now() > bitis || !sunucu || ui.hata) throw kodlu("yarim");
          if (ucus) await new Promise(r => setTimeout(r, 50)); else await gonder();
        }
        kopar();
        await M.signOut(auth).catch(() => {});
        kayit = null;
      } catch (e) { kilit = false; kopar(); liderBasla(); throw e; }
    }

    // Yerel sıfırlamadan önce: bekleyen kayıt, silinen senkron bilgisini geri yazmasın
    function unut() { kilit = true; clearTimeout(kaydetSayaci); clearTimeout(zamanlayici); kaydetSayaci = zamanlayici = null; kayit = null; kopar(); }

    /* ---------- olaylar ---------- */
    function dinle() {
      window.addEventListener("online", () => { deneme = 0; if (lider && acik()) baglan(); });
      window.addEventListener("offline", () => { if (lider && acik()) { kopar(); yay(); } });
      window.addEventListener("focus", () => { if (takipVar()) liderOl(true); });
      const birak = () => { if (!lider || !takip() || kilit) return; if (kaydetSayaci) kaydet(); if (zamanlayici) hemenGonder(); };
      window.addEventListener("blur", birak);
      window.addEventListener("pagehide", birak);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") return birak();
        if (!takipVar()) return;
        if (!lider) liderOl(true);
        else if (acik() && !sunucu && navigator.onLine && (!birakDinleme || gecBaglanti)) { deneme = 0; baglan(); }
      });
      // Aynı tarayıcıdaki diğer pencerenin yazdıkları
      window.addEventListener("storage", e => {
        if (e.key === ANAHTAR && !lider) {
          const ilk = !takip();
          kayit = kayitOku();
          if (kayit && ilk) { basladi = true; sonNolar = nolari(app.oku()); liderOl(false); }
          return yay();
        }
        if (lider || !takip() || !e.newValue || !["flow_cats", "flow_tasks", "flow_plan", "flow_habits", "flow_logs"].includes(e.key)) return;
        const burada = [...bekleyenSilinen];                                   // diğer pencerenin sildikleri buraya yazılmasın
        app.benimse(e.key, e.newValue);
        sonNolar = nolari(app.oku());
        bekleyenSilinen.clear(); burada.forEach(no => bekleyenSilinen.add(no));
      });
      if (kanal) kanal.onmessage = e => { if (!lider) { ui = { ...ui, ...e.data }; app.yeniDurum(ui); } };
    }
    const takipVar = () => !!(kayit && kayit.uid);

    function baslat() {
      if (!app.ayar) return yay();
      dinle();
      kayit = kayitOku();
      if (!takipVar()) return yay();
      basladi = true; sonNolar = nolari(app.oku());
      yay();
      liderOl(document.visibilityState === "visible");
    }

    return { baslat, hazirla: () => hazirla().catch(e => yay({ hata: hataMetni(e) })), giris, secimYap, cikis, buluttanSil, unut, yerelDegisti,
             yenidenDene: () => { deneme = 0; if (aday) ilkBaglanma(aday.user); else if (takip()) baglan(); else girisliBasla(); } };
  }

  // sayac: bu sayfa açıldığından beri okunan ve yazılan belge sayısı (kota ölçümü için)
  kok.FlowSync = { motor, yedekAl, yedekler, YEDEK, ANAHTAR, sayac: { okuma: 0, yazma: 0, istek: 0 } };
})(window);
