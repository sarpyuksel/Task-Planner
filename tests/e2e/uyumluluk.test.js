// Aşama 4: eski biçimli depolama, eski JSON yedeği ve PDF çıktısı
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { ortam, sayfaAc, oku, sekme, gun, gorev, satir } = require("./ortak");

const EKRAN = path.join(__dirname, "..", "ekran");
let o;
test.before(async () => { o = await ortam(); fs.mkdirSync(EKRAN, { recursive: true }); });
test.after(async () => { await o.kapat(); });

const eskiGorev = { id: "e1", title: "Eski sürüm görevi", category: "Okul", isTotallyDone: false, subTasks: [{ id: "a1", title: "Eski adım", isCompleted: true }, { id: "a2", title: "Diğer adım", isCompleted: false }] };
const eskiBiten = { id: "e2", title: "Eski biten görev", category: "Kişisel", isTotallyDone: true, subTasks: [] };
const eskiPlan = { "Pazartesi": [{ id: "w1", taskId: "e1", subTaskId: "a1", time: "09:00 - 11:00", note: "eski not", status: "Done" }], "Salı": [{ id: "w2", taskId: "e2", subTaskId: null, time: "", note: "" }] };

test("eski notion_* / task_* depolaması açılır", async () => {
  const { sayfa, hatalar } = await sayfaAc(o, {
    task_current_user: { name: "Eski Kullanıcı" }, notion_tasks: [eskiGorev, eskiBiten], notion_weekly_plan: eskiPlan,
    notion_categories: [{ name: "Okul", color: "#dcfce7", text: "#166534" }, { name: "Kişisel", color: "#ffedd5", text: "#9a3412" }],
    notion_habits: [{ id: "h9", title: "Eski alışkanlık" }], notion_habit_logs: { h9: { [gun(0)]: "done" } },
  });
  await sayfa.waitForSelector("text=Eski adım");
  assert.equal(await sayfa.locator(".w-card").count(), 2);
  const tasks = await oku(sayfa, "flow_tasks");
  assert.equal(tasks[0].subTasks[0].status, "Done");
  assert.equal(tasks[1].status, "Done");
  assert.equal(tasks[1].completedAt, undefined, "eski bitmiş göreve tarih uydurulmaz");
  assert.equal(Object.values(await oku(sayfa, "flow_plan")).flat().length, 2);
  await sekme(sayfa, "Gelişim");
  await sayfa.waitForSelector("text=Eski alışkanlık");
  assert.deepEqual(hatalar, []);
});

test("eski JSON yedeği yüklenir, bozuk dosya veriye dokunmaz", async () => {
  const { sayfa, hatalar } = await sayfaAc(o, { flow_name: "Deneme", flow_tasks: [gorev("m1", "Mevcut")] });
  await sekme(sayfa, "Ayarlar");
  const yukle = (ad, icerik) => sayfa.locator('input[type="file"]').setInputFiles({ name: ad, mimeType: "application/json", buffer: Buffer.from(icerik) });
  await yukle("bozuk.json", JSON.stringify({ tasks: [null] }));
  await sayfa.waitForSelector("text=Dosya okunamadı");
  assert.equal((await oku(sayfa, "flow_tasks"))[0].id, "m1");

  await yukle("eski.json", JSON.stringify({ categories: [{ name: "Okul", color: "#dcfce7", text: "#166534" }], tasks: [eskiGorev, eskiBiten], weeklyPlan: eskiPlan, habits: [{ id: "h9", title: "Eski alışkanlık" }], habitLogs: { h9: {} } }));
  await sayfa.waitForSelector("text=Yedek yüklendi");
  assert.deepEqual((await oku(sayfa, "flow_tasks")).map(t => t.id), ["e1", "e2"]);
  assert.equal((await oku(sayfa, "flow_plan"))[gun(0)][0].note, "eski not");
  await sekme(sayfa, "Haftalık Program");
  assert.equal(await sayfa.locator(".w-card").count(), 2);
  assert.deepEqual(hatalar, []);
});

test("PDF: olağan yoğunlukta A4 yatay tek sayfa", async () => {
  const tasks = [gorev("t1", "Algoritma ödevi: dinamik programlama soruları"), gorev("t2", "Portfolyo sitesi", { priority: "Yüksek" })];
  const plan = {};
  for (let d = 0; d < 7; d++) plan[gun(d)] = Array.from({ length: d === 2 ? 4 : 3 }, (_, i) =>
    satir(`p${d}_${i}`, i % 2 ? "t2" : "t1", { status: i === 0 ? "Done" : "Not Started", note: i === 1 ? "Üçüncü bölüm" : "", time: i === 2 ? "23:00 - 01:00" : "09:00 - 11:00" }));
  const { sayfa, hatalar } = await sayfaAc(o, { flow_name: "Deneme Kişi", flow_tasks: tasks, flow_plan: plan });
  const pdf = await sayfa.pdf({ preferCSSPageSize: true, printBackground: true });
  fs.writeFileSync(path.join(EKRAN, "cikti.pdf"), pdf);
  assert.equal((pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length, 1);
  await sayfa.emulateMedia({ media: "print" });
  await sayfa.setViewportSize({ width: 1062, height: 733 });                   // A4 yatay, 8 mm kenar
  await sayfa.screenshot({ path: path.join(EKRAN, "cikti.png") });
  assert.deepEqual(hatalar, []);
});

test("yeni pencerelerin ekran görüntüleri (telefon ve masaüstü)", async () => {
  const depo = { flow_name: "Deneme", flow_tasks: [gorev("t1", "Vize sınavına çalış"), gorev("t2", "Ödev teslimi", { category: "Kişisel" })] };
  for (const [ad, secenek] of [["masaustu", {}], ["telefon", { viewport: { width: 375, height: 760 }, isMobile: true, hasTouch: true }]]) {
    const { sayfa, hatalar } = await sayfaAc(o, depo, secenek);
    await sayfa.keyboard.press("2");
    await sayfa.getByRole("button", { name: "Kategorileri yönet" }).click();
    await sayfa.waitForTimeout(400);
    await sayfa.screenshot({ path: path.join(EKRAN, `kategori-${ad}.png`) });
    await sayfa.getByRole("button", { name: "Kapat" }).click();
    await sayfa.getByRole("button", { name: "Akıllı düzenle" }).click();
    await sayfa.waitForTimeout(400);
    await sayfa.screenshot({ path: path.join(EKRAN, `duzenle-${ad}.png`) });
    await sayfa.getByRole("button", { name: "Kapat" }).click();
    await sayfa.keyboard.press("5");
    await sayfa.getByText("Gemini ile gelişmiş öneri").scrollIntoViewIfNeeded();
    await sayfa.screenshot({ path: path.join(EKRAN, `ayarlar-${ad}.png`) });
    assert.deepEqual(hatalar, []);
  }
});
