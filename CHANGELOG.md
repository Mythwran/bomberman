# Değişiklik Günlüğü (Changelog)

Bu projedeki tüm önemli değişiklikler bu dosyada belgelenir.

## [1.2.0] - 2026-12-13

### Eklendi
- `GEMINI.md`, `CHANGELOG.md` ve `.gitignore` dosyaları projeye eklendi.
- Mobil cihazlarda dikey (portrait) tutuşta gösterilen tam ekran **"Ekranı Yan Çevir"** uyarı katmanı eklendi.
- Tam ekran geçişinde destekleyen tarayıcılarda otomatik yatay ekran kilidi (`screen.orientation.lock('landscape')`) eklendi.

### Değiştirildi
- Mobil oyun deneyimi **yalnızca yatay (landscape-only)** oynanışa geçirildi; dikey (portrait) mobil yerleşim optimizasyonları kaldırılarak sadeleştirildi.
- `manifest.webmanifest` ekran yönü `"landscape"` olarak güncellendi.

## [1.1.0] - 2026-12-13

### Eklendi
- **Sanal Analog Joystick (`shared/touch-pad.js`):** Üç oyunda da multi-touch destekli, parmakla gerçek zamanlı hareket eden ve bırakınca merkeze dönen sanal joystick eklendi.
- **Tam Ekran ve PWA Desteği (`manifest.webmanifest`):** Üç oyunun HUD'una `⛶` Tam Ekran butonu, Android'de oyun başlangıcında otomatik tam ekran ve iOS Safari için *Ana Ekrana Ekle* rehber bildirimi eklendi.

### Değiştirildi
- `BomberMan3` (Carbon), `BomberMan2` (Neon) ve `BomberMan` (Hydrogen) masaüstü üst HUD barları tüm aksiyon butonlarıyla birlikte **tek satır** olacak şekilde yeniden düzenlendi.
- `README.md` başlığı ve **HEMEN OYNA** rozeti ortalanıp sadeleştirildi.

## [1.0.0] - 2026-12-13

### Eklendi
- GitHub Pages canlı yayını için `gh-pages` branch'i oluşturuldu (`main` branch'indeki orijinal kodlar korundu).
- Kök dizinde 3 sürümü tek dokunuşla açan mobil uyumlu sürüm seçici ana sayfa (`index.html`) oluşturuldu.
- Üç sürüme (`BomberMan/`, `BomberMan2/`, `BomberMan3/`) mobil dokunmatik kontroller, HUD navigasyon (`🏠`) ve iOS/Android Web Audio API ses kilidi açıcı eklendi.

## [0.1.0] - 2026-12-13

### Eklendi
- İlk sürüm: `BomberMan/` (v1 Hydrogen), `BomberMan2/` (v2 Neon), `BomberMan3/` (v3 Carbon) ve `README.md` eklendi.
