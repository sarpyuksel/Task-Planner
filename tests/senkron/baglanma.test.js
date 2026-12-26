// İlk bağlanma, yedekler, sıfırlama ve senkron kapalı kullanım
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { ortam } = require("../e2e/ortak");
const { kurulum, cihaz, girisYap, buluttaki, canli, kuralYukle, TELEFON, gun, gorev, satir } = require("./emulator");

let o;
test.before(async () => { o = await ortam(); fs.mkdirSync(path.join(__dirname, "../ekran"), { recursive: true }); });
test.after(async () => { await o.kapat(); });
const A = () => ({ flow_tasks: [gorev("t1", "Bulut görevi")], flow_plan: { [gun(0)]: [satir("p1", "t1")] }, flow_habits: [{ id: "h1", title: "Yürüyüş" }], flow_logs: { h1: { [gun(0)]: "done" } } });
const B = () => ({ flow_tasks: [gorev("t9", "Telefon görevi", { category: "Kişisel" })], flow_plan: { [gun(0)]: [satir("p9", "t9")] } });
const adlar = v => v.map(t => t.title).sort();
const yedekSay = c => c.sayfa.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("flow_yedek_senkron_")).length);
async function doluBulut(ad) { const k = await kurulum(ad), pc = await cihaz(o, k, A()); await girisYap(pc, k.uid); await pc.durum("senkron"); return { k, pc }; }

test("boş cihaz bulutu silmez, buluttan indirir; varsayılanlar buluta karışmaz", async () => {
  const { k, pc } = await doluBulut("bos");
  const once = canli(await buluttaki(k));
  assert.equal(await yedekSay(pc), 1);
  const tel = await cihaz(o, k, {}, TELEFON);
  assert.equal((await tel.oku("flow_habits"))[0].id, "habit_1");
  await girisYap(tel, k.uid); await tel.durum("senkron");
  assert.deepEqual(adlar(await tel.oku("flow_tasks")), ["Bulut görevi"]);
  assert.deepEqual((await tel.oku("flow_habits")).map(h => h.id), ["h1"]);
  assert.deepEqual(await tel.oku("flow_logs"), { h1: { [gun(0)]: "done" } });
  assert.deepEqual(canli(await buluttaki(k)), once);
  assert.deepEqual(tel.hatalar, []);
  // Yerel depolama boşalsa/bozulsa bile bulut silinmez, veri geri gelir
  await tel.sayfa.evaluate(() => { sessionStorage.setItem("__bos", "1"); });
  await tel.baglam.addInitScript(() => { if (sessionStorage.getItem("__bos")) { sessionStorage.removeItem("__bos"); localStorage.setItem("flow_tasks", "[]"); localStorage.setItem("flow_plan", '{"bozuk'); } });
  await tel.sayfa.reload(); await tel.durum("senkron");
  await tel.bekle("flow_tasks", v => v.length === 1); await tel.bekle("flow_plan", v => (v[gun(0)] || []).length === 1);
  assert.deepEqual(canli(await buluttaki(k)), once);
  await pc.baglam.close(); await tel.baglam.close();
});

for (const [secim, beklenen] of [["Birleştir", ["Bulut görevi", "Telefon görevi"]], ["Buluttakini kullan", ["Bulut görevi"]], ["Bu cihazdakini kullan", ["Telefon görevi"]]]) {
  test(`iki dolu cihaz: ${secim}`, async () => {
    const { k, pc } = await doluBulut("dolu");
    const once = JSON.stringify(await buluttaki(k));
    const tel = await cihaz(o, k, B(), TELEFON);
    await girisYap(tel, k.uid);
    await tel.sayfa.getByText("Hem bulutta hem bu cihazda veri var").waitFor();
    assert.equal(JSON.stringify(await buluttaki(k)), once);                    // sorulana kadar hiçbir şey yazılmaz
    if (secim === "Birleştir") { await tel.sayfa.waitForTimeout(400); await tel.sayfa.screenshot({ path: path.join(__dirname, "../ekran/senkron-secim.png") }); }
    await tel.sayfa.getByRole("button", { name: new RegExp("^" + secim) }).click();
    await tel.durum("senkron");
    for (const c of [tel, pc]) assert.deepEqual(adlar(await c.bekle("flow_tasks", v => v.length === beklenen.length && adlar(v).join() === beklenen.join())), beklenen);
    for (const c of [tel, pc]) await c.bekle("flow_plan", v => (v[gun(0)] || []).length === beklenen.length);
    assert.equal(await yedekSay(tel), secim === "Bu cihazdakini kullan" ? 2 : 1);
    if (secim !== "Birleştir") {                                               // geri dönüş yolu
      await tel.sayfa.getByText(/Otomatik yerel yedekler/).click();
      await tel.sayfa.locator("[data-yedek]", { hasText: "bu cihaz" }).getByRole("button", { name: "Bu yedeğe dön" }).click();
      await tel.sayfa.getByText("DİĞER CİHAZLARDAKİ").waitFor();
      await tel.sayfa.getByRole("button", { name: "Her yerde değiştir" }).click();
      for (const c of [tel, pc]) await c.bekle("flow_tasks", v => adlar(v).join() === "Telefon görevi");
    }
    assert.deepEqual([tel.hatalar, pc.hatalar], [[], []]);
    await pc.baglam.close(); await tel.baglam.close();
  });
}

test("Vazgeç hiçbir şeyi değiştirmez", async () => {
  const { k, pc } = await doluBulut("vazgec");
  const once = JSON.stringify(await buluttaki(k)), tel = await cihaz(o, k, B());
  await girisYap(tel, k.uid);
  await tel.sayfa.getByText("Hem bulutta hem bu cihazda veri var").waitFor();
  await tel.sayfa.keyboard.press("Escape");
  await tel.sayfa.getByText("Hem bulutta hem bu cihazda veri var").waitFor({ state: "detached" });
  assert.deepEqual([adlar(await tel.oku("flow_tasks")), await tel.oku("flow_senkron"), await tel.oku("flow_senkron")], [["Telefon görevi"], null, null]);
  assert.equal(JSON.stringify(await buluttaki(k)), once);
  await pc.baglam.close(); await tel.baglam.close();
});

test("yedek yükleme ve sıfırlama buluta etkisini söyler, onaysız dokunmaz", async () => {
  const { k, pc } = await doluBulut("sifirla");
  const tel = await cihaz(o, k); await girisYap(tel, k.uid); await tel.durum("senkron");
  const yedek = { v: 2, tasks: [gorev("y1", "Yedekteki")], plan: {}, habits: [], logs: {} };
  const yukle = () => tel.sayfa.locator('input[type="file"]').setInputFiles({ name: "y.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(yedek)) });
  await yukle(); await tel.sayfa.getByText("BULUTTAKİ").waitFor();
  await tel.sayfa.getByRole("button", { name: "Vazgeç" }).last().click();
  await tel.sayfa.waitForTimeout(600);
  assert.deepEqual(adlar(await pc.oku("flow_tasks")), ["Bulut görevi"]);
  await yukle(); await tel.sayfa.getByRole("button", { name: "Her yerde değiştir" }).click();
  await pc.bekle("flow_tasks", v => adlar(v).join() === "Yedekteki");
  await tel.durum("senkron");

  await tel.sayfa.getByRole("button", { name: "Verileri sıfırla" }).click();
  await tel.sayfa.getByText("BULUTTAN").waitFor();
  assert.equal(canli(await buluttaki(k)).includes("g_y1"), true);
  await tel.sayfa.getByRole("button", { name: "Her yerden sil" }).click();
  await tel.sayfa.waitForSelector("text=Flow'a hoş geldin");
  assert.deepEqual(canli(await buluttaki(k)), []);
  await pc.bekle("flow_tasks", v => v.length === 0);
  assert.equal(await tel.oku("flow_senkron"), null);
  await pc.baglam.close(); await tel.baglam.close();
});

test("izinsiz hesap: anlaşılır hata ve kimlik gösterilir, veri değişmez", async () => {
  const k = await kurulum("izinsiz"); await kuralYukle(k.proje, "baskasi");
  const c = await cihaz(o, k, A()); await girisYap(c, k.uid);
  await c.sayfa.getByText("Bu hesabın kimliği (UID)").waitFor();
  assert.ok((await c.sayfa.locator('[data-kart="senkron"]').innerText()).includes(k.uid));
  assert.deepEqual(adlar(await c.oku("flow_tasks")), ["Bulut görevi"]);
  assert.equal(await c.oku("flow_senkron"), null);
  await c.baglam.close();
});

test("senkron kapalı: Firebase'e istek yok, durum göstergesi yok, uygulama eskisi gibi", async () => {
  const k = await kurulum("kapali"), c = await cihaz(o, k, A());
  const istekler = []; c.sayfa.on("request", r => { if (/firebase|:8085|:9099/.test(r.url()) && !/js\/firebase-config\.js/.test(r.url())) istekler.push(r.url()); });
  await c.sayfa.reload(); await c.sayfa.locator(".w-card input").first().click();
  await c.git("Ayarlar"); await c.sayfa.waitForTimeout(500);
  assert.equal((await c.oku("flow_plan"))[gun(0)][0].status, "Done");
  assert.deepEqual([istekler, await c.sayfa.locator("[data-senkron]").count(), await c.oku("flow_senkron"), c.hatalar], [[], 0, null, []]);
  await c.baglam.close();
});
