const test = require("node:test");
const assert = require("node:assert");
const C = require("../../js/classify");

const cats = [{ name: "Okul", desc: "ders, sınav, ödev" }, { name: "Yazılım", desc: "kod, proje, hata" }, { name: "Kişisel", desc: "spor, alışveriş, sağlık" }];
const g = (id, category, title, subs = []) => ({ id, category, title, subTasks: subs.map(s => ({ title: s })) });
const tasks = [
  g("1", "Okul", "Otomata vize çalışması", ["DFA soruları"]),
  g("2", "Okul", "Algoritma ödevi"),
  g("3", "Yazılım", "Portfolyo sitesini yayına al", ["React bileşenleri"]),
  g("4", "Yazılım", "API hatasını düzelt"),
  g("5", "Kişisel", "Market alışverişi"),
  g("6", "Kişisel", "Sabah koşusu"),
];
const model = C.egit(tasks, cats);
const kat = metin => { const o = C.oner(model, metin); return o && o.kategori; };

test("Türkçe büyük/küçük harf: İ ve I", () => {
  assert.equal(C.sadelestir("İSTİKLAL"), "istiklal");
  assert.equal(C.sadelestir("IŞIK"), C.sadelestir("ışık"));
  assert.equal(kat("ALIŞVERİŞ LİSTESİ"), "Kişisel");
});

test("ekler farklı olsa da eşleşir", () => {
  assert.equal(kat("Otomatadan sınava hazırlık"), "Okul");
  assert.equal(kat("Ödevleri teslim et"), "Okul");
  assert.equal(kat("React projesinde hataları gider"), "Yazılım");
  assert.equal(kat("Koşuya çık"), "Kişisel");
});

test("kategori açıklaması tek başına öğretir", () => {
  const m = C.egit([], cats);
  assert.equal(C.oner(m, "Spor salonu").kategori, "Kişisel");
});

test("emin değilse öneri vermez", () => {
  assert.equal(kat("Zürafa belgeseli"), null);
  assert.equal(kat(""), null);
  assert.equal(kat("123 ve ile"), null);
  assert.equal(C.oner(C.egit([], []), "herhangi bir şey"), null);
});

test("görevin kendisi eğitimden çıkarılabilir", () => {
  const yalniz = C.egit([g("x", "Kişisel", "Zürafa belgeseli")], cats);
  assert.equal(C.oner(yalniz, "Zürafa belgeseli").kategori, "Kişisel");
  assert.equal(C.oner(yalniz, "Zürafa belgeseli", "x"), null);
});
