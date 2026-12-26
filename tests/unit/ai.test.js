// Gerçek API'ye istek gitmez; fetch sahtedir. Anahtar uydurmadır.
const test = require("node:test");
const assert = require("node:assert");
const A = require("../../js/ai");

const ANAHTAR = "uydurma-test-anahtari";
const cats = [{ name: "Okul", desc: "ders", color: "#000" }, { name: "Yazılım" }];
const gorevler = [{ id: "gercek-kimlik-1", title: "Vize", details: "GİZLİ açıklama", subTasks: [{ id: "s", title: "Soru çöz" }] }];
const govde = d => ({ status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: typeof d === "string" ? d : JSON.stringify(d) }] }] });
const sahte = (status, veri, kayit) => async (url, o) => { kayit && kayit.push({ url, o }); return { ok: status < 400, status, json: async () => veri }; };

test("yalnızca izin verilen alanlar gider, anahtar başlıkta", async () => {
  const kayit = [];
  await A.siniflandir({ anahtar: ANAHTAR, gorevler, cats, fetchFn: sahte(200, govde({ oneriler: [] }), kayit) });
  const { url, o } = kayit[0];
  assert.ok(!url.includes(ANAHTAR) && !url.includes("key="));
  assert.equal(o.headers["x-goog-api-key"], ANAHTAR);
  for (const yasak of ["GİZLİ", "gercek-kimlik", "#000", ANAHTAR]) assert.ok(!o.body.includes(yasak), yasak);
  const g = JSON.parse(o.body);
  assert.equal(g.model, A.VARSAYILAN_MODEL);
  assert.equal(g.store, false);
  assert.equal(g.response_format.mime_type, "application/json");
});

test("listede olmayan kategori ve kimlik yok sayılır, en çok 3 yeni kategori", async () => {
  const r = await A.siniflandir({ anahtar: ANAHTAR, gorevler, cats, fetchFn: sahte(200, govde({
    oneriler: [{ id: "g1", kategori: "okul", guven: "yüksek" }, { id: "g9", kategori: "Okul", guven: "orta" }, { id: "g1", kategori: "Uydurma", guven: "orta" }],
    yeniKategoriler: ["A", "B", "Okul", "C", "D"].map(ad => ({ ad, gorevler: ["g1"] })),
  })) });
  assert.deepEqual(r.oneriler, { "gercek-kimlik-1": { kategori: "Okul", guven: "yüksek" } });
  assert.deepEqual(r.yeniKategoriler.map(y => y.ad), ["A", "B", "C"]);
});

test("gruplar halinde gönderir", async () => {
  const kayit = [];
  const cok = Array.from({ length: 45 }, (_, i) => ({ id: "t" + i, title: "iş " + i }));
  await A.siniflandir({ anahtar: ANAHTAR, gorevler: cok, cats, fetchFn: sahte(200, govde({ oneriler: [] }), kayit) });
  assert.equal(kayit.length, 3);
});

test("hata durumları Türkçe mesaja döner, anahtar sızmaz", async () => {
  const durum = async (fetchFn, tur, sure) => {
    await assert.rejects(A.siniflandir({ anahtar: ANAHTAR, gorevler, cats, fetchFn, sure }), e => {
      assert.equal(e.tur, tur);
      assert.ok(!e.message.includes(ANAHTAR));
      return true;
    });
  };
  await durum(sahte(400, [{ error: { code: 400, details: [{ reason: "API_KEY_INVALID" }] } }]), "anahtar");
  await durum(sahte(401, { error: { code: "authentication" } }), "anahtar");
  await durum(sahte(429, { error: { code: "quota_exceeded" } }), "kota");
  await durum(sahte(404, { error: { code: "model_not_found" } }), "model");
  await durum(sahte(503, null), "sunucu");
  await durum(sahte(400, { error: { code: "failed_precondition", message: "disabled billing" } }), "ucretli");
  await durum(sahte(402, null), "ucretli");
  await durum(sahte(429, { error: { message: "Quota exceeded for metric: free_tier_requests, limit: 0, model: x" } }), "ucretli");
  await durum(sahte(429, { error: { message: "check your plan and billing details. limit: 20" } }), "kota");
  await durum(sahte(200, govde("{bozuk")), "yanit");
  await durum(sahte(200, {}), "yanit");
  await durum(async () => { throw new TypeError("Failed to fetch " + ANAHTAR); }, "cevrimdisi");
  await durum((u, o) => new Promise((_, red) => o.signal.addEventListener("abort", () => red(new Error("abort")))), "zaman", 20);
});

test("ücretli model ücretsiz anahtarla: mesaj faturalandırmayı söyler", async () => {
  const mesaj = (model, durum, veri) => A.sina({ anahtar: ANAHTAR, model, fetchFn: sahte(durum, veri) }).then(() => assert.fail("hata bekleniyordu"), e => e.message);
  const sifirKota = { error: { code: "quota_exceeded", message: "free_tier limit: 0" } };
  assert.match(await mesaj("gemini-3.1-pro-preview", 429, sifirKota), /faturalandırması açık bir API anahtarı/);
  // Sebep yanıttan anlaşılmıyorsa: listedeki modelde yalın mesaj, özel modelde ipucu
  assert.match(await mesaj("gemini-3.1-pro-preview", 429, { error: { code: "quota_exceeded" } }), /kotası doldu.*ücretsiz katmanda olmayabilir/);
  assert.match(await mesaj("gemini-3.1-pro-preview", 403, { error: { code: "permission_denied" } }), /ücretsiz katmanda olmayabilir/);
  for (const m of A.MODELLER) assert.equal(await mesaj(m.id, 429, { error: { code: "quota_exceeded" } }), A.MESAJ.kota);
});
