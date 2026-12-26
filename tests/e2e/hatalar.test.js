// Aşama 1: her test ilgili hatayı yakalar
const test = require("node:test");
const assert = require("node:assert");
const { ortam, sayfaAc, oku, sekme, gun, gorev, satir } = require("./ortak");

let o;
test.before(async () => { o = await ortam(); });
test.after(async () => { await o.kapat(); });

const temel = (ek) => ({ flow_name: "Deneme Kişi", ...ek });

test("1 · yeni alt adım, başka günlerin Bitti işaretini silmez", async () => {
  const { sayfa, hatalar } = await sayfaAc(o, temel({
    flow_tasks: [gorev("t1", "Rapor", { status: "In Progress", subTasks: [{ id: "s1", title: "Taslak", status: "In Progress" }] })],
    flow_plan: { [gun(0)]: [satir("p1", "t1", { subTaskId: "s1", status: "Done" })], [gun(1)]: [satir("p2", "t1", { subTaskId: "s1" })] },
  }));
  await sayfa.locator(".w-card").first().getByText("Taslak").click();   // kartın ortası düğmelere denk gelebilir
  await sayfa.getByPlaceholder("+ Yeni adım").fill("Kaynakça");
  await sayfa.keyboard.press("Enter");
  await sayfa.waitForTimeout(200);
  const plan = await oku(sayfa, "flow_plan");
  assert.equal(plan[gun(0)][0].status, "Done");
  assert.equal(plan[gun(1)][0].status, "Not Started");
  assert.deepEqual(hatalar, []);
});

test("2 · kopyalanan satırlar Başlamadı açılır, görev durumu yeniden hesaplanır", async () => {
  const { sayfa, hatalar } = await sayfaAc(o, temel({
    flow_tasks: [gorev("t1", "Okuma", { status: "Done" })],
    flow_plan: { [gun(-7)]: [satir("p1", "t1", { status: "Done" })] },
  }));
  await sayfa.getByRole("button", { name: "Önceki hafta", exact: true }).last().click();
  await sayfa.getByRole("button", { name: "Kopyala", exact: true }).click();
  await sayfa.waitForTimeout(200);
  assert.equal((await oku(sayfa, "flow_plan"))[gun(0)][0].status, "Not Started");
  assert.equal((await oku(sayfa, "flow_tasks"))[0].status, "In Progress");

  // Tek kart kopyalama
  await sayfa.locator(".w-card").first().locator('input[type="checkbox"]').click();
  await sayfa.locator(".w-card").first().hover();
  await sayfa.locator('.w-card button[title="Başka güne kopyala"]').first().click();
  await sayfa.getByRole("button", { name: "Buraya kopyala" }).nth(2).click();
  await sayfa.waitForTimeout(200);
  assert.equal((await oku(sayfa, "flow_plan"))[gun(2)][0].status, "Not Started");
  assert.equal((await oku(sayfa, "flow_tasks"))[0].status, "In Progress");
  assert.deepEqual(hatalar, []);
});

test("3 · sıfırlama eski sürüm anahtarlarını da siler, başka projelerinkine dokunmaz", async () => {
  const { sayfa, hatalar } = await sayfaAc(o, temel({
    flow_tasks: [], flow_ai: { key: "sahte" }, notion_tasks: [gorev("e1", "Eski görev")], task_current_user: { name: "Eski Ad" },
    task_users: [], baska_proje: "dursun", task_baska: "dursun",
  }));
  await sekme(sayfa, "Ayarlar");
  await sayfa.getByRole("button", { name: "Verileri sıfırla" }).click();
  await sayfa.getByRole("button", { name: "Evet, sil" }).click();
  await sayfa.waitForSelector("text=Flow'a hoş geldin");
  const anahtarlar = await sayfa.evaluate(() => Object.keys(localStorage));
  const kalan = anahtarlar.filter(k => /^(notion_|flow_ai|task_current_user|task_users)/.test(k));
  assert.deepEqual(kalan, []);
  assert.ok(anahtarlar.includes("baska_proje") && anahtarlar.includes("task_baska"));
  assert.equal(await sayfa.evaluate(() => (JSON.parse(localStorage.getItem("flow_tasks")) || []).length), 0);
  assert.deepEqual(hatalar, []);
});

test("4 · bozuk kayıt yedeklenir ve uyarı gösterilir", async () => {
  const bozuk = '[{"id":"t1","title":"yarım';
  const { sayfa } = await sayfaAc(o, temel({ flow_tasks: bozuk }));
  await sayfa.waitForSelector('[role="alert"]', { timeout: 4000 });
  const yedek = await sayfa.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("flow_bozuk_flow_tasks_")).map(k => localStorage.getItem(k)));
  assert.deepEqual(yedek, [bozuk]);
});

test("4b · kota dolunca uygulama çökmez, uyarır", async () => {
  const { sayfa, hatalar, baglam } = await sayfaAc(o, temel({ flow_tasks: [] }));
  await sayfa.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("dolu", "QuotaExceededError"); }; });
  await sayfa.keyboard.press("n");
  await sayfa.getByPlaceholder("Örn: Otomata").fill("Kota denemesi");
  await sayfa.getByRole("button", { name: "Görevi oluştur" }).click();
  await sayfa.waitForSelector('[role="alert"]', { timeout: 4000 });
  assert.deepEqual(hatalar, []);
});

test("5 · araya bildirim girse de eski Geri al çalışır", async () => {
  const { sayfa, hatalar } = await sayfaAc(o, temel({
    flow_tasks: [gorev("t1", "Koşu")],
    flow_plan: { [gun(0)]: [satir("p1", "t1")], [gun(1)]: [satir("p2", "t1")] },
  }));
  const cikar = async () => {
    await sayfa.locator(".w-card").first().hover();
    await sayfa.locator('.w-card button[title="Programdan çıkar"]').first().click();
  };
  await cikar();
  await cikar();
  await sayfa.locator(".toast button", { hasText: "Geri al" }).first().click();
  await sayfa.waitForTimeout(200);
  let plan = await oku(sayfa, "flow_plan");
  assert.equal(plan[gun(0)].length, 1, "ilk çıkarılan satır geri gelmeli");
  assert.equal(plan[gun(1)].length, 0);
  await sayfa.locator(".toast button", { hasText: "Geri al" }).first().click();
  await sayfa.waitForTimeout(200);
  plan = await oku(sayfa, "flow_plan");
  assert.equal(plan[gun(1)].length, 1);
  assert.deepEqual(hatalar, []);
});

test("6 · çizim hatasında beyaz ekran yerine yedek indirme çıkar", async () => {
  // habits dizisinde metin yerine nesne: React çizim sırasında hata verir
  const { sayfa } = await sayfaAc(o, temel({ flow_tasks: [], flow_habits: [{ id: "h1", title: { bozuk: true } }] }));
  await sayfa.keyboard.press("3");
  await sayfa.waitForSelector("text=Ham verinin yedeğini indir", { timeout: 4000 });
  const [indirme] = await Promise.all([sayfa.waitForEvent("download"), sayfa.getByRole("button", { name: "Ham verinin yedeğini indir" }).click()]);
  const metin = require("node:fs").readFileSync(await indirme.path(), "utf8");
  assert.match(metin, /flow_habits/);
});

test("7 · gece yarısını geçen saat süreye sayılır", async () => {
  const { sayfa, hatalar } = await sayfaAc(o, temel({
    flow_tasks: [gorev("t1", "Gece vardiyası")],
    flow_plan: { [gun(0)]: [satir("p1", "t1", { time: "23:00 - 01:00" })] },
  }));
  await sayfa.waitForSelector("text=⏱ 2 sa planlı", { timeout: 4000 });
  assert.deepEqual(hatalar, []);
});

test("8 · kopyalamayı geri almak, arada yapılan düzenlemeyi silmez", async () => {
  const { sayfa, hatalar } = await sayfaAc(o, temel({
    flow_tasks: [gorev("t1", "Okuma", { status: "Done", completedAt: 1000, subTasks: [{ id: "s1", title: "Bölüm 1", status: "Done", completedAt: 900 }] })],
    flow_plan: { [gun(-7)]: [satir("p1", "t1", { status: "Done" })] },
  }));
  await sayfa.getByRole("button", { name: "Önceki hafta", exact: true }).last().click();
  await sayfa.getByRole("button", { name: "Kopyala", exact: true }).click();
  await sayfa.locator(".w-card").first().getByText("Okuma").click();
  await sayfa.locator("aside").last().locator("textarea").first().fill("arada yazılan açıklama");
  await sayfa.getByPlaceholder("+ Yeni adım").fill("Arada eklenen adım");
  await sayfa.keyboard.press("Enter");
  await sayfa.locator(".toast", { hasText: "satır kopyalandı" }).getByRole("button", { name: "Geri al" }).click();
  await sayfa.waitForTimeout(200);
  const [t] = await oku(sayfa, "flow_tasks");
  assert.equal(t.details, "arada yazılan açıklama");
  assert.deepEqual(t.subTasks.map(s => s.title), ["Bölüm 1", "Arada eklenen adım"]);
  assert.deepEqual([t.subTasks[0].status, t.subTasks[0].completedAt], ["Done", 900]);
  assert.equal(((await oku(sayfa, "flow_plan"))[gun(0)] || []).length, 0);
  assert.deepEqual(hatalar, []);
});

test("9 · bozuk kayıt yedeklenemezse üzerine yazılmaz ve uyarı doğruyu söyler", async () => {
  const bozuk = '[{"id":"t1","title":"yarım';
  const { sayfa, baglam } = await sayfaAc(o, temel({ flow_tasks: bozuk }));
  await baglam.addInitScript(bozuk => {
    localStorage.setItem("flow_tasks", bozuk);
    const yaz = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k.startsWith("flow_bozuk_")) throw new DOMException("dolu", "QuotaExceededError"); return yaz.call(this, k, v); };
  }, bozuk);
  await sayfa.reload();
  const uyari = await sayfa.locator('[role="alert"]').innerText();
  assert.match(uyari, /yedeklenemedi/);
  assert.doesNotMatch(uyari, /yedeklendi/);
  assert.equal(await sayfa.evaluate(() => localStorage.getItem("flow_tasks")), bozuk);
});
