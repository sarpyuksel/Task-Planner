/* Flow · Senkronun saf hesapları (ağ yok, DOM yok).
   Klasik betik: tarayıcıda window.FlowSyncCore, Node'da require() ile kullanılır.

   Kavramlar
   - belge : bir kaydın düz hâli, { "alan": değer, "adimlar|s1|title": değer, "gunler|2026-01-05": "done" }
   - L     : bu cihazdaki belgeler
   - G     : gölge; bulutla en son anlaşılan hâl. Silinmiş kayıt null olarak durur.
   - Z     : bu cihazda değişip henüz gönderilmemiş alanların zamanı { belgeNo: { yol: ms } }
   - silinen : bu cihazda bilerek silinen, buluta henüz yazılmamış kayıtlar
   Gönderilecek değişiklik her zaman L ile G'nin farkıdır; ayrıca kuyruk tutulmaz. */
(function (kok) {
  "use strict";

  const VARSAYILAN_ALISKANLIK = { id: "habit_1", title: "Su iç (2.5 L)" };
  const TUR = { gorev: "g_", plan: "p_", kategori: "k_", aliskanlik: "a_" };
  const TURETILEN = new Set(["isTotallyDone", "isCompleted", "subTasks"]);   // saklanmaz, hesaplanır
  const kucuk = s => String(s || "").toLocaleLowerCase("tr-TR");
  const kod = id => encodeURIComponent(String(id));
  const belgeNo = (tur, id) => TUR[tur] + kod(id);
  const basit = v => v === null || ["string", "number", "boolean"].includes(typeof v);
  const nesne = v => !!v && typeof v === "object" && !Array.isArray(v);
  const esit = (a, b) => {
    if (a === b) return true;
    if (!a || !b) return false;
    const k = Object.keys(a);
    return k.length === Object.keys(b).length && k.every(x => a[x] === b[x]);
  };

  /* ---------------- sıra: dizideki yer, araya girilebilen bir sayıyla saklanır ---------------- */
  // ogeler: [{ no, sira }] istenen dizilişte; yeri değişmeyenlerin sayısı korunur (en az yazma)
  function siralar(ogeler) {
    const once = (a, b) => a.sira < b.sira || (a.sira === b.sira && a.no < b.no);
    const bilinen = ogeler.map((o, i) => ({ ...o, i })).filter(o => Number.isFinite(o.sira));
    // En uzun artan alt dizi (O(n log n))
    const uc = [], onceki = new Map();
    bilinen.forEach(o => {
      let a = 0, b = uc.length;
      while (a < b) { const m = (a + b) >> 1; if (once(uc[m], o)) a = m + 1; else b = m; }
      onceki.set(o, a ? uc[a - 1] : null);
      uc[a] = o;
    });
    const sonuc = new Array(ogeler.length).fill(null);
    for (let o = uc[uc.length - 1]; o; o = onceki.get(o)) sonuc[o.i] = o.sira;
    for (let i = 0; i < sonuc.length; i++) {
      if (sonuc[i] !== null) continue;
      let j = i; while (j < sonuc.length && sonuc[j] === null) j++;
      const n = j - i, alt = i ? sonuc[i - 1] : null, ust = j < sonuc.length ? sonuc[j] : null;
      for (let k = 0; k < n; k++) {
        sonuc[i + k] = alt === null && ust === null ? k + 1
          : alt === null ? ust - n + k
          : ust === null ? alt + k + 1
          : alt + (ust - alt) * (k + 1) / (n + 1);
      }
      const ilk = alt === null || sonuc[i] > alt, son = ust === null || sonuc[j - 1] < ust;
      const aralik = alt === null || ust === null || (ust - alt) / (n + 1) > 1e-7;
      if (!ilk || !son || !aralik) return ogeler.map((_, k) => k + 1);          // araya yer kalmadı: baştan numarala
      i = j - 1;
    }
    return sonuc;
  }

  /* ---------------- uygulama verisi <-> belgeler ---------------- */
  // Aynı kimliği taşıyan kayıtlar tek belgede birbirini ezmesin
  function kimlikDuzelt(d, uid) {
    let degisti = false;
    const tekil = (on, gorulen) => o => {
      if (o.id != null && o.id !== "" && !gorulen.has(String(o.id))) { gorulen.add(String(o.id)); return o; }
      degisti = true;
      const y = { ...o, id: uid(on) }; gorulen.add(y.id); return y;
    };
    const katGor = new Set(d.cats.map(c => c.id).filter(Boolean));
    const kats = d.cats.map(c => {
      if (c.id) return c;
      degisti = true;
      let id = "kat_" + kucuk(c.name).slice(0, 80);                            // iki cihazda aynı ad aynı kimliği alır
      if (katGor.has(id)) id = uid("kat");
      katGor.add(id);
      return { ...c, id };
    });
    const satirGor = new Set(), satirTekil = tekil("wp", satirGor);
    const sonuc = {
      ...d,
      cats: kats.map(tekil("kat", new Set())),
      tasks: d.tasks.map(tekil("task", new Set())),
      habits: d.habits.map(tekil("habit", new Set())),
      plan: Object.fromEntries(Object.keys(d.plan).sort().map(k => [k, (d.plan[k] || []).map(satirTekil)])),
    };
    return degisti ? sonuc : d;
  }

  const duzAlanlar = (o, atla) => {
    const b = {};
    Object.keys(o).forEach(k => { if (!TURETILEN.has(k) && !(atla && atla.has(k)) && !k.includes("|") && o[k] !== undefined && basit(o[k])) b[k] = o[k]; });
    return b;
  };
  const AYRILMIS = new Set(["tur", "tarih", "sira", "adimlar", "gunler", "guncel", "silindi", "z", "cihaz"]);

  function belgele(d, eski = {}) {
    const out = {};
    const ekle = (tur, liste, ek, ayniYer) => {
      const nolar = liste.map(o => belgeNo(tur, o.id));
      const sira = siralar(nolar.map(no => ({ no, sira: eski[no] && (!ayniYer || ayniYer(eski[no])) ? eski[no].sira : undefined })));
      liste.forEach((o, i) => {
        const e = eski[nolar[i]];
        const b = { ...duzAlanlar(o, AYRILMIS), tur, id: String(o.id), sira: sira[i], ...(ek ? ek(o, e || {}) : {}) };
        out[nolar[i]] = esit(b, e) ? e : b;                                    // değişmeyen belgenin kendisi kalır
      });
    };
    ekle("kategori", d.cats);
    ekle("gorev", d.tasks, (t, e) => {
      const adim = {}, subs = t.subTasks || [];
      const sira = siralar(subs.map(s => ({ no: kod(s.id), sira: e[`adimlar|${kod(s.id)}|sira`] })));
      subs.forEach((s, i) => {
        const on = `adimlar|${kod(s.id)}|`, a = duzAlanlar(s, AYRILMIS);
        delete a.id;
        Object.keys(a).forEach(k => { adim[on + k] = a[k]; });
        adim[on + "sira"] = sira[i];
      });
      return adim;
    });
    ekle("aliskanlik", d.habits, h => {
      const g = {}, kayit = d.logs[h.id] || {};
      Object.keys(kayit).forEach(k => { if (basit(kayit[k])) g["gunler|" + kod(k)] = kayit[k]; });
      return g;
    });
    Object.keys(d.plan).forEach(tarih => ekle("plan", d.plan[tarih] || [], () => ({ tarih }), e => e.tarih === tarih));
    return out;
  }

  const kayitSirasi = (a, b) => a[1].sira - b[1].sira || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);

  // onceki: ekrandaki veri; değişmeyen kayıtların nesnesi aynen kullanılır, saklanamayan iç alanlar korunur
  function durumla(L, onceki, normalizeTask, degisen) {
    const eskiOge = new Map();
    if (onceki) {
      onceki.cats.forEach(o => eskiOge.set(belgeNo("kategori", o.id), o));
      onceki.tasks.forEach(o => eskiOge.set(belgeNo("gorev", o.id), o));
      onceki.habits.forEach(o => eskiOge.set(belgeNo("aliskanlik", o.id), o));
      Object.values(onceki.plan).forEach(v => (v || []).forEach(o => eskiOge.set(belgeNo("plan", o.id), o)));
    }
    const gruplar = { kategori: [], gorev: [], aliskanlik: [], plan: [] };
    Object.entries(L).forEach(e => { if (gruplar[e[1].tur]) gruplar[e[1].tur].push(e); });
    const oge = ([no, b]) => {
      const e = eskiOge.get(no);
      if (e && degisen && !degisen.has(no)) return e;
      const o = {};
      if (e) Object.keys(e).forEach(k => { if (!basit(e[k]) && e[k] !== undefined && !TURETILEN.has(k)) o[k] = e[k]; });
      Object.keys(b).forEach(k => { if (!k.includes("|") && !AYRILMIS.has(k)) o[k] = b[k]; });
      return o;
    };
    const altlar = (b, on) => Object.keys(b).filter(k => k.startsWith(on)).map(k => k.slice(on.length));
    const tasks = gruplar.gorev.sort(kayitSirasi).map(([no, b]) => {
      const e = eskiOge.get(no);
      if (e && degisen && !degisen.has(no)) return e;
      const adimlar = {};
      altlar(b, "adimlar|").forEach(y => {
        const [id, alan] = y.split("|");
        (adimlar[id] = adimlar[id] || { id: decodeURIComponent(id) })[alan] = b["adimlar|" + y];
      });
      const subTasks = Object.entries(adimlar).filter(a => Number.isFinite(a[1].sira)).sort(kayitSirasi)
        .map(([, { sira, ...s }]) => s);
      const t = { ...oge([no, b]), subTasks };
      return normalizeTask ? normalizeTask(t) : t;
    });
    const logs = onceki ? { ...onceki.logs } : {};
    if (onceki) onceki.habits.forEach(h => { if (!L[belgeNo("aliskanlik", h.id)]) delete logs[h.id]; });
    const habits = gruplar.aliskanlik.sort(kayitSirasi).map(e => {
      const h = oge(e);
      if (!degisen || degisen.has(e[0])) {
        const g = {};
        altlar(e[1], "gunler|").forEach(k => { g[decodeURIComponent(k)] = e[1]["gunler|" + k]; });
        if (Object.keys(g).length || logs[h.id]) logs[h.id] = g;
      }
      return h;
    });
    const plan = {};
    gruplar.plan.sort(kayitSirasi).forEach(e => { (plan[e[1].tarih] = plan[e[1].tarih] || []).push(oge(e)); });
    return { cats: gruplar.kategori.sort(kayitSirasi).map(oge), tasks, plan, habits, logs };
  }

  /* ---------------- yerel değişiklik ---------------- */
  // Bir önceki L ile yenisini karşılaştırır; değişen alanların zamanını ve silinenleri işler
  function yerelIsle(onceki, yeni, Z, silinen, simdi) {
    const yollar = [];
    const yaz = (no, y) => { (Z[no] = Z[no] || {})[y] = simdi; yollar.push(y); };
    Object.keys(yeni).forEach(no => {
      const a = onceki[no], b = yeni[no];
      if (a === b) return;
      silinen.delete(no);
      new Set([...Object.keys(a || {}), ...Object.keys(b)]).forEach(y => { if (!a || a[y] !== b[y]) yaz(no, y); });
    });
    Object.keys(onceki).forEach(no => {
      if (yeni[no]) return;
      silinen.add(no); delete Z[no]; yollar.push("silindi");
    });
    return yollar;
  }

  /* ---------------- buluttan gelenleri birleştirme ---------------- */
  // gelenler: [{ no, silindi, belge, z, benim }]. Değişen kayıt numaralarını döndürür; L, G, Z, silinen yerinde güncellenir.
  function birlestir({ L, G, Z, silinen }, gelenler, simdi) {
    const degisen = new Set();
    const adlar = new Map();                                                   // bulutta adı değişen ya da silinen kategoriler
    gelenler.forEach(({ no, silindi, belge: R, z = {}, benim }) => {
      const l = L[no], g = G[no];
      if (silindi) {
        G[no] = null;
        silinen.delete(no);
        if (!l || g === null || benim) return;                                 // bu cihazda geri alınmış silme: yeniden yazılacak
        if (l.tur === "kategori") adlar.set(l.name, null);
        delete L[no]; delete Z[no]; degisen.add(no);
        return;
      }
      G[no] = R;
      if (silinen.has(no)) return;                                             // silme her zaman düzenlemeyi yener
      if (!l) { L[no] = R; degisen.add(no); return; }
      const s = g || {}, zy = Z[no] || {}, y = {};
      // Karşı tarafta silinen alt adım, buradaki eski düzenlemeyle geri gelmesin
      const adimSilindi = yol => {
        if (!yol.startsWith("adimlar|")) return false;
        const sira = yol.slice(0, yol.lastIndexOf("|")) + "|sira";
        return s[sira] !== undefined && R[sira] === undefined;
      };
      new Set([...Object.keys(l), ...Object.keys(R)]).forEach(yol => {
        const lv = l[yol], rv = R[yol], sv = s[yol];
        let v;
        if (adimSilindi(yol)) v = rv;
        else if (lv === sv) v = rv;                                            // burada değişmemiş
        else if (rv === sv || rv === lv) v = lv;                               // yalnızca burada değişmiş ya da aynı değer
        else v = (zy[yol] || 0) > (z[yol] || 0) ? lv : rv;                     // ikisinde de değişmiş: son yazılan
        if (v !== undefined) y[yol] = v;
        if (v === rv) delete zy[yol];
      });
      if (l.tur === "kategori" && l.name !== y.name) adlar.set(l.name, y.name);
      if (Z[no] && !Object.keys(Z[no]).length) delete Z[no];
      if (esit(y, R)) { if (!esit(y, l)) degisen.add(no); L[no] = R; }
      else if (!esit(y, l)) { L[no] = y; degisen.add(no); }
    });
    kategoriOnar({ L, Z, silinen }, adlar, degisen, simdi);
    return degisen;
  }

  // Aynı adlı iki kategori teke iner; adı değişen/silinen kategoride kalan görevler doğru ada geçer
  function kategoriOnar({ L, Z, silinen }, adlar, degisen, simdi) {
    const kats = Object.entries(L).filter(e => e[1].tur === "kategori").sort((a, b) => a[0] < b[0] ? -1 : 1);
    const ilk = new Map();
    kats.forEach(([no, k]) => {
      const a = kucuk(k.name);
      if (!ilk.has(a)) return ilk.set(a, k);
      if (k.name !== ilk.get(a).name) adlar.set(k.name, ilk.get(a).name);
      delete L[no]; delete Z[no]; silinen.add(no); degisen.add(no);
    });
    if (!adlar.size) return;
    const canli = new Set([...ilk.values()].map(k => k.name));
    const yedek = [...ilk.values()].sort((a, b) => a.sira - b.sira)[0];
    Object.entries(L).forEach(([no, t]) => {
      if (t.tur !== "gorev" || !adlar.has(t.category) || canli.has(t.category)) return;
      const ad = canli.has(adlar.get(t.category)) ? adlar.get(t.category) : yedek && yedek.name;
      if (!ad) return;
      L[no] = { ...t, category: ad };
      (Z[no] = Z[no] || {}).category = simdi;
      degisen.add(no);
    });
  }

  /* ---------------- gönderilecekler ---------------- */
  function fark(L, G, silinen) {
    const is = [];
    Object.keys(L).forEach(no => {
      const l = L[no], g = G[no];
      if (l === g) return;
      if (!g) return is.push({ no, tip: "yeni", yol: l });
      const yol = {};
      new Set([...Object.keys(l), ...Object.keys(g)]).forEach(y => { if (l[y] !== g[y]) yol[y] = l[y]; });
      if (Object.keys(yol).length) is.push({ no, tip: "yama", yol });
    });
    silinen.forEach(no => { if (G[no]) is.push({ no, tip: "sil" }); });
    // Kategori adı/silmesi en sona: karşı taraf önce görevlerin yeni kategorisini görsün
    const agirlik = x => x.no.startsWith(TUR.kategori) && x.tip !== "yeni" ? 1 : 0;
    return is.sort((a, b) => agirlik(a) - agirlik(b));
  }

  // Sunucu yazmayı kabul etti: gölge gönderilen değere gelir
  function onayla({ L, G, Z, silinen }, isler) {
    isler.forEach(({ no, tip, yol }) => {
      if (tip === "sil") { G[no] = null; silinen.delete(no); return; }
      const y = { ...(tip === "yama" ? G[no] : {}) };
      Object.keys(yol).forEach(k => {
        if (yol[k] === undefined) delete y[k]; else y[k] = yol[k];
        if (Z[no] && L[no] && L[no][k] === yol[k]) delete Z[no][k];
      });
      if (Z[no] && !Object.keys(Z[no]).length) delete Z[no];
      G[no] = L[no] && esit(L[no], y) ? L[no] : y;
    });
  }

  /* ---------------- buluttaki biçim ---------------- */
  const icIce = (yol, deger) => {                                              // düz yollar -> iç içe nesne
    const o = {};
    Object.keys(yol).forEach(k => {
      const p = k.split("|"); let n = o;
      p.slice(0, -1).forEach(x => { n = n[x] = n[x] || {}; });
      n[p[p.length - 1]] = deger(yol[k], k);
    });
    return o;
  };
  function duzle(v) {                                                          // buluttaki belge -> { belge, z, silindi }
    const b = {};
    Object.keys(v).forEach(k => {
      if (["guncel", "z", "silindi", "cihaz"].includes(k)) return;
      if (basit(v[k])) b[k] = v[k];
      else if (k === "gunler" && nesne(v[k])) Object.keys(v[k]).forEach(g => { b["gunler|" + g] = v[k][g]; });
      else if (k === "adimlar" && nesne(v[k])) Object.keys(v[k]).forEach(a => {
        if (nesne(v[k][a])) Object.keys(v[k][a]).forEach(x => { b[`adimlar|${a}|${x}`] = v[k][a][x]; });
      });
    });
    return { belge: b, z: nesne(v.z) ? v.z : {}, silindi: v.silindi === true, cihaz: v.cihaz };
  }

  /* ---------------- ilk bağlanma ---------------- */
  const planBos = p => !Object.values(p).some(v => (v || []).length);
  const kayitVar = l => Object.values(l || {}).some(x => x && Object.keys(x).length);
  const katAyni = (c, v) => c.name === v.name && c.color === v.color && c.text === v.text && !c.desc;
  const aliskanlikVarsayilan = h => h.id === VARSAYILAN_ALISKANLIK.id && h.title === VARSAYILAN_ALISKANLIK.title;

  // Yalnızca ilk açılışta gelen kategoriler ve alışkanlık varsa cihaz "boş"tur
  function bosMu(d, varsayilanKats) {
    return !d.tasks.length && planBos(d.plan) && !kayitVar(d.logs) &&
      d.habits.every(aliskanlikVarsayilan) &&
      d.cats.every(c => varsayilanKats.some(v => katAyni(c, v)));
  }
  // Birleştirirken dokunulmamış varsayılanlar buluta taşınmaz
  function varsayilanlariAyikla(d, varsayilanKats) {
    const kullanilan = new Set(d.tasks.map(t => t.category));
    return {
      ...d,
      cats: d.cats.filter(c => kullanilan.has(c.name) || !varsayilanKats.some(v => katAyni(c, v))),
      habits: d.habits.filter(h => !aliskanlikVarsayilan(h) || kayitVar({ x: d.logs[h.id] })),
    };
  }

  const api = { TUR, belgeNo, siralar, kimlikDuzelt, belgele, durumla, yerelIsle, birlestir, fark, onayla, icIce, duzle,
                bosMu, varsayilanlariAyikla, esit };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else kok.FlowSyncCore = api;
})(typeof window !== "undefined" ? window : this);
