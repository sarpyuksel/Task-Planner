// Senkron testlerinin ortak yardımcıları (Firebase emülatörü ister). Her test kendi projesinde ve kendi hesabıyla çalışır.
const fs = require("node:fs");
const path = require("node:path");
const { sayfaAc, gun, gorev, satir, oku, sekme } = require("../e2e/ortak");

const FS = "127.0.0.1:8085", AUTH = "127.0.0.1:9099";
const KURALLAR = fs.readFileSync(path.join(__dirname, "../../firestore.rules"), "utf8");
const YER_TUTUCU = /uid == '[^']*'/;

async function hazirMi() {
  try { await fetch(`http://${FS}/`); await fetch(`http://${AUTH}/`); }
  catch (e) { throw new Error("Firebase emülatörü çalışmıyor. `npm run test:senkron` ile başlat (Java 25+ gerekir)."); }
}
async function kuralYukle(proje, uid) {
  if (!YER_TUTUCU.test(KURALLAR)) throw new Error("firestore.rules içinde kimlik satırı bulunamadı");
  const content = KURALLAR.replace(YER_TUTUCU, `uid == '${uid}'`);
  const y = await fetch(`http://${FS}/emulator/v1/projects/${proje}:securityRules`, { method: "PUT", body: JSON.stringify({ rules: { files: [{ name: "firestore.rules", content }] } }) });
  if (!y.ok) throw new Error(await y.text());
}
async function hesapAc(uid) {
  const email = uid + "@ornek.test";
  const y = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/projects/demo-flow/accounts:batchCreate`, {
    method: "POST", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
    body: JSON.stringify({ users: [{ localId: uid, email, emailVerified: true, displayName: uid, providerUserInfo: [{ providerId: "google.com", rawId: "g" + uid, email, displayName: uid }] }] }) });
  const j = await y.json();
  if (!y.ok || (j.error || []).length) throw new Error(JSON.stringify(j));
}

let no = 0;
async function kurulum(ad) {                                   // yeni proje + izinli hesap
  await hazirMi();
  const ek = `${ad}-${Date.now().toString(36)}${++no}`;
  const k = { proje: "demo-" + ek, uid: "u-" + ek };
  await hesapAc(k.uid); await kuralYukle(k.proje, k.uid);
  return k;
}
const ayar = k => ({ apiKey: "sahte", projectId: k.proje, authDomain: "demo.test", appId: "demo", emulator: { auth: "http://" + AUTH, firestore: FS.split(":").map((x, i) => i ? +x : x) } });

const MASAUSTU = {}, TELEFON = { viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true };
// Kurulu ama bağlanmamış cihaz
async function cihaz(o, k, depo = {}, secenek = MASAUSTU) {
  const c = await sayfaAc(o, { flow_name: "Deneme Kişi", ...depo }, secenek);
  await c.baglam.addInitScript(a => { window.FLOW_FIREBASE = a; }, ayar(k));
  await c.sayfa.reload();
  await c.sayfa.waitForSelector("#root > *");
  c.baglam.on("response", async r => {                          // reddedilen istekler günlükte açıklamasıyla görünsün
    if (r.status() < 400) return;
    const govde = await r.text().catch(() => "?"), q = r.request();
    console.log("  [http " + r.status() + "]", q.method(), r.url().slice(0, 420), "|", govde.slice(0, 200).replace(/\s+/g, " "), "|", (q.postData() || "").slice(0, 160));
  });
  c.telefon = secenek === TELEFON;
  c.git = async sekmeAdi => {
    if (c.telefon) { await c.sayfa.getByRole("button", { name: "Menü" }).click(); await c.sayfa.locator(".anim-in .nav-item", { hasText: sekmeAdi }).click(); }
    else await sekme(c.sayfa, sekmeAdi);
  };
  c.oku = a => oku(c.sayfa, a);
  c.durum = (d, timeout = 15000) => c.sayfa.locator(`[data-senkron="${d}"]:visible`).waitFor({ timeout });
  c.bekle = async (anahtar, fn, ms = 12000) => {
    const son = Date.now() + ms; let v;
    for (;;) {
      v = await c.oku(anahtar);
      if (v && fn(v)) return v;
      if (Date.now() > son) throw new Error(`beklenen değişiklik gelmedi (${anahtar}): ${JSON.stringify(v).slice(0, 600)}`);
      await new Promise(r => setTimeout(r, 50));
    }
  };
  return c;
}
// Gerçek açılır pencere akışı: emülatörün giriş sayfasında hesabı seçer
async function girisYap(c, uid) {
  await c.git("Ayarlar");
  const ac = c.sayfa.getByRole("button", { name: "Senkronu aç" });
  if (await ac.count()) await ac.click();
  const dugme = c.sayfa.getByRole("button", { name: "Google ile giriş yap" });
  const [pencere] = await Promise.all([c.sayfa.waitForEvent("popup"), dugme.click()]);
  // Emülatörün sayfası betiğini yüklemeden gelen tıklamayı yutar
  await pencere.waitForLoadState("load");
  const kapandi = ms => pencere.isClosed() ? true : pencere.waitForEvent("close", { timeout: ms }).then(() => true, () => pencere.isClosed());
  for (let i = 0; i < 3; i++) {
    await pencere.getByText(uid + "@ornek.test").first().click({ timeout: 4000 }).catch(() => {});
    if (await kapandi(4000)) return;
  }
  throw new Error("giriş penceresi kapanmadı: " + (await pencere.locator("body").innerText()).slice(0, 300));
}
// Sunucudaki belgeler (kuralları atlayan yönetici erişimi)
async function buluttaki(k, uid = k.uid) {
  const y = await fetch(`http://${FS}/v1/projects/${k.proje}/databases/(default)/documents/users/${uid}/kayitlar?pageSize=1000`, { headers: { Authorization: "Bearer owner" } });
  const coz = v => "mapValue" in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([a, b]) => [a, coz(b)])) : Object.values(v)[0];
  return Object.fromEntries(((await y.json()).documents || []).map(d => [d.name.split("/").pop(), coz({ mapValue: { fields: d.fields } })]));
}
const canli = b => Object.keys(b).filter(k => !b[k].silindi).sort();

module.exports = { FS, KURALLAR, kuralYukle, kurulum, hesapAc, cihaz, girisYap, buluttaki, canli, TELEFON, MASAUSTU, gun, gorev, satir, hazirMi };
