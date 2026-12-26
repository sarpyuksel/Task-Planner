// PDF çıktısı: gerçek PDF üretilir; sayfa sayısı, punto ve kırpılan kart denetlenir
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { ortam, sayfaAc, oku, gun, gorev, satir } = require("./ortak");

const EKRAN = path.join(__dirname, "..", "ekran");
let o;
test.before(async () => { o = await ortam(); fs.mkdirSync(EKRAN, { recursive: true }); });
test.after(async () => { await o.kapat(); });

const BASLIK = ["Algoritma ödevi", "Vize sınavına çalış", "Portfolyo sitesinin giriş sayfasını düzenle", "Spor", "Lineer cebir tekrar soruları"];
// sayilar: haftanın her günündeki satır sayısı
function hafta(sayilar, { not = () => "", baslik = i => BASLIK[i % BASLIK.length], biten = i => i % 4 === 0 } = {}) {
  const tasks = [], plan = {};
  sayilar.forEach((adet, d) => {
    plan[gun(d)] = Array.from({ length: adet }, (_, i) => {
      tasks.push(gorev(`t${d}_${i}`, `${baslik(i)} ${d}x${i}`));
      return satir(`p${d}_${i}`, `t${d}_${i}`, { note: not(i), status: biten(i) ? "Done" : "Not Started" });
    });
  });
  return { flow_name: "Deneme Kişi", flow_tasks: tasks, flow_plan: plan };
}
const tekGun = (n, d = 2) => Array.from({ length: 7 }, (_, i) => i === d ? n : 0);
const herGun = n => Array(7).fill(n);
const toplam = s => s.reduce((a, b) => a + b, 0);
const pdfSayfa = pdf => (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;

// Gerçek PDF alır (düzeni beforeprint kurar), sonra aynı düzeni baskı ortamında yeniden ölçer
async function bas(sayfa, ad) {
  await sayfa.evaluate(async () => {                       // uygulama Inter'i arka planda ister; inmesini bekle
    await new Promise(ok => requestAnimationFrame(() => setTimeout(ok, 50)));
    await document.fonts.ready;
  });
  const pdf = await sayfa.pdf({ preferCSSPageSize: true, printBackground: true });
  if (ad) fs.writeFileSync(path.join(EKRAN, `pdf-${ad}.pdf`), pdf);
  await sayfa.emulateMedia({ media: "print" });
  const r = await sayfa.evaluate(() => {
    const kok = document.getElementById("print-sheet"), sorun = [];
    const icinde = (a, b) => a.left >= b.left - .5 && a.right <= b.right + .5 && a.top >= b.top - .5 && a.bottom <= b.bottom + .5;
    kok.querySelectorAll(".ps-card").forEach(k => {
      const ad = k.querySelector(".txt").textContent, kutular = k.getClientRects(), govde = k.parentElement.getBoundingClientRect();
      if (kutular.length !== 1) sorun.push("bölündü: " + ad);
      if (!icinde(kutular[0], govde) || !icinde(kutular[0], k.closest(".ps-page").getBoundingClientRect())) sorun.push("kırpıldı: " + ad);
      k.querySelectorAll("div").forEach(x => { if (x.scrollWidth > x.clientWidth + 1) sorun.push("yandan taştı: " + ad); });
    });
    kok.querySelectorAll(".ps-body").forEach(b => {
      const dolu = new Set([...b.children].map(k => Math.round(k.getBoundingClientRect().left))).size;
      if (dolu !== +b.style.columnCount) sorun.push("boş alt sütun: " + b.previousSibling.textContent);
    });
    const sayfalar = [...kok.querySelectorAll(".ps-page")];
    return {
      sorun, akis: kok.classList.contains("ps-akis"), yedek: kok.classList.contains("ps-yedek"), adet: sayfalar.length,
      kart: kok.querySelectorAll(".ps-card").length,
      bosSayfa: sayfalar.length > 1 && sayfalar.some(p => !p.querySelector(".ps-card")),
      punto: Math.min(...sayfalar.map(p => parseFloat(p.querySelector(".ps-grid").style.fontSize))),
      html: kok.innerHTML,
    };
  });
  await sayfa.emulateMedia({ media: "screen" });
  return { ...r, pdf: pdfSayfa(pdf) };
}
function denetle(r, kart) {
  assert.deepEqual(r.sorun, []);
  assert.equal(r.kart, kart, "bütün satırlar basılmalı");
  assert.equal(r.akis, false);
  assert.equal(r.yedek, false, "Inter ile ölçülmeli");
  assert.equal(r.pdf, r.adet, "PDF sayfa sayısı hesaplananla aynı olmalı");
  assert.equal(r.bosSayfa, false);
}

const NOTLU = { not: i => i % 2 ? "Üçüncü bölümün sonundaki soruları da çöz, eksik kalanları yarına bırakma" : "" };
const UZUN = { baslik: () => "Bitirme projesi ara raporunun yöntem ve bulgular bölümlerini danışman notlarına göre yeniden düzenleyip gönder" };
const BOSLUKSUZ = { baslik: i => i % 2 ? "https://example.com/cok/uzun/bir/adres/" + "abcdefghij".repeat(7) : "Muvaffakiyetsizleştiricileştiriveremeyebileceklerimizdenmişsinizcesine", not: () => "x".repeat(90) };

const DURUMLAR = [
  ...[0, 1, 4, 5, 6, 8, 14, 20].map(n => [`tek günde ${n}`, tekGun(n), {}, 1]),
  ["tek günde 40", tekGun(40), {}, 1],
  ["pazar günü 20", tekGun(20, 6), {}, 1],
  ["her günde 4", herGun(4), {}, 1], ["her günde 6", herGun(6), {}, 1],
  ["her günde 8", herGun(8), {}, 1], ["her günde 12", herGun(12), {}, 2], ["her günde 20", herGun(20), {}, 2],
  ["her günde 3 + bir günde 14", [3, 3, 14, 3, 3, 3, 3], {}, 1],
  ["notlu 5", herGun(5), NOTLU, 1], ["uzun başlıklı 5", herGun(5), UZUN, 2],
  ["boşluksuz 4", herGun(4), BOSLUKSUZ, 2], ["boşluksuz tek günde 6", tekGun(6), BOSLUKSUZ, 1],
];
test("PDF: her yoğunlukta kart kırpılmaz, sayfa sayısı tutar", async t => {
  for (const [ad, sayilar, secenek, enCok] of DURUMLAR) {
    await t.test(ad, async () => {
      const { sayfa, hatalar, baglam } = await sayfaAc(o, hafta(sayilar, secenek));
      const r = await bas(sayfa, ad.replace(/[^a-zçğıöşü0-9]+/gi, "-"));
      if (process.env.PDF_RAPOR) console.log(`${ad}: ${r.adet} sayfa, ${r.punto}px`);
      denetle(r, toplam(sayilar));
      assert.ok(r.adet <= enCok, `${r.adet} sayfa çıktı`);
      assert.ok(r.punto >= 10.5, `${r.punto}px okunmaz`);
      assert.deepEqual(hatalar, []);
      await baglam.close();
    });
  }
});

test("PDF: boş haftada yazı büyük, doluda küçük", async () => {
  const punto = [];
  for (const s of [herGun(1), herGun(6), herGun(12)]) {
    const { sayfa, baglam } = await sayfaAc(o, hafta(s));
    punto.push((await bas(sayfa)).punto);
    await baglam.close();
  }
  assert.ok(punto[0] >= 15, punto.join());
  assert.ok(punto[0] > punto[1] && punto[1] > punto[2], punto.join());
});

test("PDF: olağanüstü uzun kart sığmasa da kırpılmaz, sayfalara akar", async () => {
  const { sayfa } = await sayfaAc(o, hafta(tekGun(1), { not: () => "çok uzun not ".repeat(2500) }));
  const r = await bas(sayfa);
  assert.equal(r.akis, true);
  assert.ok(r.pdf >= 2);
});

test("PDF: tema ve ekran genişliği çıktıyı değiştirmez, kaydırma çubuğu oluşmaz", async () => {
  const depo = hafta([3, 8, 14, 2, 0, 5, 1], NOTLU), cikti = [];
  for (const tema of ["light", "dark"]) for (const secenek of [{}, { viewport: { width: 375, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 }]) {
    const { sayfa, hatalar, baglam } = await sayfaAc(o, { ...depo, flow_theme: tema }, secenek);
    const r = await bas(sayfa, `tema-${tema}-${secenek.isMobile ? "telefon" : "masaustu"}`);
    denetle(r, 33);
    cikti.push(r.html);
    const k = await sayfa.evaluate(() => { const e = document.scrollingElement; return { x: e.scrollWidth - e.clientWidth, y: e.scrollHeight - e.clientHeight }; });
    assert.deepEqual(k, { x: 0, y: 0 });
    assert.equal(await sayfa.locator("#print-sheet").isVisible(), false);
    assert.equal(await sayfa.locator("#print-sheet").getAttribute("aria-hidden"), "true");
    assert.deepEqual(hatalar, []);
    await baglam.close();
  }
  cikti.forEach(c => assert.equal(c, cikti[0]));
});

test("PDF: ekrandaki haftanın güncel verisi basılır; düğme de Ctrl+P de çalışır", async () => {
  const depo = hafta(tekGun(1));
  depo.flow_tasks.push(gorev("sonraki", "Sonraki haftanın işi"));
  depo.flow_plan[gun(8)] = [satir("s1", "sonraki")];
  const { sayfa, hatalar } = await sayfaAc(o, depo);
  const basliklar = () => sayfa.locator("#print-sheet .txt").allTextContents();
  await bas(sayfa);
  assert.deepEqual(await basliklar(), ["Algoritma ödevi 2x0"]);
  await sayfa.keyboard.press("ArrowRight");
  await bas(sayfa);
  assert.deepEqual(await basliklar(), ["Sonraki haftanın işi"]);
  assert.equal(await sayfa.locator("#print-sheet .done").count(), 0);

  await sayfa.locator(".w-card select").first().selectOption("Done");
  await sayfa.evaluate(() => { window.__basildi = 0; window.print = () => { window.__basildi++; }; });    // beforeprint göndermeyen tarayıcı
  await sayfa.getByRole("button", { name: "PDF", exact: true }).click();
  await sayfa.waitForFunction(() => window.__basildi === 1);
  assert.equal(await sayfa.locator("#print-sheet .done").count(), 1);
  assert.deepEqual(hatalar, []);
});

test("PDF: Inter yüklenmeden ölçülmez; düğme bekler, Ctrl+P yedek yazı tipiyle tutarlı basar", async () => {
  const baglam = await o.tarayici.newContext({ viewport: { width: 1440, height: 900 } });
  const sayfa = await baglam.newPage();
  let birak; const kapi = new Promise(ok => { birak = ok; });
  await sayfa.route("https://fonts.gstatic.com/**", async r => { await kapi; await r.continue(); });
  await baglam.addInitScript(d => Object.entries(d).forEach(([k, v]) => localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v))), hafta(herGun(6)));
  await sayfa.goto(o.sunucu.url, { waitUntil: "domcontentloaded" });
  await sayfa.waitForSelector(".w-card");
  await sayfa.evaluate(() => { window.__basildi = 0; window.print = () => { window.__basildi++; }; window.dispatchEvent(new Event("beforeprint")); });
  const yedek = () => sayfa.evaluate(() => document.getElementById("print-sheet").classList.contains("ps-yedek"));
  assert.equal(await yedek(), true);
  await sayfa.getByRole("button", { name: "PDF", exact: true }).click();
  await sayfa.waitForTimeout(300);
  assert.equal(await sayfa.evaluate(() => window.__basildi), 0, "yazı tipi beklenmeli");
  birak();
  await sayfa.waitForFunction(() => window.__basildi === 1);
  assert.equal(await yedek(), false);
  await baglam.close();
});

test("PDF seçenekleri: varsayılan kapalı, hatırlanır, ekrandaki planı etkilemez", async () => {
  for (const secenek of [{}, { viewport: { width: 375, height: 760 }, isMobile: true, hasTouch: true }]) {
    const { sayfa, hatalar } = await sayfaAc(o, hafta(herGun(4), NOTLU), secenek);
    const say = async () => { await bas(sayfa); return { kart: await sayfa.locator("#print-sheet .ps-card").count(), not: await sayfa.locator("#print-sheet .ps-note").count() }; };
    const ekranda = async () => ({ kart: await sayfa.locator(".w-card").count(), not: await sayfa.locator(".note-pill").count() });
    const once = await ekranda();
    assert.deepEqual(await say(), { kart: 28, not: 14 });

    const dugme = sayfa.getByRole("button", { name: "PDF seçenekleri" });
    await dugme.click();
    assert.equal(await sayfa.getByLabel("Bitenleri gizle").isChecked(), false);
    assert.equal(await sayfa.getByLabel("Notları gizle").isChecked(), false);
    await sayfa.getByLabel("Bitenleri gizle").check();
    assert.deepEqual(await say(), { kart: 21, not: 14 });
    await sayfa.getByLabel("Notları gizle").check();
    await sayfa.waitForTimeout(400);
    const kutu = await sayfa.getByRole("group", { name: "PDF seçenekleri" }).boundingBox();
    assert.ok(kutu.x >= 0 && kutu.x + kutu.width <= sayfa.viewportSize().width, "menü ekrana sığmalı");
    await sayfa.screenshot({ path: path.join(EKRAN, `pdf-menu-${secenek.isMobile ? "telefon" : "masaustu"}.png`) });
    assert.deepEqual(await say(), { kart: 21, not: 0 });
    assert.deepEqual(await ekranda(), once);

    await sayfa.keyboard.press("Escape");
    assert.equal(await sayfa.getByLabel("Notları gizle").count(), 0);
    await sayfa.reload();
    await sayfa.waitForSelector(".w-card");
    assert.deepEqual(await oku(sayfa, "flow_print"), { bitenGizle: true, notGizle: true });
    assert.deepEqual(await say(), { kart: 21, not: 0 });
    assert.deepEqual(hatalar, []);
  }
});
