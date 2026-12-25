const test = require("node:test");
const assert = require("node:assert");
const S = require("../../js/stats");

const g = (id, ek = {}) => ({ id, category: "Okul", status: "Not Started", due: "", subTasks: [], ...ek });
const s = (taskId, status = "Not Started", time = "09:00 - 10:00", ek = {}) => ({ id: taskId + status + time, taskId, subTaskId: null, status, time, ...ek });

test("gece yarısını geçen saat ve eksik saat", () => {
  assert.equal(S.durationOf("23:00 - 01:00"), 120);
  assert.equal(S.durationOf("09:00 - 11:30"), 150);
  assert.equal(S.durationOf("09:00"), 0);
  assert.equal(S.durationOf(""), 0);
  assert.equal(S.durationOf("10:00 - 10:00"), 0);
});

test("hafta pazartesi başlar, yıl geçişinde de", () => {
  assert.equal(S.pazartesi("2027-01-03"), "2026-12-28");   // pazar
  assert.equal(S.pazartesi("2027-01-04"), "2027-01-04");   // pazartesi
  assert.equal(S.gunEkle("2026-12-31", 1), "2027-01-01");
  const h = S.haftalik({ tasks: [g("a")], plan: { "2026-12-31": [s("a", "Done")], "2027-01-01": [s("a")] }, bugun: "2027-01-05", aralik: 4 });
  assert.equal(h.length, 4);
  assert.deepEqual(h.find(x => x.bas === "2026-12-28"), { bas: "2026-12-28", planlanan: 2, biten: 1, oran: 50 });
});

test("gelecek günler orana girmez; geçen hafta aynı güne kadar alınır", () => {
  const plan = {
    "2026-12-14": [s("a", "Done")],
    "2026-12-18": [s("a")],                        // geçen cuma: çarşambaya kadarki karşılaştırmaya girmez
    "2026-12-21": [s("a", "Done")], "2026-12-22": [s("a")],
    "2026-12-25": [s("a")],                        // gelecek
  };
  const o = S.ozet({ tasks: [g("a")], plan, bugun: "2026-12-23", aralik: 4 });
  assert.deepEqual(o.buHafta, { toplam: 2, biten: 1, oran: 50 });
  assert.equal(o.gecenHafta.oran, 100);
  assert.equal(o.fark, -50);
  const hafta = S.haftalik({ tasks: [g("a")], plan, bugun: "2026-12-23", aralik: 4 }).at(-1);
  assert.equal(hafta.planlanan, 3);
  assert.equal(hafta.oran, 50);
});

test("görevi ya da adımı silinmiş satırlar sayılmaz", () => {
  const tasks = [g("a", { subTasks: [{ id: "x", status: "Done" }] })];
  const plan = { "2026-12-21": [s("yok", "Done"), s("a", "Done", "", { subTaskId: "silinmis" }), s("a", "Done", "", { subTaskId: "x" })] };
  assert.equal(S.satirlar(plan, tasks).length, 1);
});

test("saatsiz satır süreye girmez, adede girer; kategori filtresi", () => {
  const tasks = [g("a"), g("b", { category: "Kişisel" })];
  const plan = { "2026-12-21": [s("a", "Done", ""), s("a", "Done", "23:00 - 01:00"), s("b")] };
  const k = S.kategoriDagilimi({ tasks, plan, bugun: "2026-12-23" });
  assert.deepEqual(k[0], { ad: "Okul", planlananDakika: 120, bitenDakika: 120, planlananAdet: 2, bitenAdet: 2 });
  assert.equal(S.kategoriDagilimi({ tasks, plan, bugun: "2026-12-23", kategori: "Kişisel" }).length, 1);
});

test("bitiş günü: completedAt, yoksa biten plan satırı, yoksa bilinmiyor", () => {
  const plan = { "2026-12-01": [s("a", "Done")], "2026-12-08": [s("a", "Done")], "2026-12-30": [s("a", "Done")] };
  assert.equal(S.bitisGunu(g("a", { status: "Done" }), plan, "2026-12-23"), "2026-12-08");
  assert.equal(S.bitisGunu(g("a", { status: "Done", completedAt: new Date(2026, 11, 20, 23, 59).getTime() }), plan, "2026-12-23"), "2026-12-20");
  assert.equal(S.bitisGunu(g("b", { status: "Done" }), plan, "2026-12-23"), null);
  assert.equal(S.bitisGunu(g("a"), plan, "2026-12-23"), null);
  const o = S.ozet({ tasks: [g("a", { status: "Done" }), g("b", { status: "Done" }), g("c", { due: "2026-12-22" }), g("d", { due: "2026-12-23" })], plan, bugun: "2026-12-23", aralik: "tumu" });
  assert.equal(o.bitenGorev, 1);
  assert.equal(o.tarihiBilinmeyen, 1);
  assert.equal(o.geciken, 1);
});

test("boş veri hata vermez", () => {
  const girdi = { tasks: [], plan: {}, bugun: "2026-12-23", aralik: "tumu" };
  assert.deepEqual(S.ozet(girdi).buHafta, { toplam: 0, biten: 0, oran: null });
  assert.equal(S.ozet(girdi).fark, null);
  assert.equal(S.haftalik(girdi).length, 1);
  assert.deepEqual(S.kategoriDagilimi(girdi), []);
  assert.equal(S.gunluk(girdi).every(x => x.sayi === 0), true);
  assert.deepEqual(S.aliskanliklar({ habits: [{ id: "h", title: "Su" }], logs: {}, bugun: "2026-12-23" })[0],
    { id: "h", title: "Su", gun: 0, basari: 0, oran: null, seri: 0 });
});

test("günlük etkinlik bugünde biter", () => {
  const gunler = S.gunluk({ tasks: [g("a")], plan: { "2026-12-22": [s("a", "Done")], "2026-12-25": [s("a", "Done")] }, bugun: "2026-12-23", aralik: 4 });
  assert.equal(gunler[0].key, "2026-11-30");
  assert.equal(gunler.at(-1).key, "2026-12-23");
  assert.equal(gunler.reduce((a, x) => a + x.sayi, 0), 1);
});

test("alışkanlık oranı ve serisi, yıl geçişinde", () => {
  const logs = { h: { "2026-12-30": "done", "2026-12-31": "done", "2027-01-01": "done" } };
  const [a] = S.aliskanliklar({ habits: [{ id: "h", title: "Su" }], logs, bugun: "2027-01-02", aralik: "tumu" });
  assert.equal(a.seri, 3);                        // bugün işaretsizse seri dünden sayılır
  assert.equal(a.gun, 3);
  assert.equal(a.oran, 100);
});
