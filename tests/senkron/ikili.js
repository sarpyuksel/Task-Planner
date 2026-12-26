// Aynı hesaba bağlı iki tarayıcı bağlamı: "bilgisayar" (pc) ve "telefon" (tel)
const assert = require("node:assert");
const { kurulum, cihaz, girisYap, TELEFON, gun, gorev, satir } = require("./emulator");

const bugun = (new Date().getDay() + 6) % 7;
const depo = () => ({
  flow_tasks: [gorev("t1", "Rapor"), gorev("t2", "Koşu"), gorev("t3", "Okuma")],
  flow_plan: { [gun(bugun)]: [satir("p1", "t1"), satir("p2", "t2")], [gun((bugun + 1) % 7)]: [satir("p3", "t1")] },
});
async function ikiliAc(o, ad) {
  const k = await kurulum(ad);
  const pc = await cihaz(o, k, depo());
  await girisYap(pc, k.uid); await pc.durum("senkron");
  const tel = await cihaz(o, k, {}, TELEFON);
  await girisYap(tel, k.uid);
  await tel.bekle("flow_tasks", v => v.length === 3); await tel.durum("senkron");
  await pc.git("Haftalık Program"); await tel.git("Haftalık Program");
  return { k, pc, tel, async kapat() { await pc.baglam.close(); await tel.baglam.close(); } };
}
const kart = (c, ad) => c.sayfa.locator(".day-col.today .w-card", { hasText: ad });
const plan = v => v[gun(bugun)] || [];
const kutu = async (c, ad) => kart(c, ad).locator('input[type="checkbox"]').click();
const temiz = (...cs) => cs.forEach(c => assert.deepEqual(c.hatalar.filter(h => !/ERR_INTERNET_DISCONNECTED/.test(h)), []));

module.exports = { bugun, plan, kart, kutu, temiz, ikiliAc };
