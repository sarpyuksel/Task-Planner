// Aşama 2: Gelişim sayfası
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { ortam, sayfaAc, oku, sekme, gun, gorev, satir } = require("./ortak");

const EKRAN = path.join(__dirname, "..", "ekran");
let o;
test.before(async () => { o = await ortam(); fs.mkdirSync(EKRAN, { recursive: true }); });
test.after(async () => { await o.kapat(); });

// 14 haftalık uydurma veri
function ornek() {
  const cats = [{ name: "Yazılım", color: "#e0e7ff", text: "#3730a3" }, { name: "Okul", color: "#dcfce7", text: "#166534" }, { name: "Kişisel", color: "#ffedd5", text: "#9a3412" }];
  const tasks = [
    gorev("t1", "Algoritma ödevi"), gorev("t2", "Portfolyo sitesi", { category: "Yazılım" }),
    gorev("t3", "Koşu", { category: "Kişisel" }), gorev("t4", "Eski bitmiş iş", { status: "Done" }),
    gorev("t5", "Geciken rapor", { due: "2020-01-01" }),
  ];
  const plan = {};
  for (let h = -13; h <= 0; h++) for (let d = 0; d < 6; d++) {
    const k = gun(h * 7 + d), n = Math.abs(h * 3 + d) % 4;
    plan[k] = Array.from({ length: n }, (_, i) => satir(`p${h}_${d}_${i}`, ["t1", "t2", "t3"][(d + i) % 3],
      { status: (h + d + i) % 3 === 0 ? "Not Started" : "Done", time: (d + i) % 3 === 2 ? "" : "09:00 - 10:30" }));
  }
  const logs = { h1: {} };
  for (let i = -30; i < 3; i++) logs.h1[gun(i)] = i % 5 === 0 ? "failed" : "done";
  return { flow_name: "Deneme Kişi", flow_cats: cats, flow_tasks: tasks, flow_plan: plan, flow_habits: [{ id: "h1", title: "Su iç (2.5 L)" }, { id: "h2", title: "Kitap" }], flow_logs: logs };
}

test("sekme, kısayol, aralık, filtre ve dokunarak değer görme", async () => {
  const { sayfa, hatalar } = await sayfaAc(o, ornek());
  await sayfa.keyboard.press("4");
  await sayfa.waitForSelector("text=Haftalık gelişim");
  const hafta = () => sayfa.locator(".g-tablo tbody tr").count();
  assert.equal(await hafta(), 4);
  await sayfa.getByRole("button", { name: "12 hafta" }).click();
  assert.equal(await hafta(), 12);
  await sayfa.getByRole("button", { name: "Tümü", exact: true }).click();
  assert.equal(await hafta(), 14);
  await sayfa.getByLabel("Kategori filtresi").selectOption("Okul");
  assert.equal(await sayfa.getByText("Kategori dağılımı").locator("..").locator("span.truncate").count(), 1);
  await sayfa.locator("g.isaret").first().click();
  assert.match(await sayfa.locator("[data-bilgi]").first().innerText(), /haftası: \d+ planlanan/);
  assert.match(await sayfa.locator('[data-ozet="Biten görev"]').innerText(), /0/);
  assert.match(await sayfa.getByText("bitiş tarihi bilinmediği").innerText(), /1 bitmiş görevin/);
  await sayfa.keyboard.press("5");
  await sayfa.waitForSelector("text=1 – 5");
  assert.deepEqual(hatalar, []);
});

test("completedAt yazılır, yenilemede korunur, geri açılınca silinir", async () => {
  const { sayfa, hatalar } = await sayfaAc(o, { flow_name: "Deneme", flow_tasks: [gorev("t1", "İş", { subTasks: [{ id: "s1", title: "Adım", status: "Not Started" }] })] });
  await sekme(sayfa, "Tüm Görevler");
  await sayfa.locator(".task-row input.check").click();
  await sayfa.waitForTimeout(150);
  const ilk = (await oku(sayfa, "flow_tasks"))[0];
  assert.ok(ilk.completedAt && ilk.subTasks[0].completedAt);
  await sayfa.reload();
  await sayfa.waitForSelector("#root > *");
  await sayfa.waitForTimeout(150);
  assert.equal((await oku(sayfa, "flow_tasks"))[0].completedAt, ilk.completedAt);
  await sekme(sayfa, "Tüm Görevler");
  await sayfa.locator(".task-row input.check").click();
  await sayfa.waitForTimeout(150);
  assert.equal((await oku(sayfa, "flow_tasks"))[0].completedAt, undefined);
  assert.deepEqual(hatalar, []);
});

test("veri yokken yönlendiren mesaj çıkar", async () => {
  const { sayfa, hatalar } = await sayfaAc(o, { flow_name: "Deneme", flow_tasks: [], flow_habits: [] , flow_plan: {} });
  await sekme(sayfa, "Gelişim");
  await sayfa.waitForSelector("text=Haftalık Program'da bir güne görev ekle");
  assert.deepEqual(hatalar, []);
});

for (const [ad, secenek] of [["masaustu", { viewport: { width: 1440, height: 900 } }], ["telefon", { viewport: { width: 375, height: 760 }, hasTouch: true, isMobile: true }]])
  for (const tema of ["light", "dark"]) {
    test(`ekran görüntüsü ve taşma: ${ad} ${tema}`, async () => {
      const { sayfa, hatalar } = await sayfaAc(o, { ...ornek(), flow_theme: tema }, secenek);
      await sayfa.keyboard.press("4");
      await sayfa.waitForSelector("text=Haftalık gelişim");
      for (const aralik of ["12 hafta", "Tümü"]) {
        await sayfa.getByRole("button", { name: aralik, exact: true }).click();
        const tasan = await sayfa.evaluate(() => [...document.querySelectorAll("main *")]
          .filter(e => !e.closest(".panel") && e.getBoundingClientRect().right > innerWidth + 1).map(e => e.tagName + "." + e.getAttribute("class")).slice(0, 5));
        assert.deepEqual(tasan, []);
      }
      await sayfa.getByRole("button", { name: "12 hafta" }).click();
      // Kaydırılan alanın tamamını tek görüntüye sığdır
      const yuk = await sayfa.evaluate(() => document.querySelector("main > div").scrollHeight);
      await sayfa.setViewportSize({ width: secenek.viewport.width, height: yuk + 90 });
      if (secenek.hasTouch) await sayfa.locator("g.isi, g[data-gun]").last().tap();
      await sayfa.screenshot({ path: path.join(EKRAN, `gelisim-${ad}-${tema}.png`) });
      assert.deepEqual(hatalar, []);
    });
  }
