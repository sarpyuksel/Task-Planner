// İki cihaz: canlı güncelleme, çevrimdışı birleşme, silme
const test = require("node:test");
const assert = require("node:assert");
const { ortam } = require("../e2e/ortak");
const { buluttaki } = require("./emulator");
const { bugun, plan, kart, kutu, temiz, ikiliAc } = require("./ikili");
const { gun } = require("../e2e/ortak");

let o;
test.before(async () => { o = await ortam(); });
test.after(async () => { await o.kapat(); });
const ikili = ad => ikiliAc(o, ad);

test("canlı: Bitti iki yönde saniyeler içinde geçer, yalnızca o günün satırı değişir", async () => {
  const x = await ikili("canli"), { pc, tel } = x;
  let t = Date.now();
  await kutu(pc, "Rapor");
  await kart(tel, "Rapor").and(tel.sayfa.locator(".done")).waitFor({ timeout: 5000 });
  console.log("  bilgisayar → telefon:", Date.now() - t, "ms");
  t = Date.now();
  await kutu(tel, "Koşu");
  await kart(pc, "Koşu").and(pc.sayfa.locator(".done")).waitFor({ timeout: 5000 });
  console.log("  telefon → bilgisayar:", Date.now() - t, "ms");
  await pc.durum("senkron"); await tel.durum("senkron");
  for (const c of [pc, tel]) {
    const p = await c.oku("flow_plan");
    assert.deepEqual(plan(p).map(i => i.status), ["Done", "Done"]);
    assert.equal(p[gun((bugun + 1) % 7)][0].status, "Not Started");          // aynı görevin diğer günü
    assert.deepEqual((await c.oku("flow_tasks")).map(g => g.status), ["In Progress", "Done", "Not Started"]);
  }
  assert.equal(await tel.oku("flow_ai"), null);
  // Döngü yok: hiçbir şey yapılmazken yazma sayısı artmaz
  const once = JSON.stringify(await buluttaki(x.k));
  await new Promise(r => setTimeout(r, 2500));
  assert.equal(JSON.stringify(await buluttaki(x.k)), once);
  temiz(pc, tel); await x.kapat();
});

test("çevrimdışı: iki taraftaki değişiklikler bağlantı gelince birleşir; silinen görev geri gelmez", async () => {
  const x = await ikili("cevrimdisi"), { pc, tel } = x;
  await pc.baglam.setOffline(true); await tel.baglam.setOffline(true);
  await pc.durum("cevrimdisi"); await tel.durum("cevrimdisi");
  await kutu(pc, "Rapor");                                                    // aynı günün farklı satırları
  await kutu(tel, "Koşu");
  // Telefon t3'ü düzenler, bilgisayar siler
  await tel.git("Tüm Görevler"); await tel.sayfa.locator(".task-row", { hasText: "Okuma" }).locator("h3").click();
  await tel.sayfa.locator(".panel textarea").fill("çevrimdışı not"); await tel.sayfa.getByTitle("Kapat (Esc)").click();
  await pc.git("Tüm Görevler"); await pc.sayfa.locator(".task-row", { hasText: "Okuma" }).getByTitle("Görevi sil").click();
  await pc.sayfa.getByRole("button", { name: "Sil", exact: true }).click();
  // Aynı alan: önce telefon, sonra bilgisayar yazar; telefon sonradan bağlansa da bilgisayarınki kalır
  const ac = async (c, metin) => { await c.sayfa.locator(".task-row", { hasText: "Rapor" }).locator("h3").click(); await c.sayfa.locator(".panel textarea").fill(metin); await c.sayfa.getByTitle("Kapat (Esc)").click(); };
  await ac(tel, "eski"); await new Promise(r => setTimeout(r, 30)); await ac(pc, "yeni");
  await pc.baglam.setOffline(false); await pc.durum("senkron");
  await tel.sayfa.waitForTimeout(300);
  await tel.baglam.setOffline(false); await tel.durum("senkron");
  for (const c of [pc, tel]) {
    const g = await c.bekle("flow_tasks", v => v.length === 2 && v.find(q => q.id === "t1").details === "yeni" && v.find(q => q.id === "t2").status === "Done");
    assert.ok(!g.some(q => q.id === "t3"));
    await c.bekle("flow_plan", v => plan(v).every(i => i.status === "Done"));
  }
  temiz(pc, tel); await x.kapat();
});

test("çevrimdışıyken sayfa kapanıp açılsa da değişiklik ve silme kaybolmaz", async () => {
  const x = await ikili("yenile"), { pc, tel } = x;
  await tel.baglam.route(/127\.0\.0\.1:8085/, r => r.abort());              // sayfa açılır ama Firestore'a ulaşılamaz
  await tel.sayfa.reload(); await tel.sayfa.waitForSelector(".w-card");
  await kutu(tel, "Koşu"); await kart(tel, "Rapor").getByTitle("Programdan çıkar").click();
  await tel.bekle("flow_plan", v => plan(v).length === 1);
  await tel.sayfa.reload(); await tel.sayfa.waitForSelector(".w-card");
  assert.equal(plan(await tel.oku("flow_plan")).length, 1);
  await tel.baglam.unroute(/127\.0\.0\.1:8085/);
  await tel.sayfa.reload();
  await pc.bekle("flow_plan", v => plan(v).length === 1 && plan(v)[0].status === "Done", 20000);
  await x.kapat();
});
