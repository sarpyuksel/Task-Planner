// Tarayıcı testlerinin ortak yardımcıları. Bütün veriler uydurmadır.
const { chromium } = require("playwright");
const { sunucuAc } = require("../serve");

const pad = n => String(n).padStart(2, "0");
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function gun(offset) {                          // bu haftanın pazartesisine göre gün anahtarı
  const t = new Date();
  return iso(new Date(t.getFullYear(), t.getMonth(), t.getDate() - ((t.getDay() + 6) % 7) + offset));
}

async function ortam() {
  const sunucu = await sunucuAc();
  let tarayici;
  try { tarayici = await chromium.launch(); }
  catch (e) { tarayici = await chromium.launch({ channel: "msedge" }); }
  return { sunucu, tarayici, async kapat() { await tarayici.close(); await sunucu.kapat(); } };
}

// Yeni bir oturum açar; `depo` yalnızca ilk yüklemede localStorage'a yazılır.
async function sayfaAc(o, depo = {}, secenek = {}) {
  const baglam = await o.tarayici.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, ...secenek });
  const sayfa = await baglam.newPage();
  const hatalar = [];
  sayfa.on("console", m => {
    // Tailwind CDN ve Babel uyarıları "warning" düzeyinde gelir; yalnızca hatalar sayılır
    if (m.type() === "error") hatalar.push(m.text());
  });
  sayfa.on("pageerror", e => hatalar.push(e.message));
  await baglam.addInitScript(d => {
    if (sessionStorage.getItem("__tohum")) return;
    sessionStorage.setItem("__tohum", "1");
    Object.entries(d).forEach(([k, v]) => localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)));
  }, depo);
  await sayfa.goto(o.sunucu.url);
  await sayfa.waitForSelector("#root > *");
  return { sayfa, hatalar, baglam };
}

const oku = (sayfa, anahtar) => sayfa.evaluate(k => JSON.parse(localStorage.getItem(k)), anahtar);
const sekme = (sayfa, ad) => sayfa.locator("aside nav button", { hasText: ad }).click();

const gorev = (id, title, ek = {}) => ({ id, title, category: "Okul", details: "", priority: "Orta", status: "Not Started", due: "", createdAt: 1, subTasks: [], ...ek });
const satir = (id, taskId, ek = {}) => ({ id, taskId, subTaskId: null, time: "09:00 - 11:00", note: "", status: "Not Started", ...ek });

module.exports = { ortam, sayfaAc, oku, sekme, gun, gorev, satir };
