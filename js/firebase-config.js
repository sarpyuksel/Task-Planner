/* Flow · Firebase web yapılandırması.
   Buradaki değerler gizli değildir (tarayıcıya zaten iner); erişimi firestore.rules sınırlar.
   Servis hesabı anahtarı ya da Gemini anahtarı BURAYA YAZILMAZ.
   null iken senkron kartı "kurulmadı" der ve uygulama Firebase'e hiç bağlanmaz. */
window.FLOW_FIREBASE = window.FLOW_FIREBASE || null;
/* Kurulum (README → Cihazlar arası senkron). Yukarıdaki satırın yerine:
window.FLOW_FIREBASE = window.FLOW_FIREBASE || {
  apiKey: "…",
  authDomain: "PROJE.firebaseapp.com",
  projectId: "PROJE",
  appId: "…"
};
*/
