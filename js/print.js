/* Flow · PDF / yazdırma: sayfayı tahminle değil, gerçek ölçümle dizer.
   Veri: { title, range, name, summary, legend, days: [{ name, date, weekend, today,
           cards: [{ time, parent, title, note, done, mark, color }] }] }
   Klasik betik (JSX yok): window.buildPrint(kök, veri) ve window.printFonts(veri). */
(function (g) {
  "use strict";

  const MAX = 18, HEDEF = 10.5, MIN = 8, ADIM = 0.25;   // px · 10,5 px ≈ 8 punto
  const GENIS = 12;                                     // bunun altında dolu günlere geniş sütun denenir
  const UZUN_KELIME = 18;                               // bundan uzun kelime satır ortasından kırılabilir
  const KALINLIK = [400, 600, 700, 800];

  const el = (cls, txt) => { const n = document.createElement("div"); n.className = cls; if (txt != null) n.textContent = txt; return n; };
  const metin = (cls, txt) => el(cls + (String(txt).split(/\s+/).some(k => k.length > UZUN_KELIME) ? " kir" : ""), txt);

  function kart(c) {
    const k = el("ps-card" + (c.done ? " done" : "")); k.style.borderLeftColor = c.color;
    if (c.time) k.append(el("ps-time", c.time));
    if (c.parent) k.append(metin("ps-parent", c.parent));
    const t = el("ps-ttl"); t.append(el("mark", c.mark), metin("txt", c.title)); k.append(t);
    if (c.note) k.append(metin("ps-note", c.note));
    return k;
  }
  function gun(d) {
    const s = el("ps-col" + (d.weekend ? " wknd" : "") + (d.today ? " today" : ""));
    const h = el("ps-colhead"); h.append(el("ad", d.name), el("tarih", d.date));
    const b = el("ps-body"); d.cards.forEach(c => b.append(kart(c)));
    if (!d.cards.length) b.append(el("ps-empty", "—"));
    s.append(h, b); return s;
  }
  function sayfa(data, days, no, adet) {
    const p = el("ps-page"), h = el("ps-head"), sol = el("sol"), sag = el("sag"), iz = el("ps-grid"), f = el("ps-foot");
    sol.append(el("ps-title", data.title), el("ps-range", data.range));
    sag.append(el("ad", data.name), el("ozet", data.summary)); h.append(sol, sag);
    days.forEach(d => iz.append(gun(d)));
    f.append(el("a", data.legend), el("b", adet > 1 ? no + " / " + adet : "")); p.append(h, iz, f);
    return p;
  }
  const izgara = p => p.children[1];

  // Taşan, yandan kesilen ya da alt sütunlar arasında bölünen kart yoksa sığmıştır
  const sigar = iz => [...iz.children].every(s => {
    const b = s.lastChild, h = s.firstChild;
    return b.scrollHeight <= b.clientHeight && b.scrollWidth <= b.clientWidth && h.scrollWidth <= h.clientWidth &&
      [...b.children].every(k => k.getClientRects().length < 2) &&
      [...b.querySelectorAll(".txt,.ps-note,.ps-parent,.ps-time")].every(x => x.scrollWidth <= x.clientWidth);
  });
  // Sığan en büyük yazı boyu (ikili arama); hiçbiri sığmazsa 0
  function enBuyuk(iz) {
    let lo = 0, hi = Math.round((MAX - MIN) / ADIM), en = 0;
    while (lo <= hi) {
      const m = (lo + hi) >> 1, f = MIN + m * ADIM;
      iz.style.fontSize = f + "px";
      if (sigar(iz)) { en = f; lo = m + 1; } else hi = m - 1;
    }
    return en;
  }
  const yukler = iz => {
    iz.style.fontSize = "10px";
    return [...iz.children].map(s => 20 + [...s.lastChild.children].reduce((a, c) => a + c.offsetHeight + 4, 0));
  };
  // Önce eşit sütun. Yazı küçük kalıyorsa dolu günlere daha geniş alan ver,
  // çok dolu günün kartlarını kendi içinde alt sütunlara böl.
  function diz(iz) {
    const gunler = [...iz.children], n = gunler.length;
    const kur = o => {
      iz.style.gridTemplateColumns = o.map(x => `minmax(0,${x.w.toFixed(3)}fr)`).join(" ");
      gunler.forEach((s, i) => { s.lastChild.style.columnCount = o[i].c; });
    };
    const esit = gunler.map(() => ({ w: 1, c: 1 }));
    kur(esit);
    let en = { f: enBuyuk(iz), o: esit };
    if (en.f < GENIS) {
      const y = yukler(iz), enCok = Math.max(...y), ort = y.reduce((a, b) => a + b, 0) / n, aday = [];
      [0.35, 0.5, 0.7].forEach(us => aday.push(y.map(v => ({ w: Math.max(0.6, Math.pow(v / ort, us)), c: 1 }))));
      [2, 3, 4, 5].forEach(k => aday.push(y.map(v => { const c = Math.max(1, Math.round(v / enCok * k)); return { w: Math.max(0.6, c), c }; })));
      aday.forEach(o => { kur(o); const f = enBuyuk(iz); if (f >= en.f + 0.5) en = { f, o }; });
    }
    kur(en.o); iz.style.fontSize = (en.f || MIN) + "px";
    return en.f;
  }
  // Punto diğer sayfaya uyup küçüldüyse boş kalan alt sütunları kaldır, kartlar genişlesin
  const bosSutunAt = iz => [...iz.children].forEach(s => {
    const b = s.lastChild;
    for (let c = +b.style.columnCount; c > 1; c--) {
      b.style.columnCount = c - 1;
      if (!sigar(iz)) { b.style.columnCount = c; break; }
    }
  });
  function bolmeler(n, k, bas = 0) {               // n günü sırayı bozmadan k sayfaya böl
    if (k === 1) return [[[bas, n]]];
    const r = [];
    for (let i = bas + 1; i <= n - k + 1; i++) bolmeler(n, k - 1, i).forEach(x => r.push([[bas, i], ...x]));
    return r;
  }

  g.buildPrint = function (root, data) {
    const gunler = data.days, n = gunler.length;
    const olustur = b => {
      const ps = b.map(([x, y], i) => sayfa(data, gunler.slice(x, y), i + 1, b.length));
      root.classList.remove("ps-akis"); root.replaceChildren(...ps);
      return ps;
    };
    // Yazı tipi henüz inmediyse ölçüm de baskı da aynı yedek yazı tipiyle yapılır
    root.classList.toggle("ps-yedek", !fontHazir(data));

    let ps = olustur([[0, n]]);
    const y = yukler(izgara(ps[0]));
    let en = { f: diz(izgara(ps[0])), ps };
    // Tek sayfada okunmuyorsa günleri yükü dengeli biçimde sayfalara böl
    const yuk = b => Math.max(...b.map(([p, q]) => y.slice(p, q).reduce((a, c) => a + c, 0)));
    const dolu = ([p, q]) => gunler.slice(p, q).some(d => d.cards.length);
    for (let k = 2; k <= n && en.f < HEDEF; k++) {
      const b = bolmeler(n, k).filter(x => x.every(dolu)).sort((p, q) => yuk(p) - yuk(q))[0];
      if (!b) break;                               // yalnızca boş günlerden oluşan sayfa çıkmasın
      ps = olustur(b);
      const f = Math.min(...ps.map(p => diz(izgara(p))));
      if (f > en.f) en = { f, ps };
    }
    root.replaceChildren(...en.ps);
    // Bütün sayfalar aynı punto; ortak punto bir sayfada satır kaydırırsa biraz daha küçült
    const uygula = f => en.ps.forEach(p => { izgara(p).style.fontSize = f + "px"; });
    uygula(en.f || MIN);
    while (en.f && !en.ps.every(p => sigar(izgara(p)))) { en.f = en.f > MIN ? en.f - ADIM : 0; uygula(en.f || MIN); }
    if (en.f) en.ps.forEach(p => bosSutunAt(izgara(p)));
    root.classList.toggle("ps-akis", !en.f);       // hiçbir düzen sığmazsa kırpma, sayfalara akıt
    return { font: en.f, pages: en.ps.length };
  };

  /* ---- Inter hazır mı? Türkçe harfler ayrı dosyada olduğu için basılacak metinle sorulur ---- */
  const yazi = data => [...new Set(JSON.stringify(data))].join("");
  function fontHazir(data) {
    const t = yazi(data);
    try { return KALINLIK.every(k => document.fonts.check(k + " 12px Inter", t)); } catch (e) { return true; }
  }
  // Hazırsa null; değilse yüklenince (en geç `sure` ms sonra) biten bir söz döner
  g.printFonts = function (data, sure = 3000) {
    if (fontHazir(data)) return null;
    const t = yazi(data);
    return Promise.race([
      Promise.all(KALINLIK.map(k => document.fonts.load(k + " 12px Inter", t))).catch(() => {}),
      new Promise(ok => setTimeout(ok, sure)),
    ]);
  };
})(typeof window !== "undefined" ? window : globalThis);
