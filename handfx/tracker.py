"""
Pelacak tangan TANPA MediaPipe: memakai model MediaPipe versi ONNX dari OpenCV Zoo
(https://github.com/opencv/opencv_zoo, lisensi Apache 2.0) yang dijalankan oleh OpenCV DNN.
Jadi tidak butuh libmediapipe.dll yang diblokir Smart App Control.

Alurnya sama seperti MediaPipe:
  1. palm detection  -> cari telapak tangan di seluruh gambar
  2. hand landmark   -> untuk tiap telapak, cari 21 titik tangan (urutannya sama dengan MediaPipe)
"""
import os
import sys

os.environ.setdefault("OPENCV_LOG_LEVEL", "ERROR")  # sembunyikan peringatan OpenCV yang tidak penting

import numpy as np  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS = os.path.join(ROOT, "models")
sys.path.insert(0, os.path.join(ROOT, "vendor", "opencv_zoo"))

from mp_palmdet import MPPalmDet      # noqa: E402  (kode OpenCV Zoo)
from mp_handpose import MPHandPose    # noqa: E402
from pphumanseg import PPHumanSeg     # noqa: E402

PALM_MODEL = os.path.join(MODELS, "palm_detection_mediapipe_2023feb.onnx")
HAND_MODEL = os.path.join(MODELS, "handpose_estimation_mediapipe_2023feb.onnx")
SEG_MODEL = os.path.join(MODELS, "human_segmentation_pphumanseg_2023mar.onnx")


class P:
    """Satu titik tangan, x & y dalam 0..1 (sama seperti landmark MediaPipe)."""
    __slots__ = ("x", "y")

    def __init__(self, x, y):
        self.x, self.y = x, y


class HandTracker:
    def __init__(self, max_hands=2, palm_score=0.6, hand_conf=0.8, smooth=0.55):
        self.palm = MPPalmDet(PALM_MODEL, nmsThreshold=0.3, scoreThreshold=palm_score)
        self.hand = MPHandPose(HAND_MODEL, confThreshold=hand_conf)
        self.max_hands = max_hands
        self.smooth = smooth          # 0 = tanpa penghalusan, makin besar = makin halus (tapi telat)
        self.prev = []                # titik tangan frame sebelumnya (untuk mengurangi getar)

    def process(self, bgr):
        """
        bgr: gambar kamera (sudah dicerminkan).
        Return: list tangan, tiap tangan = {"lm": [21 x P], "side": "Kiri"/"Kanan"}
        """
        h, w = bgr.shape[:2]
        palms = self.palm.infer(bgr)
        if len(palms) > self.max_hands:
            palms = palms[np.argsort(-palms[:, -1])][: self.max_hands]   # ambil skor tertinggi

        found = []
        for palm in palms:
            res = self.hand.infer(bgr, palm)
            if res is None:
                continue
            pts = res[4:67].reshape(21, 3)[:, :2] / [w, h]                # piksel -> 0..1
            found.append((pts, res[130]))

        # buang tangan dobel (dua telapak terdeteksi di tangan yang sama)
        uniq = []
        for pts, hd in found:
            if all(np.linalg.norm(pts[0] - u[0][0]) > 0.05 for u in uniq):
                uniq.append((pts, hd))

        # haluskan gerakan: cocokkan dengan tangan terdekat di frame sebelumnya
        hands, new_prev = [], []
        for pts, hd in uniq:
            if self.prev:
                d = [np.linalg.norm(pts[0] - q[0]) for q in self.prev]
                j = int(np.argmin(d))
                if d[j] < 0.15:
                    pts = self.smooth * self.prev[j] + (1 - self.smooth) * pts
            new_prev.append(pts)
            hands.append({
                "lm": [P(float(x), float(y)) for x, y in pts],
                "side": "Kanan" if hd > 0.5 else "Kiri",
            })
        self.prev = new_prev
        return hands


class AsyncTracker:
    """
    Deteksi tangan (dan badan) di THREAD terpisah, jadi jendela tetap mulus walau deteksi
    butuh waktu. Loop utama tinggal kirim frame terbaru (submit) dan ambil hasil terakhir (result).
    """

    def __init__(self):
        import threading
        self.tracker = HandTracker()
        self.segmenter = BodySegmenter()
        self.want_mask = False
        self._frame = None
        self._hands, self._mask = [], None
        self._lock = threading.Lock()
        self._event = threading.Event()
        self._running = True
        self.det_fps = 0
        threading.Thread(target=self._loop, daemon=True).start()

    def submit(self, bgr):
        with self._lock:
            self._frame = bgr          # frame lama yang belum diproses langsung diganti
        self._event.set()

    def result(self):
        with self._lock:
            return self._hands, (self._mask if self.want_mask else None)

    def stop(self):
        self._running = False
        self._event.set()

    def _loop(self):
        import time
        n, t0 = 0, time.time()
        while self._running:
            self._event.wait()
            self._event.clear()
            with self._lock:
                frame, self._frame = self._frame, None
            if frame is None:
                continue
            hands = self.tracker.process(frame)
            mask = self.segmenter.mask(frame) if self.want_mask else None
            with self._lock:
                self._hands = hands
                if mask is not None:
                    self._mask = mask
            n += 1
            if time.time() - t0 >= 1:
                self.det_fps, n, t0 = n, 0, time.time()


class BodySegmenter:
    """Masker badan (untuk efek disko: laser di BELAKANG badan)."""

    def __init__(self):
        self.model = PPHumanSeg(SEG_MODEL)

    def mask(self, bgr):
        """Return float32 (h, w): 1 = badan, 0 = latar."""
        return (self.model.infer(bgr)[0] == 1).astype(np.float32)
