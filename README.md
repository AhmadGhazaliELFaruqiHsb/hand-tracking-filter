# ✋ Hand Tracking Filter

Filter kamera berbasis **hand tracking** untuk trend TikTok. Tunjukkan gestur tangan ke webcam, lalu efek muncul di jendela OpenCV secara real-time.

### 👉 Coba langsung di browser: **https://ahmadghazalielfaruqihsb.github.io/hand-tracking-filter/**
Tanpa install apa pun. Buka di Chrome/Edge (laptop atau HP), klik **▶ Mulai kamera**, lalu izinkan akses kamera.

| Gestur | Efek |
|---|---|
| 👎 Jempol ke bawah | 🌧️ Hujan + petir |
| 🫰 Love jari / 🫶 love dua tangan | 💗 **Flying Love**: layar pink + hati neon menyembur dari tangan |
| 🤘 Metal | 🪩 Disko + laser di belakang badan |

Fitur:
- Deteksi tangan **tanpa MediaPipe**: memakai model MediaPipe versi ONNX dari [OpenCV Zoo](https://github.com/opencv/opencv_zoo) yang dijalankan oleh OpenCV. Cocok untuk PC yang memblokir `libmediapipe.dll`, misalnya karena Windows Smart App Control.
- Deteksi berjalan **async** di thread terpisah, jadi tampilan tetap mulus (sekitar 30 fps).
- Kepalan tangan tidak salah terbaca sebagai love.
- Gestur harus stabil beberapa frame sebelum efek muncul.

## 🚀 Cara menjalankan

```bash
git clone https://github.com/AhmadGhazaliELFaruqiHsb/hand-tracking-filter.git
cd hand-tracking-filter
pip install -r requirements.txt
python hand_effects.py
```

1. Di jendela **Pilih Kamera**, tekan **ENTER**. Kalau gambarnya hitam, tekan `n` untuk kamera lain atau `b` untuk ganti backend.
2. Lakukan gestur di depan kamera.

| Tombol | Fungsi |
|---|---|
| `F` | Layar penuh |
| `H` | Sembunyikan teks |
| `S` | Sembunyikan rangka tangan |
| `1` `2` `3` | Tes efek hujan / love / disko |
| `+` `-` | Ukuran jendela |
| `C` | Ganti kamera |
| `Q` | Keluar |

Butuh Python 3.10+ dan webcam. Library yang dipakai hanya `opencv-python` dan `numpy`.

## 📁 Struktur folder

```
hand-tracking-filter/
├── hand_effects.py          # program utama (jalankan file ini)
├── handfx/                  # kode program
│   ├── config.py            # semua pengaturan
│   ├── camera.py            # webcam + jendela "Pilih Kamera"
│   ├── tracker.py           # pelacak tangan & badan (async)
│   ├── gestures.py          # membaca gestur dari 21 titik tangan
│   ├── drawing.py           # rangka tangan & teks
│   └── effects/
│       ├── love.py          # Flying Love
│       ├── rain.py          # hujan + petir
│       └── disco.py         # disko + laser
├── models/                  # model ONNX (OpenCV Zoo)
├── vendor/opencv_zoo/       # kode pembaca model dari OpenCV Zoo
├── web/                     # versi browser (MediaPipe Tasks WASM)
├── docs/TUTORIAL.md         # tutorial lengkap + cara kerja
└── requirements.txt
```

## ⚙️ Pengaturan

Ubah di [`handfx/config.py`](handfx/config.py):

```python
DISPLAY_WIDTH = 960       # ukuran jendela
FIST_GUARD = 0.15         # naikkan kalau kepalan masih terbaca sebagai love
GESTURE_FRAMES = 3        # gestur harus stabil N frame
LOVE_FOUNTAIN = 4         # banyaknya hati yang menyembur
SKELETON_COLOR = (0, 255, 220)   # warna rangka tangan (BGR)
```

## 🌐 Versi browser

- **Online:** https://ahmadghazalielfaruqihsb.github.io/hand-tracking-filter/. Diperbarui otomatis setiap ada push ke `main` (lihat [`.github/workflows/pages.yml`](.github/workflows/pages.yml)).
- **Offline/lokal:** `python web/jalankan.py`. Efeknya dibuka di jendela Edge/Chrome, dan gestur yang aktif tampil di terminal.

- **Mode HP otomatis:** di HP, gambar maksimal 640 px, partikel dikurangi, dan efek disko memakai versi ringan (tanpa siluet badan). Kalau HP masih keberatan (lebih dari 45 ms per frame), deteksi tangan dijalankan tiap 2 frame dan posisi tangan di antaranya ditebak dari arah geraknya. Paksa mode dengan `?hp=1` (mode HP) atau `?hp=0` (mode laptop), `?mask=1` untuk siluet badan di HP, atau `?cpu=1` kalau tangan tidak terdeteksi dengan GPU.

Versi ini memakai MediaPipe Tasks Vision (WebAssembly). Kamera hanya diproses di browser kamu, tidak ada video yang dikirim ke server.

## 📖 Cara kerja

Penjelasan lengkap (deteksi 2 tahap, cara membaca jari, gestur, sistem partikel, glow neon) ada di [docs/TUTORIAL.md](docs/TUTORIAL.md).

## 🙏 Kredit

- Ide & kode awal efek: **Masvinn** ([@mas_vinn2](https://www.tiktok.com/@mas_vinn2)), `gavin-ui.github.io/trend-tiktok/hand_effects.py`
- Inspirasi efek Flying Love: video TikTok [@n4mkee](https://www.tiktok.com/@n4mkee)
- Model & kode pembaca: [OpenCV Zoo](https://github.com/opencv/opencv_zoo) ([Apache 2.0](vendor/opencv_zoo/LICENSE)), berasal dari [MediaPipe](https://github.com/google-ai-edge/mediapipe) (Google, Apache 2.0) dan PP-HumanSeg (PaddleSeg)
