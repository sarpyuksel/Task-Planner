// firestore.rules: gerçek dosya emülatörde denenir
const test = require("node:test");
const assert = require("node:assert");
const { FS, KURALLAR, kuralYukle, hazirMi } = require("./emulator");

const PROJE = "demo-kural-" + Date.now().toString(36), BEN = "sahip-uid", BASKA = "baska-uid";
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
const jeton = uid => { const s = Math.floor(Date.now() / 1000); return `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub: uid, user_id: uid, aud: PROJE, iss: "https://securetoken.google.com/" + PROJE, iat: s, exp: s + 3600, auth_time: s, firebase: { sign_in_provider: "google.com", identities: {} } })}.`; };
const kok = `projects/${PROJE}/databases/(default)/documents`;
const istek = async (uid, yontem, yol, govde) => (await fetch(`http://${FS}/v1/${kok}${yol}`, { method: yontem, headers: uid ? { Authorization: "Bearer " + (uid === "owner" ? uid : jeton(uid)) } : {}, body: govde && JSON.stringify(govde) })).status;
const yaz = (uid, yol, zaman = true) => istek(uid, "POST", ":commit", { writes: [{ update: { name: kok + yol, fields: { tur: { stringValue: "gorev" } } }, ...(zaman ? { updateTransforms: [{ fieldPath: "guncel", setToServerValue: "REQUEST_TIME" }] } : {}) }] });

test.before(async () => { await hazirMi(); await kuralYukle(PROJE, BEN); assert.equal(await yaz("owner", `/users/${BASKA}/kayitlar/x`), 200); });

test("sahip kendi alanını okur ve yazar", async () => {
  assert.equal(await yaz(BEN, `/users/${BEN}/kayitlar/a`), 200);
  assert.equal(await istek(BEN, "GET", `/users/${BEN}/kayitlar/a`), 200);
  assert.equal(await istek(BEN, "GET", `/users/${BEN}/kayitlar`), 200);
});
test("girişsiz erişim reddedilir", async () => {
  for (const u of [BEN, BASKA]) {
    assert.equal(await istek(null, "GET", `/users/${u}/kayitlar/x`), 403);
    assert.equal(await istek(null, "GET", `/users/${u}/kayitlar`), 403);
    assert.equal(await yaz(null, `/users/${u}/kayitlar/x`), 403);
  }
});
test("başka kullanıcının verisine erişim reddedilir, izinsiz hesap kendi alanını da kullanamaz", async () => {
  assert.equal(await istek(BEN, "GET", `/users/${BASKA}/kayitlar/x`), 403);
  assert.equal(await yaz(BEN, `/users/${BASKA}/kayitlar/x`), 403);
  assert.equal(await istek(BASKA, "GET", `/users/${BEN}/kayitlar/a`), 403);
  assert.equal(await yaz(BASKA, `/users/${BEN}/kayitlar/a`), 403);
  assert.equal(await istek(BASKA, "GET", `/users/${BASKA}/kayitlar/x`), 403);
  assert.equal(await yaz(BASKA, `/users/${BASKA}/kayitlar/x`), 403);
});
test("kalıcı silme, sunucu zamansız yazma ve diğer yollar kapalı", async () => {
  assert.equal(await istek(BEN, "DELETE", `/users/${BEN}/kayitlar/a`), 403);
  assert.equal(await yaz(BEN, `/users/${BEN}/kayitlar/b`, false), 403);
  for (const yol of ["/baska/a", `/users/${BEN}`, `/users/${BEN}/gizli/a`]) {
    assert.equal(await yaz(BEN, yol), 403); assert.equal(await istek(BEN, "GET", yol), 403);
  }
});
test("dosyadaki yer tutucu kimlik değiştirilmeden yayınlanırsa kimse giremez", async () => {
  if (!KURALLAR.includes("BURAYA_KENDI_UID_YAZ")) return;
  const p = await fetch(`http://${FS}/emulator/v1/projects/${PROJE}-2:securityRules`, { method: "PUT", body: JSON.stringify({ rules: { files: [{ name: "firestore.rules", content: KURALLAR }] } }) });
  assert.ok(p.ok);
  const y = await fetch(`http://${FS}/v1/projects/${PROJE}-2/databases/(default)/documents/users/${BEN}/kayitlar`, { headers: { Authorization: "Bearer " + jeton(BEN) } });
  assert.equal(y.status, 403);
});
