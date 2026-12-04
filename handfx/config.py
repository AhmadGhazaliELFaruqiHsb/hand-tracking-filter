"""Semua pengaturan di satu tempat. Ubah angka di sini untuk menyesuaikan efek."""

DISPLAY_WIDTH = 960     # lebar jendela (tekan +/- saat jalan untuk mengubah)
HOLD_TIME = 0.15        # efek tetap aktif sebentar setelah gestur hilang
WIN = "Hand Tracking Filter - Flying Love"

FIST_GUARD = 0.15       # makin besar = makin ketat membedakan love jari vs kepalan
GESTURE_FRAMES = 3      # gestur harus terbaca N frame berturut-turut sebelum efek muncul

LOVE_FOUNTAIN = 4       # banyak hati yang menyembur dari tangan per frame
LOVE_AMBIENT = True     # hati kecil melayang di seluruh layar
LOVE_MAX_PARTICLES = 420

SKELETON_COLOR = (0, 255, 220)   # BGR: kuning-hijau neon seperti di video

TIPS = [4, 8, 12, 16, 20]
PIPS = [2, 6, 10, 14, 18]
HAND_CONNECTIONS = [(0, 1), (1, 2), (2, 3), (3, 4), (0, 5), (5, 6), (6, 7), (7, 8),
                    (5, 9), (9, 10), (10, 11), (11, 12), (9, 13), (13, 14), (14, 15),
                    (15, 16), (13, 17), (0, 17), (17, 18), (18, 19), (19, 20)]
