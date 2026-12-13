# 💣 Bomberman Arcade Koleksiyonu

> Tarayıcıda sıfır bağımlılıkla (Vanilla HTML5 Canvas + CSS + Web Audio API) çalışan 3 farklı **Bomberman** sürümünü tek bir repoda toplayan deneysel oyun koleksiyonu.

<div align="center">

### 🕹️ Hemen Tarayıcıda Oyna (Masaüstü • Android • iOS)

[![HEMEN OYNA](https://img.shields.io/badge/%F0%9F%92%A3%20HEMEN%20OYNA-ff6b35?style=for-the-badge)](https://mythwran.github.io/bomberman/)

</div>

| Sürüm | Model | Öne Çıkan Özellik | Doğrudan Link |
| :--- | :--- | :--- | :--- |
| **🔥 v3 — Carbon** *(Önerilen)* | Gemini 4 Carbon (Low) | Bomba tekmeleme, 3 kademeli AI, 2P VS Arena | **[Oyna →](https://mythwran.github.io/bomberman/BomberMan3/)** |
| **🟣 v2 — Neon** | Gemini 4 Neon (Low) | 180 sn geri sayım, ekstra can, 3 düşman tipi | **[Oyna →](https://mythwran.github.io/bomberman/BomberMan2/)** |
| **🟠 v1 — Hydrogen** | Gemini 4 Hydrogen (Low) | Klasik sade arcade deneyimi | **[Oyna →](https://mythwran.github.io/bomberman/BomberMan/)** |

> 📱 **Mobil Uyumluluk (`gh-pages` branch):** Her üç sürümde de Android ve iOS tarayıcıları için **yatay (landscape)** modda çalışan sanal analog joystick, multi-touch Bomba butonu ve tek dokunuşla tam ekran modu (iOS'ta *Ana Ekrana Ekle* PWA desteği) aktiftir. Orijinal değişiklik yapılmamış kodlar `main` branch'inde korunmaktadır.

---

Her sürüm, farklı bir yapay zeka modeliyle sıfırdan geliştirilmiş olup kendi oynanış hissiyatını, görsel dilini ve mekaniklerini sunar.

---

## 📁 Repo Yapısı

```text
bomberman/
├── BomberMan/     # 🟠 v1 — Gemini 4 Hydrogen (Low)
├── BomberMan2/    # 🟣 v2 — Gemini 4 Neon (Low)
├── BomberMan3/    # 🔥 v3 — Gemini 4 Carbon (Low)
└── README.md
```

---

## 🎮 Sürümler

### 1. 🟠 `BomberMan/` — *Gemini 4 Hydrogen (Low)*
Klasik arcade ruhuna sadık, sade ve akıcı ilk sürüm.

- **Izgara & Sahne:** `15 × 13` karo (`720 × 624` Canvas)
- **Oynanış:** Tek oyunculu kampanya; tuğlaları patlat, tüm düşmanları temizle ve gizli çıkış kapısına ulaş.
- **Güçlendirmeler:**
  - 💣 **+Bomba:** Aynı anda bırakılabilen bomba sayısını artırır.
  - 🔥 **+Menzil:** Patlama alevinin menzilini uzatır.
  - ⚡ **+Hız:** Karakter hareket hızını artırır.
- **Ses:** Web Audio API tabanlı retro ton sentezleyicisi (`M` ile sessize alma, `P` ile duraklatma).

---

### 2. 🟣 `BomberMan2/` — *Gemini 4 Neon (Low)*
HUD bilgisini, zaman baskısını ve hayatta kalma mekaniklerini genişleten ikinci sürüm.

- **Izgara & Sahne:** `15 × 13` karo (`720 × 624` Canvas)
- **Yeni Eklenenler:**
  - ⏱️ **180 Saniyelik Geri Sayım:** Süre yönetimi ile artan tempo.
  - 👾 **Canlı Düşman Sayacı:** HUD üzerinde kalan düşman takibi.
  - ❤️ **Ekstra Can Güçlendirmesi:** `bomb`, `range` ve `speed` güçlendirmelerine ek olarak can kazanma.
  - 📋 **Alt Bilgi Efsanesi (Legend):** Güçlendirmeler ve çıkış kapısı için hızlı görsel rehber.
- **Ses:** Modüler `SoundFX` sınıfı ile retro ses efektleri.

---

### 3. 🔥 `BomberMan3/` — *Gemini 4 Carbon (Low)*
En kapsamlı sürüm; geliştirilmiş fizik, 2 oyunculu düello modu ve akıllı düşman yapay zekası içerir.

- **Izgara & Sahne:** `13 × 11` geniş ölçekli karo (`832 × 704` Canvas, `64px` karolar)
- **Oyun Modları:**
  - 🧑‍🚀 **1 Oyuncu (5 Bölümlük Kampanya):** Bölümler ilerledikçe zorlaşan düşman kombinasyonları.
  - ⚔️ **2 Oyuncu (VS Arena):** Aynı klavyede (`WASD + Space` vs `Yön Tuşları + Enter/Shift`) karşılıklı düello + botlar.
- **Gelişmiş Mekanikler:**
  - 👟 **Bomba Tekmeleme (`KICK`):** Bırakılan bombaları koridor boyunca ittirip fırlatma.
  - 🧲 **Köşe Kaydırma (Corner-Assist) Fiziği:** Blok köşelerine takılmadan akıcı dönüş ve koridor hizalama.
  - 💥 **Zincirleme Patlamalar & Ekran Sarsıntısı:** Bir bombanın diğerini tetiklemesi, parçacık efektleri ve *Sudden Death* modu.
  - 🧠 **3 Kademeli Düşman Yapay Zekası:** Devriye gezen, patlama menzilinden kaçan ve oyuncuyu kovalayan düşman tipleri.
  - 📱 **Dokunmatik Kontroller:** Mobil / dar ekranlar için otomatik görünen D-Pad ve bomba butonu.

---

## 🕹️ Kontroller

| Eylem | 1. Oyuncu | 2. Oyuncu *(BomberMan3 VS)* |
| :--- | :--- | :--- |
| **Hareket** | `W` `A` `S` `D` *(veya 1P modda Yön Tuşları)* | `↑` `↓` `←` `→` |
| **Bomba Bırak** | `Space` | `Enter` / `Sağ Shift` |
| **Duraklat** | `P` *(veya `Esc`)* | — |
| **Sesi Aç/Kapat** | `M` | — |
| **Yeniden Başlat** | `R` *(BomberMan3)* | — |

---

## 🚀 Nasıl Çalıştırılır?

Herhangi bir derleme veya paket kurulumu gerektirmez:

1. İstediğiniz sürümün klasörüne girin (`BomberMan/`, `BomberMan2/` veya `BomberMan3/`).
2. `index.html` dosyasını doğrudan tarayıcıda açın **veya** yerel bir sunucu başlatın:

```bash
python -m http.server 8000
```

Ardından tarayıcıdan `http://localhost:8000/BomberMan3/` (veya diğer klasörler) adresine gidin.

---

## 🛠️ Kullanılan Teknolojiler

- **HTML5 Canvas 2D** — Harita, karakter, patlama ve parçacık çizimi
- **Vanilla JavaScript (ES6+)** — Oyun döngüsü, çarpışma fiziği ve yapay zeka
- **Web Audio API** — Harici ses dosyası gerektirmeyen prosedürel ses efektleri
- **CSS3** — Retro-modern arcade HUD ve duyarlı arayüz
