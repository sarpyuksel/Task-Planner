// Aşama 3: kategori yönetimi, cihaz içi öneri, Gemini (sahte yanıtla)
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const { ortam, sayfaAc, oku, sekme, gorev } = require("./ortak");

const UC = "https://generativelanguage.googleapis.com/v1beta/interactions";
const ANAHTAR = "uydurma-test-anahtari";
let o;
test.before(async () => { o = await ortam(); });
test.after(async () => { await o.kapat(); });

const cats = [{ name: "Okul", color: "#dcfce7", text: "#166534", desc: "ders, sınav, ödev" }, { name: "Yazılım", color: "#e0e7ff", text: "#3730a3", desc: "kod, hata" }, { name: "Kişisel", color: "#ffedd5", text: "#9a3412", desc: "spor, market" }];
const depo = (ek = {}) => ({
  flow_name: "Deneme Kişi", flow_cats: cats,
  flow_tasks: [
    gorev("t1", "Vize sınavına çalış", { details: "GİZLİ-AÇIKLAMA" }),
    gorev("t2", "Kod hatasını düzelt", { category: "Yazılım" }),
    gorev("t3", "Market listesi", { category: "Kişisel" }),
    gorev("t4", "Ödev teslimi", { category: "Kişisel" }),
  ],
  ...ek,
});
const kategoriler = async sayfa => Object.fromEntries((await oku(sayfa, "flow_tasks")).map(t => [t.id, t.category]));
const geriAl = async sayfa => { await sayfa.locator(".toast button", { hasText: "Geri al" }).last().click(); await sayfa.waitForTimeout(150); };
const adlar = async sayfa => (await oku(sayfa, "flow_cats")).map(c => c.name);

test("yeniden adlandır, boya, açıkla, birleştir, sil: hepsi geri alınır", async () => {
  const { sayfa, hatalar } = await sayfaAc(o, depo());
  await sekme(sayfa, "Tüm Görevler");
  await sayfa.getByRole("button", { name: "Kategorileri yönet" }).click();
  const satir = ad => sayfa.locator(`[data-kategori="${ad}"]`);

  await satir("Okul").getByLabel("Kategori adı").fill("Üniversite");
  await satir("Okul").getByLabel("Kategori adı").press("Enter");
  await satir("Üniversite").waitFor();
  assert.equal((await kategoriler(sayfa)).t1, "Üniversite");
  await geriAl(sayfa);
  assert.equal((await kategoriler(sayfa)).t1, "Okul");

  await satir("Okul").getByLabel("Renk 6").click();
  assert.equal((await oku(sayfa, "flow_cats"))[0].color, "#f3e8ff");
  await geriAl(sayfa);
  assert.equal((await oku(sayfa, "flow_cats"))[0].color, "#dcfce7");

  await satir("Okul").getByLabel("Kategori açıklaması").fill("yalnız ders");
  await satir("Okul").getByLabel("Kategori açıklaması").press("Enter");
  await sayfa.waitForTimeout(150);
  assert.equal((await oku(sayfa, "flow_cats"))[0].desc, "yalnız ders");
  await geriAl(sayfa);
  assert.equal((await oku(sayfa, "flow_cats"))[0].desc, "ders, sınav, ödev");

  await satir("Kişisel").getByRole("button", { name: "Sil…" }).click();
  await satir("Kişisel").getByLabel("Hedef kategori").selectOption("Yazılım");
  await satir("Kişisel").getByRole("button", { name: "Taşı ve sil" }).click();
  await sayfa.waitForTimeout(150);
  assert.deepEqual(await adlar(sayfa), ["Okul", "Yazılım"]);
  assert.equal((await kategoriler(sayfa)).t3, "Yazılım");
  await geriAl(sayfa);
  assert.deepEqual(await adlar(sayfa), ["Okul", "Yazılım", "Kişisel"]);
  assert.deepEqual(await kategoriler(sayfa), { t1: "Okul", t2: "Yazılım", t3: "Kişisel", t4: "Kişisel" });

  await satir("Okul").getByRole("button", { name: "Birleştir…" }).click();
  await satir("Okul").getByRole("button", { name: "Birleştir", exact: true }).click();
  await sayfa.waitForTimeout(150);
  assert.equal((await kategoriler(sayfa)).t1, "Yazılım");
  await geriAl(sayfa);
  assert.equal((await kategoriler(sayfa)).t1, "Okul");
  assert.deepEqual(hatalar, []);
});

test("öneri etiketi tıklanmadan kategori değişmez", async () => {
  const { sayfa, hatalar } = await sayfaAc(o, depo());
  await sayfa.keyboard.press("n");
  await sayfa.getByPlaceholder("Örn: Otomata").fill("Koda hata ayıklama");
  const etiket = sayfa.locator("[data-oneri]");
  await etiket.waitFor();
  assert.match(await etiket.innerText(), /Önerilen: Yazılım/);
  const secim = sayfa.locator(".modal select").first();
  assert.equal(await secim.inputValue(), "Okul");
  await etiket.click();
  assert.equal(await secim.inputValue(), "Yazılım");
  await sayfa.getByRole("button", { name: "İptal" }).click();

  await sekme(sayfa, "Tüm Görevler");
  await sayfa.locator(".task-row", { hasText: "Ödev teslimi" }).click();
  await sayfa.locator(".panel [data-oneri]").waitFor();
  assert.equal((await kategoriler(sayfa)).t4, "Kişisel");
  await sayfa.locator(".panel [data-oneri]").click();
  await sayfa.waitForTimeout(150);
  assert.equal((await kategoriler(sayfa)).t4, "Okul");
  assert.deepEqual(hatalar, []);
});

test("Akıllı düzenle (cihaz içi): onaysız değişmez, tek Geri al", async () => {
  const { sayfa, hatalar } = await sayfaAc(o, depo());
  await sekme(sayfa, "Tüm Görevler");
  await sayfa.getByRole("button", { name: "Akıllı düzenle" }).click();
  await sayfa.locator('[data-gorev="t4"]').waitFor();
  assert.equal((await kategoriler(sayfa)).t4, "Kişisel");
  await sayfa.locator('[data-gorev="t4"] select').selectOption("Okul");
  await sayfa.locator('[data-gorev="t3"] select').selectOption("Yazılım");
  await sayfa.getByRole("button", { name: /^Uygula/ }).click();
  await sayfa.waitForTimeout(150);
  assert.equal((await kategoriler(sayfa)).t3, "Yazılım");
  assert.equal((await kategoriler(sayfa)).t4, "Okul");
  await geriAl(sayfa);
  assert.deepEqual(await kategoriler(sayfa), { t1: "Okul", t2: "Yazılım", t3: "Kişisel", t4: "Kişisel" });
  assert.deepEqual(hatalar, []);
});

// Sahte Gemini: her isteği kaydeder, verilen durum/gövde ile yanıtlar
async function sahteGemini(sayfa, durum, govde) {
  const istekler = [];
  await sayfa.route(UC, async route => {
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type,x-goog-api-key" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 200, headers: cors });
    istekler.push({ basliklar: await route.request().allHeaders(), govde: route.request().postData(), url: route.request().url() });
    await route.fulfill({ status: durum, headers: cors, contentType: "application/json", body: typeof govde === "string" ? govde : JSON.stringify(govde) });
  });
  return istekler;
}
const cevap = d => ({ status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: JSON.stringify(d) }] }] });

test("Gemini başarı: yalnız izinli veri gider, yeni kategori onayla eklenir", async () => {
  const { sayfa, hatalar } = await sayfaAc(o, depo({ flow_plan: {} }));
  const istekler = await sahteGemini(sayfa, 200, cevap({
    oneriler: [{ id: "g4", kategori: "Okul", guven: "yüksek" }, { id: "g2", kategori: "Uydurma", guven: "yüksek" }],
    yeniKategoriler: [{ ad: "Alışveriş", aciklama: "market", gorevler: ["g3"] }],
  }));
  await sayfa.keyboard.press("5");
  await sayfa.getByPlaceholder("Google AI Studio anahtarın").fill(ANAHTAR);
  await sayfa.getByRole("button", { name: "Kaydet", exact: true }).click();
  await sayfa.getByRole("button", { name: "Bağlantıyı test et" }).click();
  await sayfa.getByText("Bağlantı çalışıyor").waitFor();

  // JSON yedeğine anahtar girmez
  const [indirme] = await Promise.all([sayfa.waitForEvent("download"), sayfa.getByRole("button", { name: "JSON indir" }).click()]);
  assert.ok(!fs.readFileSync(await indirme.path(), "utf8").includes(ANAHTAR));

  await sekme(sayfa, "Tüm Görevler");
  await sayfa.keyboard.press("n");
  await sayfa.getByPlaceholder("Örn: Otomata").fill("Vize sınavı");
  await sayfa.getByRole("button", { name: "İptal" }).click();
  assert.equal(istekler.length, 1, "yazarken Gemini'ye istek gitmemeli");

  await sayfa.locator("select").filter({ hasText: "Önceliğe göre" }).selectOption("created");
  await sayfa.getByRole("button", { name: "Akıllı düzenle" }).click();
  await sayfa.getByRole("button", { name: "Uygula (2)" }).waitFor();
  const i = istekler[1];
  assert.equal(i.basliklar["x-goog-api-key"], ANAHTAR);
  assert.ok(!i.url.includes(ANAHTAR) && !i.govde.includes(ANAHTAR) && !i.govde.includes("GİZLİ") && !i.govde.includes("Deneme Kişi"));
  assert.equal((await adlar(sayfa)).length, 3);
  await sayfa.getByRole("button", { name: "Uygula (2)" }).click();
  await sayfa.waitForTimeout(150);
  assert.deepEqual(await adlar(sayfa), ["Okul", "Yazılım", "Kişisel", "Alışveriş"]);
  const k = await kategoriler(sayfa);
  assert.equal(k.t2, "Yazılım");
  await geriAl(sayfa);
  assert.equal((await adlar(sayfa)).length, 3);
  assert.deepEqual(await kategoriler(sayfa), { t1: "Okul", t2: "Yazılım", t3: "Kişisel", t4: "Kişisel" });

  await sayfa.keyboard.press("5");
  await sayfa.getByRole("button", { name: "Anahtarı sil" }).click();
  assert.equal(await sayfa.evaluate(() => localStorage.getItem("flow_ai")), null);
  assert.deepEqual(hatalar, []);
});

for (const [ad, durum, govde, mesaj] of [
  ["kota 429", 429, { error: { code: "quota_exceeded" } }, /kotası doldu/],
  ["geçersiz anahtar", 400, [{ error: { code: 400, details: [{ reason: "API_KEY_INVALID" }] } }], /anahtarı geçersiz/],
  ["kapatılmış model", 404, { error: { code: "model_not_found" } }, /Model bulunamadı/],
  ["bozuk JSON", 200, "{bozuk", /anlaşılamadı/],
  ["çevrimdışı", 0, null, /ulaşılamadı/],
]) {
  test(`Gemini hatası: ${ad} → Türkçe mesaj ve cihaz içi öneri`, async () => {
    const { sayfa, hatalar } = await sayfaAc(o, depo({ flow_ai: { anahtar: ANAHTAR } }));
    if (durum) await sahteGemini(sayfa, durum, govde);
    else await sayfa.route(UC, r => r.abort("internetdisconnected"));
    await sekme(sayfa, "Tüm Görevler");
    await sayfa.getByRole("button", { name: "Akıllı düzenle" }).click();
    assert.match(await sayfa.locator(".modal [role=alert]").innerText(), mesaj);
    await sayfa.locator('[data-gorev="t4"] select').waitFor();
    assert.equal(await sayfa.locator('[data-gorev="t4"] select').inputValue(), "Okul");
    assert.ok(hatalar.every(h => h.startsWith("Failed to load resource")), hatalar.join("\n"));    // tarayıcının kendi ağ satırı
    assert.ok(!hatalar.join(" ").includes(ANAHTAR));
  });
}

test("Gemini modeli listeden seçilir; kayıtlı özel ad korunur, ücretli model hatası anlaşılır", async () => {
  const ayar = async ek => { const r = await sayfaAc(o, depo(ek)); await r.sayfa.keyboard.press("5"); return r; };
  const kaydet = s => s.getByRole("button", { name: "Kaydet", exact: true }).click();
  const kayitli = s => s.evaluate(() => JSON.parse(localStorage.getItem("flow_ai")).model);

  const { sayfa: s1, hatalar: h1 } = await ayar({ flow_ai: { anahtar: ANAHTAR, model: "" } });
  const liste = s1.getByLabel("Model", { exact: true });
  assert.equal(await liste.inputValue(), "gemini-3.5-flash-lite");
  assert.equal(await s1.getByLabel("Model adı").count(), 0);
  await s1.getByText("Google AI Pro aboneliği API kullanımını doğrudan kapsamaz").waitFor();
  const istekler = await sahteGemini(s1, 200, cevap({}));
  await liste.selectOption("gemini-3.8-flash");
  await kaydet(s1);
  assert.equal(await kayitli(s1), "gemini-3.8-flash");
  await s1.getByRole("button", { name: "Bağlantıyı test et" }).click();
  await s1.getByText("Bağlantı çalışıyor").waitFor();
  assert.equal(JSON.parse(istekler[0].govde).model, "gemini-3.8-flash");
  await liste.selectOption("diger");                                      // ad boşken kaydedilmez, denenmez
  await kaydet(s1);
  assert.equal(await kayitli(s1), "gemini-3.8-flash");
  assert.equal(await s1.getByRole("button", { name: "Bağlantıyı test et" }).isDisabled(), true);
  assert.deepEqual(h1, []);

  const { sayfa: s2 } = await ayar({ flow_ai: { anahtar: ANAHTAR, model: "gemini-3.1-pro-preview" } });
  assert.equal(await s2.getByLabel("Model", { exact: true }).inputValue(), "diger");
  assert.equal(await s2.getByLabel("Model adı").inputValue(), "gemini-3.1-pro-preview");
  await kaydet(s2);
  assert.equal(await kayitli(s2), "gemini-3.1-pro-preview");
  await sahteGemini(s2, 429, { error: { code: "quota_exceeded", message: "free_tier_requests, limit: 0" } });
  await s2.getByRole("button", { name: "Bağlantıyı test et" }).click();
  await s2.getByText(/ücretsiz anahtarla kullanılamıyor; faturalandırması açık/).waitFor();
});
