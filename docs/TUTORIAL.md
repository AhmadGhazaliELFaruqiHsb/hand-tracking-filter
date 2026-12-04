# Tutorial Trend Hand Tracking Filter

Kamera membaca tanganmu, lalu muncul efek sesuai gestur, di **jendela Python (OpenCV)** seperti di video TikTok.

| Gestur | Efek |
|---|---|
| 👎 Jempol ke bawah (4 jari lain ditekuk) | Hujan + petir |
| 🫰 Love jari (ujung jempol & telunjuk ketemu, terangkat) | **Flying Love**: hati neon pink menyembur |
| 🫶 Love dua tangan (bentuk hati) | Flying Love lebih heboh |
| 🤘 Metal (telunjuk & kelingking berdiri) | Disko + laser di belakang badan |

---

## Bagian 1 — Cara menjalankan

### Cara 1: dari terminal (seperti di video)
1. Buka folder project (folder yang berisi `hand_effects.py`) di **VS Code** (File → Open Folder).
2. Buka terminal: **Ctrl + `** (tombol di bawah Esc).
3. Ketik:
```powershell
python hand_effects.py
```

### Cara 2: tombol ▶ di VS Code
Buka file `hand_effects.py`, lalu klik tombol **▶ Run Python File** di kanan atas.

### Setelah jalan
1. Muncul jendela **Pilih Kamera**. Kalau gambarnya sudah benar, tekan **ENTER**.
   Kalau hitam atau salah kamera: tekan `n` (kamera berikutnya) atau `b` (ganti backend).
2. Muncul jendela **Hand Tracking Filter - Flying Love**. Lakukan gestur.
3. Terminal menampilkan efek yang aktif, contohnya `[12:20:06] Flying Love aktif (Kiri: Love)`.

### Tombol di jendela
| Tombol | Fungsi |
|---|---|
| `F` | Layar penuh |
| `H` | Sembunyikan/tampilkan teks deteksi (sembunyikan sebelum rekam) |
| `S` | Sembunyikan/tampilkan rangka tangan kuning |
| `1` / `2` / `3` | Tes efek hujan / love / disko tanpa gestur (tekan lagi untuk mematikan) |
| `+` / `-` | Perbesar / perkecil jendela |
| `C` | Ganti kamera |
| `Q` | Keluar |

### Tips rekam untuk TikTok
- Rekam layar pakai **Win + Alt + R**, lalu tekan lagi untuk berhenti. Hasilnya ada di `Videos\Captures`.
- Tekan `H` lalu `F` sebelum merekam supaya layar bersih.
- Tambahkan lagu lewat menu **Sound** di TikTok saat upload.
- Ruangan terang = gestur lebih cepat terbaca.

---

## Bagian 2 — Isi folder

```
hand-tracking-filter/
├── hand_effects.py          ← program utama (jalankan file ini)
├── handfx/                  ← kode program, dipecah per bagian
│   ├── config.py            ← SEMUA pengaturan (ubah di sini)
│   ├── camera.py            ← buka webcam + jendela "Pilih Kamera"
│   ├── tracker.py           ← pelacak tangan & badan (async, tanpa MediaPipe)
│   ├── gestures.py          ← membaca gestur dari 21 titik tangan
│   ├── drawing.py           ← gambar rangka tangan & teks
│   └── effects/
│       ├── love.py          ← Flying Love
│       ├── rain.py          ← hujan + petir
│       └── disco.py         ← disko + laser
├── models/                  ← model AI (ONNX) dari OpenCV Zoo
├── vendor/opencv_zoo/       ← kode pembaca model dari OpenCV Zoo (Apache 2.0)
├── web/                     ← versi browser (cadangan): jalankan.py / JALANKAN.bat
├── docs/TUTORIAL.md         ← tutorial ini
└── requirements.txt         ← opencv-python, numpy
```

### Kenapa tidak pakai MediaPipe langsung?
Kode asli Masvinn memakai `import mediapipe`. Di PC ini, **Smart App Control** Windows memblokir file `libmediapipe.dll`.
Solusinya: model MediaPipe yang sama sudah diubah ke format **ONNX** oleh proyek OpenCV Zoo, dan bisa dijalankan oleh **OpenCV** sendiri (`cv2.dnn`), yang tidak diblokir.
Hasilnya sama: 21 titik per tangan dengan urutan yang sama seperti MediaPipe.

Kalau dipakai di PC lain, cukup:
```powershell
pip install opencv-python numpy
```

---

## Bagian 3 — Cara kerjanya (biar paham)

### 1. Kamera → frame
`cv2.VideoCapture` mengambil gambar dari webcam sekitar 30 kali per detik. Setiap gambar disebut **frame**, dan semua efek digambar ulang di setiap frame.
```python
ok, raw = cap.read()
raw = cv2.flip(raw, 1)      # dibalik seperti cermin
```

### 2. Deteksi tangan: 2 tahap (`handfx/tracker.py`)
1. **Palm detection**: model mencari *telapak tangan* di seluruh gambar (input 192×192).
2. **Hand landmark**: untuk tiap telapak, gambar dipotong dan diputar tegak, lalu model kedua mencari **21 titik** (input 224×224).

```
        8   12  16  20      ← ujung jari (TIPS)
        |   |   |   |
   4    6   10  14  18      ← ruas tengah (PIPS)
    \   |   |   |   |
     2  5---9---13--17
      \ |           /
        0 (pergelangan)
```
4 = ujung jempol, 8 = ujung telunjuk, 0 = pergelangan. Nilai x dan y ada di antara 0 dan 1.

**Async (thread terpisah):** deteksi berjalan di thread lain (`AsyncTracker`). Jendela tidak menunggu deteksi selesai, jadi tetap mulus (sekitar 30 fps).
**Penghalusan:** posisi titik dirata-rata dengan frame sebelumnya (`smooth=0.55`) supaya rangka tidak bergetar.

### 3. Jari berdiri atau menekuk?
Jari berdiri = **ujung jari lebih jauh dari pergelangan daripada ruas tengahnya**.
```python
def fingers_up(lm):
    up = [dist(lm[4], lm[17]) > dist(lm[3], lm[17])]          # jempol
    for tip, pip in zip(TIPS[1:], PIPS[1:]):
        up.append(dist(lm[tip], lm[0]) > dist(lm[pip], lm[0]))
    return up   # [False, True, False, False, True] = metal 🤘
```

### 4. Dari jari → gestur
- **Metal** = telunjuk & kelingking berdiri, tengah & manis menekuk.
- **Jempol bawah** = titik 4 di bawah 3 di bawah 2, dan jari lain menekuk.
- **Love jari** = ujung jempol (4) & telunjuk (8) berdekatan, jari lain menekuk, **dan keduanya terangkat di atas pangkal telunjuk**.
- **Love 2 tangan** = jempol kiri ketemu jempol kanan, telunjuk kiri ketemu telunjuk kanan, dan ada "lubang" hati di tengahnya.

**Kenapa kepalan tidak memicu love?** Saat mengepal, ujung jempol juga menempel di telunjuk. Bedanya, ujung telunjuk **melengkung masuk ke telapak**. Fungsi `height_above_knuckle` mengukur seberapa tinggi ujung jari dari pangkal telunjuk, searah telapak tangan, jadi tetap jalan walau tangan miring.
Gestur juga harus terbaca **3 frame berturut-turut** (`GESTURE_FRAMES`) supaya salah baca sekejap tidak memunculkan efek.

### 5. Efek = gambar di atas frame
- **Hujan**: daftar tetesan `[x, y, kecepatan, panjang]`. Setiap frame y bertambah (jatuh) dan digambar dengan `cv2.line`.
- **Petir**: garis zig-zag acak, plus layar dibuat putih sebentar (flash).
- **Flying Love** (meniru video @n4mkee):
  1. Layar diberi warna pink dengan blend *screen* (`cv2.LUT`, sangat cepat), dan tepinya bersinar pink.
  2. **Partikel hati** menyembur ke atas dari tangan. Tiap hati punya posisi, kecepatan, umur, dan memudar di akhir.
  3. Hati kecil melayang di seluruh layar, dan cincin love membesar setiap 0,45 detik.
  4. **Glow neon**: semua hati digambar di layer hitam, layer itu di-blur lalu ditambahkan ke gambar (`cv2.add`), kemudian hati tajam ditempel di atasnya.
- **Disko**: latar digelapkan, ditambah sorot lampu dan laser. Model **segmentasi badan** (`pphumanseg`) membuat masker badan, jadi laser terlihat di **belakang** badanmu.

Bentuk hati dibuat dari rumus matematika: `x = 16·sin³t`, `y = 13cos t − 5cos 2t − 2cos 3t − cos 4t`.

### 6. Atur sendiri (`handfx/config.py`)
```python
DISPLAY_WIDTH = 960       # ukuran jendela
FIST_GUARD = 0.15         # naikkan kalau kepalan masih memicu love
GESTURE_FRAMES = 3        # makin besar = efek makin "yakin" tapi sedikit telat
LOVE_FOUNTAIN = 4         # banyak hati yang menyembur
LOVE_AMBIENT = True       # hati melayang di seluruh layar
SKELETON_COLOR = (0, 255, 220)   # warna rangka tangan (BGR)
```
Warna di OpenCV memakai format **BGR** (Biru, Hijau, Merah), bukan RGB. Warna hati neon ada di `NEON_PINKS` (file `handfx/effects/love.py`).

---

## Masalah yang sering muncul

| Masalah | Solusi |
|---|---|
| `ModuleNotFoundError: No module named 'cv2'` | Jalankan `pip install opencv-python numpy` |
| Jendela Pilih Kamera hitam | Tekan `b` (ganti backend) atau `f` (ganti format), lalu `n` untuk kamera lain |
| Tangan tidak terdeteksi | Ruangan lebih terang, telapak menghadap kamera, dan tangan jangan terlalu dekat |
| Kepalan masih memicu love | Naikkan `FIST_GUARD` (misalnya 0.25) |
| Patah-patah | Tekan `-` untuk memperkecil jendela, atau ubah `DISPLAY_WIDTH = 800` |
| Error `WinError 4551 ... Application Control policy` | Itu dari `import mediapipe`. Versi ini sudah tidak memakai MediaPipe, jadi pastikan kamu menjalankan `hand_effects.py` yang terbaru |

---

Sumber: kode asli Masvinn (`gavin-ui.github.io/trend-tiktok/hand_effects.py`), model dari [OpenCV Zoo](https://github.com/opencv/opencv_zoo) (Apache 2.0).
