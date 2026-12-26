/* Flow · Firebase web yapılandırması.
   Buradaki değerler gizli değildir (tarayıcıya zaten iner); erişimi firestore.rules sınırlar.
   Servis hesabı anahtarı ya da Gemini anahtarı BURAYA YAZILMAZ. Analytics kullanılmaz.
   Değer null olursa senkron kartı "kurulmadı" der ve uygulama Firebase'e hiç bağlanmaz.
   Testler kendi (emülatör) ayarını önceden verir. */
window.FLOW_FIREBASE = window.FLOW_FIREBASE || {
  apiKey: "AIzaSyAueE-OBw16w8S7qyQnixV_HXsqgw_8LXE",
  authDomain: "task-planner-f17ac.firebaseapp.com",
  projectId: "task-planner-f17ac",
  storageBucket: "task-planner-f17ac.firebasestorage.app",
  messagingSenderId: "671887974254",
  appId: "1:671887974254:web:f5b179cb8c0af7afcfab7f"
};
