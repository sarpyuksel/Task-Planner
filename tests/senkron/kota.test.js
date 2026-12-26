// Olağan bir gün: iki cihaz, dolu bir plan. Okuma/yazma sayılır ve ücretsiz kotayla karşılaştırılır
const test = require("node:test");
const assert = require("node:assert");
const { ortam } = require("../e2e/ortak");
const { kurulum, cihaz, girisYap, TELEFON, gun, gorev, satir } = require("./emulator");
const KOTA = { okuma: 50000, yazma: 20000 };                                   // firebase.google.com/docs/firestore/quotas (Aralık 2026)

test("günlük kullanım ücretsiz kotanın çok altında", async () => {
  const o = await ortam();
  try {
    const k = await kurulum("kota"), bugun = (new Date().getDay() + 6) % 7;
    const tasks = Array.from({ length: 80 }, (_, i) => gorev("t" + i, "Görev " + i));
    const plan = {}; for (let g = -28; g < 7; g++) plan[gun(g)] = Array.from({ length: 6 }, (_, i) => satir(`p${g}_${i}`, "t" + ((g + 28) * 6 + i) % 80));
    const top = { okuma: 0, yazma: 0, istek: 0 };
    const topla = async c => { const s = await c.sayfa.evaluate(() => { const v = { ...FlowSync.sayac }; Object.keys(v).forEach(x => { FlowSync.sayac[x] = 0; }); return v; }); Object.keys(top).forEach(x => { top[x] += s[x]; }); };
    const yaz = ad => { console.log(`  ${ad}: ${top.okuma} belge okuma (+${top.istek} istek), ${top.yazma} yazma`); };
    const pc = await cihaz(o, k, { flow_tasks: tasks, flow_plan: plan }); await girisYap(pc, k.uid); await pc.durum("senkron");
    const tel = await cihaz(o, k, {}, TELEFON); await girisYap(tel, k.uid); await tel.durum("senkron");
    await topla(pc); await topla(tel); yaz("Kurulum (80 görev, 210 satır, bir kez)");
    Object.keys(top).forEach(x => { top[x] = 0; });
    // Kurulum günler önce yapılmış gibi: test bir dakikaya sığdığından, yoksa her açılış 2 dakikalık
    // örtüşme payı yüzünden bütün kurulumu yeniden okur. O gün değişenler ise her açılışta okunur (üst sınır).
    const eskit = c => c.sayfa.evaluate(() => { const v = JSON.parse(localStorage.getItem("flow_senkron")); v.imlec.s += 121; localStorage.setItem("flow_senkron", JSON.stringify(v)); });
    // Her cihaz 5 kez açılır; 12 satır biter, 6 satır eklenir, 4 not yazılır, 4 kez sıralanır
    await pc.git("Haftalık Program"); await tel.git("Haftalık Program");
    for (let tur = 0; tur < 5; tur++) {
      for (const c of [pc, tel]) { await topla(c); if (!tur) await eskit(c); await c.sayfa.reload(); await c.durum("senkron"); }
      const kart = (c, i) => c.sayfa.locator(".day-col.today .w-card").nth(i);
      await kart(tel, tur).locator('input[type="checkbox"]').click(); await kart(pc, tur).locator("select").selectOption("In Progress");
      if (tur < 4) { await kart(tel, 0).getByTitle("Aşağı taşı").click();
        await kart(pc, 0).click({ button: "right", position: { x: 60, y: 12 } }); await pc.sayfa.locator(".modal textarea").fill("not " + tur); await pc.sayfa.getByRole("button", { name: "Kaydet" }).click(); }
      await pc.sayfa.locator(".day-col.today .add-slot").click(); await pc.sayfa.getByRole("button", { name: /Ana görev|Tekrar ekle/ }).first().click(); await pc.sayfa.keyboard.press("Escape");
      await pc.sayfa.waitForTimeout(700); await pc.durum("senkron"); await tel.durum("senkron");
    }
    await topla(pc); await topla(tel); yaz("Bir gün (10 açılış, 23 işlem)");
    const okuma = top.okuma + top.istek;
    console.log(`  Kotanın payı: okuma %${(okuma / KOTA.okuma * 100).toFixed(2)}, yazma %${(top.yazma / KOTA.yazma * 100).toFixed(2)}`);
    assert.ok(okuma < 1500 && top.yazma < 300, JSON.stringify(top));
    assert.deepEqual([pc.hatalar, tel.hatalar], [[], []]);
  } finally { await o.kapat(); }
});
