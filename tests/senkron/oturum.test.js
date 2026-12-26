// İki cihaz: yazma sıklığı, geri alma, çıkış ve yeniden giriş, ikinci pencere
const test = require("node:test");
const assert = require("node:assert");
const { ortam } = require("../e2e/ortak");
const { kurulum, kuralYukle, cihaz, girisYap, buluttaki, canli } = require("./emulator");
const { plan, kart, kutu, temiz, ikiliAc } = require("./ikili");

let o;
test.before(async () => { o = await ortam(); });
test.after(async () => { await o.kapat(); });
const ikili = ad => ikiliAc(o, ad);

test("yazarken istek her tuşta gitmez; silme ve geri alma diğer cihaza geçer", async () => {
  const x = await ikili("metin"), { pc, tel } = x;
  await kart(pc, "Rapor").getByText("Rapor").click();
  const alan = pc.sayfa.locator(".panel textarea");
  let commit = 0;
  const once = JSON.parse(JSON.stringify(await buluttaki(x.k))).g_t1;
  const izle = setInterval(async () => { const y = (await buluttaki(x.k)).g_t1; if (y.guncel !== once.guncel) { once.guncel = y.guncel; commit++; } }, 60);
  izle.unref();
  await alan.pressSequentially("kırk karakterlik bir açıklama yazılıyor..", { delay: 40 });
  await tel.bekle("flow_tasks", v => v.find(q => q.id === "t1").details.endsWith("yazılıyor.."));
  clearInterval(izle);
  assert.ok(commit <= 2, "yazma sayısı: " + commit);
  await pc.sayfa.getByTitle("Kapat (Esc)").click();
  await pc.git("Tüm Görevler");
  await pc.sayfa.locator(".task-row", { hasText: "Koşu" }).getByTitle("Görevi sil").click();
  await pc.sayfa.getByRole("button", { name: "Sil", exact: true }).click();
  await tel.bekle("flow_tasks", v => v.length === 2);
  await pc.sayfa.getByRole("button", { name: "Geri al" }).click();
  await tel.bekle("flow_tasks", v => v.length === 3);
  await tel.bekle("flow_plan", v => plan(v).length === 2);
  temiz(pc, tel); await x.kapat();
});

test("çıkış veriyi silmez; çıkışta yapılanlar yeniden girince birleşir; farklı hesap sorar", async () => {
  const x = await ikili("cikis"), { k, pc, tel } = x;
  await tel.git("Ayarlar");
  await tel.sayfa.getByRole("button", { name: "Çıkış yap" }).click();
  await tel.sayfa.getByRole("button", { name: "Çıkış yap" }).last().click();
  await tel.sayfa.getByRole("button", { name: "Senkronu aç" }).waitFor();
  assert.equal((await tel.oku("flow_tasks")).length, 3);
  await tel.git("Haftalık Program"); await kutu(tel, "Koşu");
  await kart(tel, "Rapor").getByTitle("Programdan çıkar").click();
  await kutu(pc, "Rapor"); await pc.durum("senkron");
  await tel.sayfa.waitForTimeout(1500);
  assert.equal(plan(await pc.oku("flow_plan"))[1].status, "Not Started");      // çıkmış cihaz göndermez
  await tel.sayfa.reload(); await tel.sayfa.waitForSelector(".w-card");
  await girisYap(tel, k.uid); await tel.durum("senkron");
  for (const c of [pc, tel]) await c.bekle("flow_plan", v => plan(v).length === 1 && plan(v)[0].status === "Done");

  // Çıkış yapmışken sıfırlama yalnızca bu cihazı temizler (ayrı pencere bağlamında, aynı hesapla)
  const c3 = await cihaz(o, k); await girisYap(c3, k.uid); await c3.durum("senkron");
  await c3.sayfa.getByRole("button", { name: "Çıkış yap" }).click(); await c3.sayfa.getByRole("button", { name: "Çıkış yap" }).last().click();
  await c3.sayfa.getByRole("button", { name: "Senkronu aç" }).waitFor();
  const bulutOnce = JSON.stringify(canli(await buluttaki(k)));
  await c3.sayfa.getByRole("button", { name: "Verileri sıfırla" }).click(); await c3.sayfa.getByRole("button", { name: "Evet, sil" }).click();
  await c3.sayfa.waitForSelector("text=Flow'a hoş geldin");
  assert.deepEqual([(await c3.oku("flow_tasks")).length, await c3.oku("flow_senkron"), JSON.stringify(canli(await buluttaki(k)))], [0, null, bulutOnce]);
  await c3.baglam.close();

  // Başka hesap: bulutu boş olsa bile sormadan yüklenmez
  const k2 = await kurulum("ikinci"); await kuralYukle(k.proje, k2.uid);
  await tel.sayfa.getByRole("button", { name: "Çıkış yap" }).click();
  await tel.sayfa.getByRole("button", { name: "Çıkış yap" }).last().click();
  await girisYap(tel, k2.uid);
  await tel.sayfa.getByText("başka bir hesapla eşitlenmişti").waitFor();
  assert.deepEqual(await buluttaki(k, k2.uid), {});
  await tel.sayfa.getByRole("button", { name: "Vazgeç" }).last().click();
  assert.equal((await tel.oku("flow_tasks")).length, 3);
  assert.deepEqual(await buluttaki(k, k2.uid), {});
  await x.kapat();
});

test("aynı tarayıcıda iki pencere: biri eşitler, ikisi de güncel kalır", async () => {
  const x = await ikili("pencere"), { pc, tel } = x;
  const p2 = await pc.baglam.newPage(); await p2.goto(o.sunucu.url); await p2.waitForSelector(".w-card");
  const bitti = (s, ad) => s.locator(".day-col.today .w-card.done", { hasText: ad }).waitFor({ timeout: 8000 });
  await p2.locator(".day-col.today .w-card", { hasText: "Rapor" }).locator('input[type="checkbox"]').click();
  await bitti(tel.sayfa, "Rapor"); await bitti(pc.sayfa, "Rapor");
  await kutu(tel, "Koşu"); await bitti(p2, "Koşu"); await bitti(pc.sayfa, "Koşu");
  await p2.close();
  await kutu(pc, "Rapor");
  await tel.bekle("flow_plan", v => plan(v)[0].status === "Not Started");
  temiz(pc, tel); await x.kapat();
});
