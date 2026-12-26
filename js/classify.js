/* Flow · Cihaz içi kategori önerisi (anahtarsız, çevrimdışı).
   Kendi görevlerinden (başlık + adım başlıkları), kategori adlarından ve açıklamalarından öğrenir.
   Sözcükler ve karakter n-gramları TF-IDF ile ağırlıklandırılır; Türkçe ekler böylece kısmen eşleşir.
   Klasik betik: tarayıcıda window.FlowClassify, Node'da require(). */
(function (kok) {
  "use strict";

  const DURAK = new Set(["ve", "ile", "icin", "bir", "bu", "su", "da", "de", "ya", "veya", "en", "cok", "yap", "yapilacak", "yeni"]);
  const SADE = { "ç": "c", "ğ": "g", "ı": "i", "ö": "o", "ş": "s", "ü": "u", "â": "a", "î": "i", "û": "u" };

  // Önce Türkçe kuralla küçült (İ→i, I→ı), sonra aksanları sadeleştir: "IŞIK", "ışık", "isik" aynı olur
  const sadelestir = s => String(s || "").toLocaleLowerCase("tr-TR").replace(/[çğıöşüâîû]/g, c => SADE[c]);
  const sozcukler = s => sadelestir(s).split(/[^a-z0-9]+/).filter(w => w.length > 1 && !DURAK.has(w) && !/^\d+$/.test(w));

  function ozellikler(metin) {
    const f = new Map();
    const ekle = (k, a) => f.set(k, (f.get(k) || 0) + a);
    sozcukler(metin).forEach(w => {
      ekle("s:" + w, 2);
      const d = "_" + w;                                   // baş sınırı: Türkçede kök baştadır
      for (let n = 4; n <= 6; n++)
        for (let i = 0; i + n <= d.length; i++) ekle(d.slice(i, i + n), i === 0 ? 1 : 0.3);
      if (w.length === 3) ekle(d, 1);
    });
    return f;
  }

  const gorevMetni = t => [t.title, ...(t.subTasks || []).map(s => s.title)].join(" ");

  function vektor(f, idf, varsayilan) {
    const v = new Map();
    let toplam = 0;
    f.forEach((n, k) => {
      const a = (1 + Math.log(1 + n)) * (idf.get(k) || varsayilan);
      v.set(k, a); toplam += a * a;
    });
    const boy = Math.sqrt(toplam) || 1;
    v.forEach((a, k) => v.set(k, a / boy));
    return v;
  }
  const benzerlik = (a, b) => {
    if (a.size > b.size) [a, b] = [b, a];
    let t = 0;
    a.forEach((x, k) => { const y = b.get(k); if (y) t += x * y; });
    return t;
  };

  function egit(tasks, cats) {
    const belgeler = [];
    const adlar = new Set((cats || []).map(c => c.name));
    (tasks || []).forEach(t => { if (adlar.has(t.category)) belgeler.push({ id: t.id, cat: t.category, f: ozellikler(gorevMetni(t)) }); });
    (cats || []).forEach(c => {
      belgeler.push({ id: null, cat: c.name, f: ozellikler(c.name) });
      if (c.desc) c.desc.split(/[,;\n]+/).forEach(p => { if (p.trim()) belgeler.push({ id: null, cat: c.name, f: ozellikler(p) }); });
    });
    const df = new Map();
    belgeler.forEach(b => b.f.forEach((_, k) => df.set(k, (df.get(k) || 0) + 1)));
    const idf = new Map();
    df.forEach((n, k) => idf.set(k, Math.log((belgeler.length + 1) / (n + 0.5)) + 0.2));
    const enNadir = Math.log((belgeler.length + 1) / 0.5) + 0.2;
    belgeler.forEach(b => { b.v = vektor(b.f, idf, enNadir); });
    return { belgeler, idf, enNadir, cats: cats || [] };
  }

  const ESIK = 0.13;        // bunun altında benzerlik "bilmiyorum" demektir
  const FARK = 1.25;        // birinci, ikinciden en az bu kat güçlü olmalı

  // Emin değilse null döner. `haricId`: görevin kendisi eğitimden çıkarılır.
  function oner(model, gorev, haricId) {
    const f = ozellikler(typeof gorev === "string" ? gorev : gorevMetni(gorev));
    if (!f.size) return null;
    const q = vektor(f, model.idf, model.enNadir);
    const puan = new Map();
    model.belgeler.forEach(b => {
      if (haricId && b.id === haricId) return;
      const s = benzerlik(q, b.v);
      if (s <= 0) return;
      const l = puan.get(b.cat) || [];
      l.push(s); puan.set(b.cat, l);
    });
    const sirali = [...puan].map(([cat, l]) => {
      l.sort((a, b) => b - a);
      return { cat, s: l[0] + 0.35 * (l[1] || 0) + 0.15 * (l[2] || 0) };    // en yakın üç örnek
    }).sort((a, b) => b.s - a.s);
    if (!sirali.length) return null;
    const [ilk, iki] = sirali;
    const ikinci = iki ? iki.s : 0;
    if (ilk.s < ESIK || (ikinci && ilk.s / ikinci < FARK)) return null;
    const pay = ilk.s / (ilk.s + ikinci);
    const guven = ilk.s >= 0.4 && pay >= 0.7 ? "yüksek" : ilk.s >= 0.22 && pay >= 0.6 ? "orta" : "düşük";
    return { kategori: ilk.cat, guven, puan: ilk.s };
  }

  const api = { sadelestir, sozcukler, ozellikler, egit, oner };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else kok.FlowClassify = api;
})(typeof window !== "undefined" ? window : this);
