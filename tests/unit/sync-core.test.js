// Senkron çekirdeği: gidiş-dönüş, sıra ve birleştirme kuralları (ağ yok)
const test = require("node:test");
const assert = require("node:assert");
const C = require("../../js/sync-core.js");

const KATS = [{ name: "Yazılım", color: "a", text: "b" }, { name: "Okul", color: "c", text: "d" }];
let n = 0; const uid = on => on + "_" + (++n);
const gorev = (id, ek = {}) => ({ id, title: "Görev " + id, category: "Okul", details: "", priority: "Orta", status: "Not Started", due: "", createdAt: 1, subTasks: [], ...ek });
const satir = (id, taskId, ek = {}) => ({ id, taskId, subTaskId: null, time: "", note: "", status: "Not Started", ...ek });
const veri = ek => C.kimlikDuzelt({ cats: KATS, tasks: [], plan: {}, habits: [], logs: {}, ...ek }, uid);
const kopya = x => JSON.parse(JSON.stringify(x));

// Bellekte küçük bir "bulut" ve cihaz modeli
function bulut() { return { belge: {}, no: 0 }; }
function cihaz(d, ad) {
  const c = { ad, d, L: C.belgele(d, {}), G: {}, Z: {}, silinen: new Set(), gorulen: 0 };
  c.duzenle = (fn, t) => { const y = fn(c.d); const L = C.belgele(y, c.L); C.yerelIsle(c.L, L, c.Z, c.silinen, t); c.L = L; c.d = y; };
  c.cek = (b, t = 0) => {
    const gelen = Object.entries(b.belge).filter(([, v]) => v.no > c.gorulen).map(([no, v]) => ({ no, silindi: v.silindi, belge: v.belge, z: v.z, benim: v.cihaz === ad }));
    c.gorulen = b.no;
    const deg = C.birlestir(c, gelen, t);
    c.d = C.durumla(c.L, c.d, x => x, deg);
    return deg;
  };
  c.gonder = b => {
    const isler = C.fark(c.L, c.G, c.silinen);
    isler.forEach(({ no, tip, yol }) => {
      const e = b.belge[no] || { belge: {}, z: {} };
      const v = tip === "yama" ? { ...e, belge: { ...e.belge }, z: { ...e.z } } : { belge: {}, z: {} };
      if (tip === "sil") v.silindi = true;
      else Object.keys(yol).forEach(y => { if (yol[y] === undefined) delete v.belge[y]; else v.belge[y] = yol[y]; if (tip === "yama") v.z[y] = (c.Z[no] || {})[y] || 0; });
      v.no = ++b.no; v.cihaz = ad; b.belge[no] = v;
    });
    C.onayla(c, isler);
    return isler.length;
  };
  c.esitle = b => { c.cek(b); return c.gonder(b); };
  return c;
}
function ikili(d) {                                            // aynı veriyle eşitlenmiş iki cihaz
  const b = bulut(), a = cihaz(d, "pc"); a.gonder(b); a.cek(b);
  const t = cihaz(veri({ cats: [] }), "tel"); t.cek(b);
  return { b, a, t };
}
const durulsun = (b, ...cs) => { for (let i = 0; i < 4; i++) cs.forEach(c => c.esitle(b)); assert.equal(cs.reduce((x, c) => x + c.esitle(b), 0), 0, "döngü: yazma durmuyor"); };
const yamaGorev = (id, ek) => d => ({ ...d, tasks: d.tasks.map(t => t.id === id ? { ...t, ...ek } : t) });
const yamaSatir = (k, id, ek) => d => ({ ...d, plan: { ...d.plan, [k]: d.plan[k].map(i => i.id === id ? { ...i, ...ek } : i) } });

test("veri → belge → veri aynen döner ve ikinci turda değişiklik üretmez", () => {
  const d = veri({
    tasks: [gorev("t1", { completedAt: 5, status: "Done", subTasks: [{ id: "s|1", title: "A", status: "Done", completedAt: 4 }, { id: "s2", title: "B", status: "Not Started" }] }), gorev("t/2")],
    plan: { "2026-01-05": [satir("p1", "t1"), satir("p2", "t/2", { subTaskId: "s2" })], "2026-01-06": [satir("p3", "t1")] },
    habits: [{ id: "h1", title: "Koşu" }], logs: { h1: { "2026-01-05": "done", "2026-01-06": "failed" } },
  });
  const L = C.belgele(d, {});
  assert.deepEqual(C.durumla(L, null), kopya(d));
  const L2 = C.belgele(C.durumla(L, null), L);
  assert.ok(Object.keys(L2).every(k => L2[k] === L[k]));
  const { belge } = C.duzle(C.icIce(L["g_t1"], v => v));      // buluttaki biçim de aynı
  assert.deepEqual(belge, L["g_t1"]);
});

test("sıra: bir taşıma tek yazma üretir, araya ekleme çalışır, yer bitince yeniden numaralanır", () => {
  const o = (no, sira) => ({ no, sira });
  assert.deepEqual(C.siralar([o("a", 1), o("c", 3), o("b", 2)]).filter((s, i) => s !== [1, 3, 2][i]).length, 1);
  assert.deepEqual(C.siralar([o("a", 1), o("x"), o("b", 2)]), [1, 1.5, 2]);
  assert.deepEqual(C.siralar([o("x"), o("a", 1)]), [0, 1]);
  assert.deepEqual(C.siralar([o("a", 1), o("b", 1)]), [1, 1]);                 // eşit sıra kimlikle çözülür
  const s = C.siralar([o("a", 1), o("x"), o("b", 1)]);
  assert.ok(s[0] < s[1] && s[1] < s[2]);
  let dizi = [o("a", 1), o("b", 2)];
  for (let i = 0; i < 200; i++) { dizi.splice(1, 0, o("n" + i)); const r = C.siralar(dizi); dizi = dizi.map((x, j) => o(x.no, r[j])); }
  assert.ok(dizi.every((x, i) => !i || dizi[i - 1].sira < x.sira));
});

test("farklı görevler ve aynı günün farklı satırları: ikisi de korunur", () => {
  const { b, a, t } = ikili(veri({ tasks: [gorev("t1"), gorev("t2")], plan: { g: [satir("p1", "t1"), satir("p2", "t2")] } }));
  a.duzenle(yamaGorev("t1", { title: "pc" }), 10); a.duzenle(yamaSatir("g", "p1", { status: "Done" }), 11);
  t.duzenle(yamaGorev("t2", { title: "tel" }), 12); t.duzenle(yamaSatir("g", "p2", { note: "not" }), 13);
  durulsun(b, a, t);
  for (const c of [a, t]) {
    assert.deepEqual(c.d.tasks.map(x => x.title), ["pc", "tel"]);
    assert.deepEqual(c.d.plan.g.map(x => [x.status, x.note]), [["Done", ""], ["Not Started", "not"]]);
  }
});

test("aynı görevin farklı alanları birleşir; aynı alanda sonradan yazılan kazanır, bağlanma sırası önemsiz", () => {
  for (const once of ["a", "t"]) {
    const x = ikili(veri({ tasks: [gorev("t1", { subTasks: [{ id: "s1", title: "1", status: "Not Started" }, { id: "s2", title: "2", status: "Not Started" }] })] }));
    x.t.duzenle(yamaGorev("t1", { title: "eski", details: "telefondan" }), 10);
    x.t.duzenle(d => yamaGorev("t1", { subTasks: d.tasks[0].subTasks.map(s => s.id === "s1" ? { ...s, status: "Done" } : s) })(d), 11);
    x.a.duzenle(yamaGorev("t1", { title: "yeni" }), 20);
    x.a.duzenle(d => yamaGorev("t1", { subTasks: d.tasks[0].subTasks.map(s => s.id === "s2" ? { ...s, title: "2b" } : s) })(d), 21);
    x[once].esitle(x.b);
    durulsun(x.b, x.a, x.t);
    for (const c of [x.a, x.t]) {
      const g = c.d.tasks[0];
      assert.deepEqual([g.title, g.details, g.subTasks.map(s => s.title + s.status)], ["yeni", "telefondan", ["1Done", "2bNot Started"]]);
    }
  }
});

test("silinen görev, çevrimdışı düzenlenmiş olsa da geri gelmez; silmeyi geri alma çalışır", () => {
  const { b, a, t } = ikili(veri({ tasks: [gorev("t1"), gorev("t2")] }));
  t.duzenle(yamaGorev("t1", { title: "çevrimdışı" }), 99);
  a.duzenle(d => ({ ...d, tasks: d.tasks.filter(x => x.id !== "t1") }), 10); a.esitle(b);
  durulsun(b, t, a);
  assert.deepEqual([a.d.tasks.length, t.d.tasks.length], [1, 1]);
  a.duzenle(d => ({ ...d, tasks: [gorev("t1", { title: "geri" }), ...d.tasks] }), 100);
  durulsun(b, a, t);
  assert.deepEqual(t.d.tasks.map(x => x.title), ["geri", "Görev t2"]);
});

test("onayı kaybolan ekleme başka cihazda silindiyse geri gelmez", () => {
  const b = bulut(), a = cihaz(veri({ tasks: [gorev("t1")] }), "pc"); a.gonder(b);
  a.G = {};                                                                   // onay gelmeden kapanmış
  const t = cihaz(veri({ cats: [] }), "tel"); t.cek(b);
  t.duzenle(d => ({ ...d, tasks: [] }), 5); t.gonder(b);
  a.gorulen = 0; durulsun(b, a, t);
  assert.equal(a.d.tasks.length, 0);
});

test("silinen alt adım, diğer cihazdaki eski düzenlemeyle geri gelmez", () => {
  const { b, a, t } = ikili(veri({ tasks: [gorev("t1", { subTasks: [{ id: "s1", title: "1", status: "Not Started" }] })] }));
  t.duzenle(yamaGorev("t1", { subTasks: [{ id: "s1", title: "değişti", status: "Not Started" }] }), 50);
  a.duzenle(yamaGorev("t1", { subTasks: [] }), 10); a.esitle(b);
  durulsun(b, t, a);
  assert.deepEqual([a.d.tasks[0].subTasks, t.d.tasks[0].subTasks], [[], []]);
});

test("aynı güne iki taraftan ekleme, sıralama ve güne taşıma birleşir", () => {
  const { b, a, t } = ikili(veri({ tasks: [gorev("t1")], plan: { g1: [satir("p1", "t1"), satir("p2", "t1"), satir("p3", "t1")] } }));
  a.duzenle(d => ({ ...d, plan: { g1: [d.plan.g1[2], d.plan.g1[0], d.plan.g1[1], satir("a", "t1")] } }), 10);
  t.duzenle(d => ({ ...d, plan: { g1: [d.plan.g1[0], d.plan.g1[2], satir("b", "t1")], g2: [d.plan.g1[1]] } }), 11);
  durulsun(b, a, t);
  assert.deepEqual(a.d.plan, t.d.plan);
  assert.deepEqual(a.d.plan.g1.map(x => x.id), ["p3", "p1", "a", "b"]);
  assert.deepEqual(a.d.plan.g2.map(x => x.id), ["p2"]);
});

test("alışkanlık: aynı alışkanlığın farklı günleri birleşir, işaret kaldırma taşınır", () => {
  const { b, a, t } = ikili(veri({ habits: [{ id: "h1", title: "Koşu" }], logs: { h1: { "2026-01-01": "done" } } }));
  a.duzenle(d => ({ ...d, logs: { h1: { ...d.logs.h1, "2026-01-02": "done" } } }), 10);
  t.duzenle(d => ({ ...d, logs: { h1: { "2026-01-03": "failed" } } }), 11);
  durulsun(b, a, t);
  assert.deepEqual(a.d.logs, { h1: { "2026-01-02": "done", "2026-01-03": "failed" } });
  assert.deepEqual(t.d.logs, a.d.logs);
});

test("kategori: ad değişince diğer cihazda çevrimdışı eklenen görev yeni ada geçer; çift ad teke iner", () => {
  const { b, a, t } = ikili(veri({ tasks: [gorev("t1")] }));
  a.duzenle(d => ({ ...d, cats: d.cats.map(c => c.name === "Okul" ? { ...c, name: "Üniversite" } : c), tasks: d.tasks.map(x => ({ ...x, category: "Üniversite" })) }), 10);
  a.duzenle(d => ({ ...d, cats: [...d.cats, { id: "k_a", name: "Spor", color: "x", text: "y" }] }), 11);
  t.duzenle(d => ({ ...d, tasks: [gorev("t9"), ...d.tasks], cats: [...d.cats, { id: "k_b", name: "spor", color: "z", text: "y" }] }), 12);
  a.esitle(b); durulsun(b, t, a);
  for (const c of [a, t]) {
    assert.ok(c.d.tasks.every(x => x.category === "Üniversite"));
    assert.equal(c.d.cats.filter(k => k.name.toLowerCase() === "spor").length, 1);
  }
  assert.deepEqual(a.d.cats, t.d.cats);
});

test("kimlikler: aynı kimlikli satırlar ayrılır, adı aynı kategori iki cihazda aynı kimliği alır", () => {
  const d = veri({ tasks: [gorev("t1")], plan: { g1: [satir("p", "t1")], g2: [satir("p", "t1")] } });
  assert.notEqual(d.plan.g1[0].id, d.plan.g2[0].id);
  assert.equal(Object.keys(C.belgele(d, {})).filter(k => k.startsWith("p_")).length, 2);
  assert.deepEqual(veri().cats.map(c => c.id), veri().cats.map(c => c.id));
});

test("boş cihaz: varsayılanlar veri sayılmaz, kullanıcı girdisi sayılır", () => {
  const h = [{ id: "habit_1", title: "Su iç (2.5 L)" }];
  assert.ok(C.bosMu(veri({ habits: h }), KATS));
  assert.ok(C.bosMu(veri({ habits: h, plan: { g: [] }, logs: { habit_1: {} } }), KATS));
  assert.ok(!C.bosMu(veri({ habits: h, logs: { habit_1: { "2026-01-01": "done" } } }), KATS));
  assert.ok(!C.bosMu(veri({ tasks: [gorev("a")] }), KATS));
  assert.ok(!C.bosMu(veri({ cats: [...KATS, { name: "Spor", color: "x", text: "y" }] }), KATS));
  const a = C.varsayilanlariAyikla(veri({ habits: h, tasks: [gorev("a")] }), KATS);
  assert.deepEqual([a.cats.map(c => c.name), a.habits], [["Okul"], []]);
});

test("rastgele düzenlemelerde iki cihaz aynı veride buluşur ve yazma durur", () => {
  let tohum = 7; const r = k => (tohum = (tohum * 1103515245 + 12345) % 2147483648) % k;
  for (let tur = 0; tur < 60; tur++) {
    const { b, a, t } = ikili(veri({ tasks: [gorev("t1"), gorev("t2"), gorev("t3")], plan: { g1: [satir("p1", "t1"), satir("p2", "t2")], g2: [satir("p3", "t3")] }, habits: [{ id: "h", title: "H" }] }));
    for (let i = 0; i < 25; i++) {
      const c = r(2) ? a : t, z = 100 + i, g = "g" + (1 + r(2));
      const is = [
        d => d.tasks.length ? yamaGorev(d.tasks[r(d.tasks.length)].id, { title: "b" + i, status: ["Done", "Not Started"][r(2)] })(d) : d,
        d => ({ ...d, tasks: d.tasks.filter((_, j) => j !== r(6)) }),
        d => ({ ...d, tasks: [gorev("n" + tur + "_" + i), ...d.tasks] }),
        d => ({ ...d, plan: { ...d.plan, [g]: [...(d.plan[g] || [])].reverse() } }),
        d => ({ ...d, plan: { ...d.plan, [g]: [...(d.plan[g] || []), satir("y" + tur + "_" + i, "t1")] } }),
        d => ({ ...d, plan: { ...d.plan, [g]: (d.plan[g] || []).slice(1) } }),
        d => ({ ...d, logs: { ...d.logs, h: { ...(d.logs.h || {}), ["2026-01-0" + (1 + r(5))]: ["done", "failed"][r(2)] } } }),
      ][r(7)];
      c.duzenle(is, z);
      if (!r(4)) c.esitle(b);
    }
    durulsun(b, a, t);
    const dolu = d => ({ ...d, plan: Object.fromEntries(Object.entries(d.plan).filter(e => e[1].length)) });
    assert.deepEqual(dolu(a.d), dolu(t.d));
  }
});
