# GEMINI.md — Proje Rehberi

Bu dosya, **Bomberman Arcade Koleksiyonu** projesinde çalışan yapay zeka asistanları ve geliştiriciler için mimari özet, branch kuralları ve teknik standartları tanımlar.

## Proje Genel Bakışı
Sıfır harici bağımlılıkla (**Vanilla HTML5 Canvas 2D + CSS3 + ES6+ JavaScript + Web Audio API**) geliştirilmiş 3 farklı Bomberman sürümünü tek repoda barındıran statik web oyun koleksiyonudur.

## Dizin Yapısı
- `BomberMan/` — **v1 (Hydrogen):** `15×13` karo (`720×624`), klasik tek oyunculu kampanya, temel güçlendirmeler (`+Bomba`, `+Menzil`, `+Hız`).
- `BomberMan2/` — **v2 (Neon):** `15×13` karo (`720×624`), 180 saniye geri sayım, 3 düşman tipi, ekstra can güçlendirmesi, parçacık efektleri.
- `BomberMan3/` — **v3 (Carbon):** `13×11` karo (`832×704`), 5 bölümlük kampanya + 2P VS Arena, bomba tekmeleme (`KICK`), köşe kaydırma (corner-assist), 3 kademeli tehlikeden kaçan düşman AI, ekran sarsıntısı ve Sudden Death.
- `shared/touch-pad.js` — *(yalnızca `gh-pages`)* Android/iOS çoklu dokunma destekli sanal analog joystick, bomba butonu, Fullscreen API + `landscape` ekran yönü kilidi ve Web Audio API ses kilidi açıcı ortak modül.
- `index.html` — *(yalnızca `gh-pages`)* GitHub Pages kök sürüm seçici giriş sayfası.
- `manifest.webmanifest` — *(yalnızca `gh-pages`)* Yatay (`landscape`) ve tam ekran (`fullscreen`) PWA manifest dosyası.

## Branch Stratejisi
- **`main`**: Orijinal, masaüstü odaklı ham oyun kodları burada korunur. Oyun dosyaları (`BomberMan/`, `BomberMan2/`, `BomberMan3/`) üzerinde mobil veya yayın odaklı değişiklikler `main` branch'ine işlenmez; yalnızca genel repo dokümantasyonu (`README.md`, `GEMINI.md`, `CHANGELOG.md`, `.gitignore`) güncellenebilir.
- **`gh-pages`**: GitHub Pages üzerinden canlı yayınlanan üretim branch'idir. Mobil sanal joystick, yatay (landscape-only) ekran kilidi, tam ekran/PWA desteği ve sürüm seçici ana sayfa burada geliştirilir.

## Teknik ve Tasarım Kuralları
1. **Sıfır Bağımlılık:** Harici npm paketi, derleyici (bundler) veya harici CDN ses/görsel varlığı ekleme. Tüm grafikler Canvas 2D ile, tüm sesler Web Audio API ile prosedürel üretilir.
2. **Masaüstü HUD:** Her üç oyunda da masaüstü görünümde üst HUD barı kesinlikle **tek satır** (`flex-wrap: nowrap`) kalmalı, hiçbir aksiyon butonu alt satıra taşmamalıdır.
3. **Mobil Yatay (Landscape-Only) Kuralı:**
   - Telefon/tabletlerde oyun yalnızca **yatay** modda oynatılır (sol: sanal joystick, orta: maksimum alanlı Canvas, sağ: Bomba butonu, üst: tek satır ince HUD).
   - Dikey (portrait) yerleşim için ekstra mobil optimizasyon yapılmaz; cihaz dikey tutulduğunda tam ekran **"Ekranı Yan Çevir"** uyarı katmanı gösterilir ve dokunmatik girdiler sıfırlanır.
   - Tam ekran için destekleyen tarayıcılarda Fullscreen API (`navigationUI: 'hide'`) + `screen.orientation.lock('landscape')`, iOS Safari için PWA (`manifest.webmanifest` + *Ana Ekrana Ekle*) desteklenir.
4. **Gizlilik & Hijyen:** Repo herkese açıktır (`public`). Kod, yorum veya dokümantasyon içine kesinlikle yerel mutlak dosya yolları, kullanıcı adları veya makineye özel bilgiler yazma.

## Değişiklik Süreci
- Her anlamlı sürüm veya özellik değişikliğinde `CHANGELOG.md` dosyasını güncelle.
- Yerel doğrulama için proje kökünden statik sunucu (`python -m http.server`) açıp tüm JS dosyalarında sözdizimi (`node --check`) ve tarayıcı kontrollerini (masaüstü, mobil dikey uyarı, mobil yatay oynanış) doğrula.
