// Telefon (360 px): bugün görünür, sıralama düğmeleri basılabilir, hiçbir ekran yana taşmaz; ana ekrana ekleme ve çevrimdışı açılış
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { ortam, sayfaAc, oku, gun, gorev, satir } = require("./ortak");
const { sunucuAc } = require("../serve");

const EKRAN = path.join(__dirname, "../ekran");
const TEL = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true };
const bugun = (new Date().getDay() + 6) % 7;
const depo = () => ({
  flow_name: "Deneme Kişi",
  flow_tasks: [gorev("a", "Uzun başlıklı bir görev: otomata teorisi vize çalışması", { subTasks: [{ id: "s1", title: "Birinci bölümün soruları", status: "Not Started" }] }), gorev("b", "Koşu"), gorev("c", "Okuma")],
  flow_plan: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(g => [gun(g), ["a", "b", "c"].map(id => satir(id + g, id, { note: id === "a" ? "Üçüncü bölüm" : "" }))])),
});
let o;
test.before(async () => { o = await ortam(); fs.mkdirSync(EKRAN, { recursive: true }); });
test.after(async () => { await o.kapat(); });

const tasma = s => s.evaluate(() => {
  const en = document.documentElement.clientWidth;
  return [...document.querySelectorAll("#root *")].filter(e => { const r = e.getBoundingClientRect(), g = getComputedStyle(e);
    if (!r.width || !r.height || g.visibility === "hidden" || e.closest(".translate-x-full")) return false;
    // Yatay kaydırılmayan bir kutunun dışında kalan düğme/alan da kırpılmış sayılır
    const kutu = e.matches("button,input,select,textarea") && e.closest(".overflow-y-auto");
    const k = kutu && kutu.getBoundingClientRect();
    return r.right > en + 1 || r.left < -1 || (k && (r.right > k.right + 1 || r.left < k.left - 1)); }).slice(0, 5).map(e => e.tagName + "." + String(e.className.baseVal ?? e.className).slice(0, 60));
});

test("ilk açılışta bugünün sütunu görünür", async () => {
  const { sayfa, hatalar, baglam } = await sayfaAc(o, depo(), TEL);
  await sayfa.waitForSelector(".day-col.today");
  await sayfa.waitForTimeout(400);
  const k = await sayfa.locator(".day-col.today").evaluate(e => { const r = e.getBoundingClientRect(); return { ust: r.top, alt: innerHeight }; });
  assert.ok(k.ust >= 0 && k.ust < k.alt * 0.6, JSON.stringify(k));
  assert.deepEqual(hatalar, []);
  await baglam.close();
});

test("↑↓ düğmeleri en az 40 px ve dokununca sıralar", async () => {
  const { sayfa, baglam } = await sayfaAc(o, depo(), TEL);
  const kart = sayfa.locator(".day-col.today .w-card").first();
  for (const ad of ["Yukarı taşı", "Aşağı taşı", "Programdan çıkar"]) {
    const b = await kart.getByTitle(ad).boundingBox();
    assert.ok(b.width >= 40 && b.height >= 40, ad + JSON.stringify(b));
  }
  await kart.getByTitle("Aşağı taşı").tap();
  await sayfa.waitForTimeout(200);
  assert.deepEqual((await oku(sayfa, "flow_plan"))[gun(bugun)].map(i => i.taskId), ["b", "a", "c"]);
  await baglam.close();
});

test("haftalık plan, görev paneli ve pencereler yana taşmaz", async () => {
  const { sayfa, hatalar, baglam } = await sayfaAc(o, depo(), TEL);
  const bak = async ad => { await sayfa.waitForTimeout(450); await sayfa.screenshot({ path: path.join(EKRAN, `tel-${ad}.png`) }); assert.deepEqual(await tasma(sayfa), [], ad); };
  await bak("hafta");
  await sayfa.locator(".day-col.today .w-card").first().getByText("Uzun başlıklı").tap(); await bak("panel");
  await sayfa.getByTitle("Kapat (Esc)").tap(); await sayfa.waitForTimeout(400);
  await sayfa.locator(".day-col.today").getByText("＋ Programa ekle").tap(); await bak("programa-ekle"); await sayfa.keyboard.press("Escape");
  await sayfa.locator(".day-col.today .w-card").first().getByTitle("Not ekle / düzenle").tap(); await bak("not"); await sayfa.keyboard.press("Escape");
  await sayfa.keyboard.press("2"); await bak("gorevler");
  await sayfa.getByRole("button", { name: "Yeni görev" }).tap(); await bak("yeni-gorev"); await sayfa.keyboard.press("Escape");
  await sayfa.keyboard.press("3"); await bak("aliskanlik");
  await sayfa.keyboard.press("5"); await sayfa.locator('[data-kart="senkron"]').scrollIntoViewIfNeeded(); await bak("ayarlar");
  await sayfa.getByRole("button", { name: "Menü" }).tap(); await bak("menu");
  assert.deepEqual(hatalar, []);
  await baglam.close();
});

test("ana ekrana ekleme: bildirim ve ikonlar geçerli", async () => {
  const { sayfa, baglam } = await sayfaAc(o, depo(), TEL);
  const cdp = await baglam.newCDPSession(sayfa);
  const m = await cdp.send("Page.getAppManifest");
  assert.deepEqual(m.errors, []);
  const j = JSON.parse(m.data);
  assert.equal(j.display, "standalone");
  for (const i of j.icons) {
    const en = await sayfa.evaluate(async s => { const g = new Image(); g.src = s; await g.decode(); return g.naturalWidth + "x" + g.naturalHeight; }, i.src);
    assert.equal(en, i.sizes);
  }
  await baglam.close();
});

test("çevrimdışı açılır; yeni sürüm yayınlanınca ilk açılışta gelir", async () => {
  let surum = "BİRİNCİ";
  const sunucu = await sunucuAc(0, (p, v) => p === "/index.html" ? v.toString("utf8").replace(">Haftalık Program</h1>", `>Haftalık ${surum}</h1>`) : v);
  const { sayfa, baglam } = await sayfaAc({ ...o, sunucu }, depo(), { serviceWorkers: "allow" });
  await sayfa.evaluate(() => navigator.serviceWorker.ready);
  await sayfa.waitForFunction(() => navigator.serviceWorker.controller);
  await baglam.setOffline(true);
  await sayfa.reload();
  await sayfa.getByText("Haftalık BİRİNCİ").waitFor({ timeout: 15000 });
  await sayfa.locator(".w-card input").first().click();                       // çevrimdışı kullanılabilir
  assert.equal((await oku(sayfa, "flow_plan"))[gun(0)][0].status, "Done");
  await baglam.setOffline(false);
  surum = "İKİNCİ";
  await sayfa.reload();
  await sayfa.getByText("Haftalık İKİNCİ").waitFor({ timeout: 15000 });
  await baglam.close(); await sunucu.kapat();
});
