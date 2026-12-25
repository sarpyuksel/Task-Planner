/* Flow · Gelişim sayfasının saf hesapları.
   Klasik betik (JSX yok): tarayıcıda window.FlowStats, Node'da require() ile kullanılır.
   Bütün tarihler yerel saatle "YYYY-AA-GG" anahtarı olarak işlenir; hafta pazartesi başlar. */
(function (kok) {
  "use strict";

  const pad = n => String(n).padStart(2, "0");
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const tarih = k => { const [y, m, g] = k.split("-").map(Number); return new Date(y, m - 1, g); };
  const gunEkle = (k, n) => { const d = tarih(k); d.setDate(d.getDate() + n); return iso(d); };
  const haftaGunu = k => (tarih(k).getDay() + 6) % 7;                 // 0 = pazartesi
  const pazartesi = k => gunEkle(k, -haftaGunu(k));
  const yuzde = (a, b) => b ? Math.round(a / b * 100) : null;

  const dakika = s => { const m = /^\s*(\d{1,2}):(\d{2})/.exec(s || ""); return m ? (+m[1]) * 60 + (+m[2]) : null; };
  function durationOf(time) {
    if (!time || !time.includes("-")) return 0;
    const [a, b] = time.split("-").map(dakika);
    if (a == null || b == null) return 0;
    return b >= a ? b - a : b + 24 * 60 - a;                          // gece yarısını geçen aralık
  }

  // Plan satırlarını görevlere bağlar; görevi ya da adımı silinmiş satırlar sayılmaz
  function satirlar(plan, tasks, kategori) {
    const harita = new Map((tasks || []).map(t => [t.id, t]));
    const out = [];
    Object.keys(plan || {}).sort().forEach(key => (plan[key] || []).forEach(i => {
      const task = harita.get(i.taskId);
      if (!task) return;
      const sub = i.subTaskId ? (task.subTasks || []).find(s => s.id === i.subTaskId) : null;
      if (i.subTaskId && !sub) return;
      if (kategori && kategori !== "Hepsi" && task.category !== kategori) return;
      const durum = i.status || (sub || task).status;
      out.push({ key, task, bitti: durum === "Done", dakika: durationOf(i.time) });
    }));
    return out;
  }

  // Görevin bittiği gün: completedAt, yoksa biten plan satırlarının sonuncusu, yoksa bilinmiyor (null)
  function bitisGunu(task, plan, bugun) {
    if (task.status !== "Done") return null;
    if (task.completedAt) return iso(new Date(task.completedAt));
    let son = null;
    Object.keys(plan || {}).forEach(key => {
      if (key > bugun || (son && key <= son)) return;
      if ((plan[key] || []).some(i => i.taskId === task.id && i.status === "Done")) son = key;
    });
    return son;
  }

  // Seçilen aralık: içinde bulunulan haftanın sonuna kadar 4 / 12 hafta ya da tümü
  function aralikHesapla(aralik, bugun, anahtarlar) {
    const buHafta = pazartesi(bugun), son = gunEkle(buHafta, 6);
    if (aralik !== "tumu") return { bas: gunEkle(buHafta, -7 * (aralik - 1)), son };
    const ilk = (anahtarlar || []).filter(Boolean).sort()[0];
    return { bas: ilk && ilk < buHafta ? pazartesi(ilk) : buHafta, son };
  }

  function hazirla({ tasks = [], plan = {}, bugun, aralik = 4, kategori = "Hepsi" }) {
    const hepsi = satirlar(plan, tasks, kategori);
    const gorevler = tasks.filter(t => kategori === "Hepsi" || t.category === kategori);
    const bitisler = gorevler.filter(t => t.status === "Done").map(t => bitisGunu(t, plan, bugun));
    const sinir = aralikHesapla(aralik, bugun, [...hepsi.map(s => s.key), ...bitisler]);
    const secili = hepsi.filter(s => s.key >= sinir.bas && s.key <= sinir.son);
    return { hepsi, secili, gorevler, bitisler, sinir };
  }

  function ozet(g) {
    const { hepsi, secili, gorevler, bitisler, sinir } = hazirla(g);
    const oran = (bas, son) => {
      const s = hepsi.filter(x => x.key >= bas && x.key <= son);
      return { toplam: s.length, biten: s.filter(x => x.bitti).length, oran: yuzde(s.filter(x => x.bitti).length, s.length) };
    };
    const buHafta = pazartesi(g.bugun);
    const simdi = oran(buHafta, g.bugun);                                           // gelecek günler orana girmez
    const gecen = oran(gunEkle(buHafta, -7), gunEkle(g.bugun, -7));                 // geçen hafta, aynı güne kadar
    return {
      buHafta: simdi,
      gecenHafta: gecen,
      fark: simdi.oran == null || gecen.oran == null ? null : simdi.oran - gecen.oran,
      tamamlananDakika: secili.filter(s => s.bitti).reduce((a, s) => a + s.dakika, 0),
      bitenGorev: bitisler.filter(k => k && k >= sinir.bas && k <= sinir.son).length,
      tarihiBilinmeyen: bitisler.filter(k => !k).length,
      geciken: gorevler.filter(t => t.status !== "Done" && t.due && t.due < g.bugun).length,
    };
  }

  function haftalik(g) {
    const { secili, sinir } = hazirla(g);
    const haftalar = [];
    for (let bas = sinir.bas; bas <= sinir.son; bas = gunEkle(bas, 7)) {
      const s = secili.filter(x => pazartesi(x.key) === bas);
      const gecmis = s.filter(x => x.key <= g.bugun);
      haftalar.push({
        bas,
        planlanan: s.length,
        biten: s.filter(x => x.bitti).length,
        oran: yuzde(gecmis.filter(x => x.bitti).length, gecmis.length),
      });
    }
    return haftalar;
  }

  function kategoriDagilimi(g) {
    const { secili } = hazirla(g);
    const m = new Map();
    secili.forEach(s => {
      const k = m.get(s.task.category) || { ad: s.task.category, planlananDakika: 0, bitenDakika: 0, planlananAdet: 0, bitenAdet: 0 };
      k.planlananAdet++; k.planlananDakika += s.dakika;
      if (s.bitti) { k.bitenAdet++; k.bitenDakika += s.dakika; }
      m.set(s.task.category, k);
    });
    return [...m.values()].sort((a, b) => b.planlananDakika - a.planlananDakika || b.planlananAdet - a.planlananAdet);
  }

  // Aralıktaki her gün (bugüne kadar) için biten satır sayısı
  function gunluk(g) {
    const { secili, sinir } = hazirla(g);
    const sayi = {};
    secili.forEach(s => { if (s.bitti) sayi[s.key] = (sayi[s.key] || 0) + 1; });
    const gunler = [];
    for (let k = sinir.bas; k <= g.bugun; k = gunEkle(k, 1)) gunler.push({ key: k, sayi: sayi[k] || 0 });
    return gunler;
  }

  function seri(kayit, bugun) {
    let n = 0, k = kayit[bugun] === "done" ? bugun : gunEkle(bugun, -1);
    while (kayit[k] === "done") { n++; k = gunEkle(k, -1); }
    return n;
  }

  // Başarı oranı = "done" gün / (aralık başı ya da ilk kayıt .. bugün). İşaretlenmemiş bugün sayılmaz.
  function aliskanliklar({ habits = [], logs = {}, bugun, aralik = 4 }) {
    return habits.map(h => {
      const kayit = logs[h.id] || {};
      const ilk = Object.keys(kayit).filter(k => k <= bugun).sort()[0];
      let bas = ilk || null;
      if (ilk && aralik !== "tumu") {
        const sinir = aralikHesapla(aralik, bugun).bas;
        if (sinir > bas) bas = sinir;
      }
      let gun = 0, basari = 0;
      for (let k = bas; k && k <= bugun; k = gunEkle(k, 1)) {
        if (k === bugun && !kayit[k]) continue;
        gun++;
        if (kayit[k] === "done") basari++;
      }
      return { id: h.id, title: h.title, gun, basari, oran: yuzde(basari, gun), seri: seri(kayit, bugun) };
    });
  }

  const api = { iso, tarih, gunEkle, pazartesi, haftaGunu, durationOf, satirlar, bitisGunu, aralikHesapla,
                ozet, haftalik, kategoriDagilimi, gunluk, seri, aliskanliklar };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else kok.FlowStats = api;
})(typeof window !== "undefined" ? window : this);
