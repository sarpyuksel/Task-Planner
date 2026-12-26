// Haftalık Program yerleşimi: gün başlığı çakışmaz, kart düğmeleri yer kaplamaz ama hep erişilir
const test = require("node:test");
const assert = require("node:assert");
const { ortam, sayfaAc, oku, gun, gorev, satir } = require("./ortak");

let o;
test.before(async () => { o = await ortam(); });
test.after(async () => { await o.kapat(); });

const DUGMELER = ["Yukarı taşı", "Aşağı taşı", "Not ekle / düzenle", "Başka güne kopyala", "Programdan çıkar"];
const depo = () => ({
  flow_name: "Deneme Kişi",
  flow_tasks: ["a", "b", "c"].map(id => gorev(id, "Görev " + id)),
  flow_plan: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(g => [gun(g), ["a", "b", "c"].map(id => satir(id + g, id, { time: "", status: id === "b" ? "Done" : "Not Started" }))])),
});

for (const width of [360, 768, 1024, 1280, 1440, 1536, 1920]) {
  test(`${width} px · başlık çakışmaz, kart düğmeleri tıklanır ve klavyeyle açılır`, async () => {
    const { sayfa, hatalar, baglam } = await sayfaAc(o, depo(), { viewport: { width, height: 900 } });
    await sayfa.waitForSelector(".w-card");
    const cakisan = await sayfa.evaluate(() => [...document.querySelectorAll(".day-head")].filter(h => {
      const yazi = [...h.children[0].querySelectorAll("*")].filter(e => !e.children.length).map(e => {
        const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect();
      });
      const arac = [...h.querySelectorAll(".chip, button")].map(e => e.getBoundingClientRect());
      const kutu = h.getBoundingClientRect();
      return arac.some(a => a.right > kutu.right || a.left < kutu.left ||
        yazi.some(y => y.left < a.right && a.left < y.right && y.top < a.bottom && a.top < y.bottom));
    }).length);
    assert.equal(cakisan, 0);

    // Kartın altında yalnızca iç boşluk kalır
    const kart = sayfa.locator(".w-card").nth(1);
    const bosluk = await kart.evaluate(k => {
      const alt = Math.max(...[...k.querySelectorAll("select, .w-tools")]
        .filter(e => getComputedStyle(e).position !== "absolute").map(e => e.getBoundingClientRect().bottom));
      return k.getBoundingClientRect().bottom - alt;
    });
    assert.ok(bosluk < 14, "alt boşluk " + bosluk);

    // Fare: beş düğmenin hepsi görünür ve üstü örtülü değil; durum seçimi ve alttaki kutu da açıkta
    await kart.scrollIntoViewIfNeeded();
    await kart.hover({ position: { x: 50, y: 15 } });
    await sayfa.waitForTimeout(300);
    assert.equal(await kart.locator(".w-tools").evaluate(e => getComputedStyle(e).opacity), "1");
    for (const ad of DUGMELER) await kart.getByTitle(ad, { exact: true }).click({ trial: true });
    const acikta = await sayfa.evaluate(() => {
      const [, k, alt] = document.querySelectorAll(".w-card");
      return [k.querySelector("select"), k.querySelector("input"), alt.querySelector("input")].every(e => {
        const r = e.getBoundingClientRect();
        return [r.top + 1, r.bottom - 1].every(y => document.elementFromPoint(r.left + r.width / 2, y) === e);
      });
    });
    assert.ok(acikta, "şerit bir denetimi örtüyor");

    // Klavye: Tab ile düğmelere gelinir, şerit görünür, Enter çalışır
    await sayfa.mouse.move(0, 0);
    await kart.locator("select").focus();
    for (const ad of DUGMELER) {
      await sayfa.keyboard.press("Tab");
      assert.equal(await sayfa.evaluate(() => document.activeElement.title), ad);
    }
    await sayfa.waitForTimeout(300);
    assert.equal(await kart.locator(".w-tools").evaluate(e => getComputedStyle(e).opacity), "1");
    await sayfa.keyboard.press("Enter");
    await sayfa.waitForTimeout(200);
    assert.equal((await oku(sayfa, "flow_plan"))[gun(0)].length, 2);
    assert.deepEqual(hatalar, []);
    await baglam.close();
  });
}

test("dokunmatik tablette düğmeler dokunmadan önce de görünür", async () => {
  const { sayfa, baglam } = await sayfaAc(o, depo(), { viewport: { width: 1280, height: 900 }, hasTouch: true, isMobile: true });
  const arac = sayfa.locator(".w-card .w-tools").first();
  assert.deepEqual(await arac.evaluate(e => [getComputedStyle(e).opacity, getComputedStyle(e).position]), ["1", "static"]);
  await arac.getByTitle("Programdan çıkar").tap();
  await sayfa.waitForTimeout(200);
  assert.equal((await oku(sayfa, "flow_plan"))[gun(0)].length, 2);
  await baglam.close();
});
