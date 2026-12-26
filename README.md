# 🎯 Task Planner (Notion Style)

Tamamen tarayıcı üzerinde çalışan, Notion'ın minimalist tasarım dilinden ilham alan kişisel görev ve haftalık planlama uygulaması. 

Bu proje, karmaşık backend kurulumlarına ihtiyaç duymadan, modern frontend teknolojileri kullanılarak veri mimarisinin ve kullanıcı deneyiminin (UX) nasıl optimize edilebileceğini göstermek amacıyla geliştirilmiştir.

## 🔗 Canlı Demo
Uygulamayı hemen test etmek için: **[Live Demo: Task Planner](https://sarpyuksel.github.io/Task-Planner/)**

## ✨ Öne Çıkan Özellikler

- **Single Source of Truth Mimarisi:** Görevler ve haftalık plan arasındaki veri senkronizasyonu tek bir state üzerinden yönetilir. 
- **Inline Editing (Satır İçi Düzenleme):** Tıpkı Notion'daki gibi görev başlıkları, detayları ve alt görevleri (subtasks) ekstra bir forma ihtiyaç duymadan doğrudan üzerlerine tıklanarak düzenlenebilir.
- **Gelişmiş Durum (Status) Yönetimi:** Haftalık plana eklenen aynı görevin farklı günlerdeki kopyaları birbirlerinden bağımsız olarak "In Progress" veya "Done" statülerinde yönetilebilir. 
- **Master Checkbox (Tümünü Bitir):** Ana görev tamamlandığında tek bir tıklama ile tüm alt görevler dahil olmak üzere görev havuzunda ve haftalık planda tamamen "Tamamlandı" olarak işaretlenir.
- **Native Drag & Drop (Sürükle-Bırak):** Görevler haftalık çizelgede gün içi veya günler arası HTML5 Drag & Drop API kullanılarak pürüzsüzce taşınabilir.
- **Side Peek (Detay Paneli):** Sağdan kayarak açılan görev detay paneli sayesinde ana bağlamdan kopmadan alt görevler düzenlenebilir.
- **Modern UX ve Animasyonlar:** Ayrıştırılmış CSS mimarisi ile kart hover (kalkma) efektleri, buton basma (tactile) hissiyatı ve yumuşak geçişli modallar (fade-in) entegre edilmiştir.
- **Gelişim sayfası:** Haftalık tamamlama oranı, planlanan ve biten satırlar, kategori başına süre, günlük etkinlik ısı haritası ve alışkanlık başarı oranları. Grafikler kütüphanesiz SVG ile çizilir; 4 hafta / 12 hafta / tümü ve kategori filtresi vardır.
- **Kategori yönetimi:** Yeniden adlandırma, renk, kısa açıklama, birleştirme ve silerken hedef seçme; hepsi “Geri al” ile döner.
- **Kategori önerisi:** Kendi görevlerinden öğrenen, cihazda ve çevrimdışı çalışan öneri. “Akıllı düzenle” ile toplu inceleme; onaylamadan hiçbir kategori değişmez.
- **İsteğe bağlı Gemini desteği:** Kendi API anahtarınla daha isabetli öneri (aşağıdaki gizlilik notuna bak).
- **PDF çıktısı:** Haftalık plan A4 yatay sayfaya gerçek ölçümle sığdırılır; dolu gün geniş sütun alır, yazı okunmayacak kadar küçülecekse günler sayfalara bölünür. “Bitenleri gizle” ve “Notları gizle” seçenekleri vardır.
- **Veri Kalıcılığı:** Sunucuya ihtiyaç duymadan tüm veriler tarayıcının `LocalStorage` alanında güvenle saklanır.

## 🛠️ Kullanılan Teknolojiler

- **Kütüphane:** React 18 (CDN üzerinden Hook mimarisi kullanılarak)
- **Stil / Arayüz:** Tailwind CSS & Özel CSS3 Animasyonları
- **Veri Yönetimi:** LocalStorage API
- **Etkileşim:** HTML5 Drag and Drop API & React `useRef`
- **Derleme:** Babel (Standalone); `js/` altındaki dosyalar JSX içermeyen klasik betiklerdir
- **Testler:** `node --test` ve Playwright

## 🔒 Yapay zekâ ve gizlilik

- Varsayılan öneri cihazında hesaplanır; hiçbir şey dışarı gönderilmez.
- Gemini yalnızca **Ayarlar**'dan kendi anahtarını girersen kullanılır. Gönderilenler: **görev başlıkları, alt adım başlıkları, kategori adları ve kategori açıklamaları**. Görev açıklamaları, günlük notlar ve adın gönderilmez. Yazarken istek gitmez; yalnızca “Akıllı düzenle” ve “Bağlantıyı test et” istek gönderir.
- **Ücretsiz katmanda Google, gönderilen içeriği ürünlerini geliştirmek için kullanabilir.** ([Fiyatlandırma](https://ai.google.dev/gemini-api/docs/pricing))
- Anahtar yalnızca bu tarayıcıdaki `flow_ai` kaydında durur; JSON yedeğine girmez, `x-goog-api-key` başlığıyla gönderilir. Aynı adresteki (`sarpyuksel.github.io`) başka sayfalar da tarayıcı depolamasını okuyabilir; anahtarı yalnızca Gemini API ile sınırlaman önerilir.
- Model Ayarlar'dan seçilir: Gemini 3.5 Flash-Lite (varsayılan), Gemini 3.8 Flash ya da elle yazılan başka bir ad. İlk ikisi ücretsiz katmanda çalışır; Pro sınıfı modeller faturalandırması açık bir API anahtarı ister ve Google AI Pro aboneliği API kullanımını doğrudan kapsamaz.

## 🚀 Kurulum ve Çalıştırma

Uygulama statik dosyalardan oluşur; build adımı ve sunucu yoktur. React, Babel ve Tailwind CDN'den yüklendiği için internet bağlantısı gerekir.

```bash
git clone https://github.com/sarpyuksel/Task-Planner.git
cd Task-Planner
node tests/serve.js      # http://127.0.0.1:8000
```

Node yoksa `index.html` dosyasını doğrudan tarayıcıda açmak da yeterlidir. Dikkat: farklı adreste açılan sayfanın verisi ayrıdır; canlı sitedeki verini görmek için oradan JSON yedeği alıp yerelde yükle.

### Gemini anahtarı (isteğe bağlı)

1. [Google AI Studio](https://aistudio.google.com/) üzerinden bir API anahtarı oluştur.
2. Uygulamada **Ayarlar → Gemini ile gelişmiş öneri** bölümüne yapıştır, **Kaydet** ve **Bağlantıyı test et**.

Anahtarı hiçbir zaman koda ya da commit'e koyma.

### Testler

```bash
npm install
npx playwright install chromium   # kurulmazsa Microsoft Edge kullanılır
npm test                          # hesap, sınıflandırıcı ve Gemini istemcisi
npm run test:e2e                  # gerçek tarayıcı testleri
```
