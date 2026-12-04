"""Efek Flying Love: layar pink + hati neon menyembur dari tangan."""
import math
import random

import cv2
import numpy as np

from ..config import LOVE_AMBIENT, LOVE_FOUNTAIN, LOVE_MAX_PARTICLES

_t = np.linspace(0, 2 * math.pi, 24)
HEART_UNIT = np.stack([
    16 * np.sin(_t) ** 3,
    -(13 * np.cos(_t) - 5 * np.cos(2 * _t) - 2 * np.cos(3 * _t) - np.cos(4 * _t)),
], axis=1) / 16.0

# hati neon pink (BGR)
NEON_PINKS = [(149, 45, 255), (180, 79, 255), (200, 117, 255),
              (122, 31, 255), (213, 154, 255), (196, 94, 255)]
LOVE_TINT = np.array([170, 70, 255], np.float32)    # warna pink layar (BGR)


def heart_pts(cx, cy, size):
    return (HEART_UNIT * size + np.array([cx, cy])).astype(np.int32)


def screen_const(frame, color, amount):
    """
    Blend 'screen' dengan satu warna: hasil = f + c*(255-f)/255 (gambar jadi lebih terang & pink).
    Dihitung lewat tabel 256 nilai per channel (LUT) supaya sangat cepat.
    """
    v = np.arange(256, dtype=np.float32)[:, None]
    c = (color * amount)[None, :]
    lut = np.clip(v + c * (255 - v) / 255, 0, 255).astype(np.uint8).reshape(256, 1, 3)
    return cv2.LUT(frame, lut)


def screen_image(frame, overlay):
    """Blend 'screen' dengan gambar overlay (uint8): f + o*(255-f)/255."""
    return cv2.add(frame, cv2.multiply(cv2.bitwise_not(frame), overlay, scale=1 / 255))


class FlyingLove:
    """
    Mirip video 'Flying Love': layar jadi pink, hati neon menyembur ke atas dari tangan,
    hati kecil melayang di seluruh layar, cincin love membesar, cahaya pink di tengah.
    """

    def __init__(self):
        self.particles = []
        self.rings = []
        self.intensity = 0.0
        self.next_ring = 0.0
        self._vignette = None

    def vignette(self, h, w):
        """Gambar pink di tepi layar (hitam di tengah) — dihitung sekali per ukuran jendela."""
        if self._vignette is None or self._vignette.shape[:2] != (h, w):
            yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
            d = np.hypot(xx - w / 2, yy - h / 2) / math.hypot(w / 2, h / 2)
            v = np.clip((d - 0.45) / 0.55, 0, 1)[..., None]
            self._vignette = (v * LOVE_TINT * 0.7).astype(np.uint8)
        return self._vignette

    def spawn_fountain(self, cx, cy, count, S):
        for _ in range(count):
            self.particles.append({
                "x": cx + random.uniform(-25, 25) * S, "y": cy + random.uniform(-10, 10) * S,
                "vx": random.uniform(-2.6, 2.6) * S, "vy": random.uniform(-10, -5) * S,
                "drag": 0.985, "size": random.uniform(6, 15) * S,
                "life": random.randint(45, 85), "max": 85, "phase": random.uniform(0, 6.28),
                "color": random.choice(NEON_PINKS),
            })

    def spawn_ambient(self, w, h, count, S):
        for _ in range(count):
            self.particles.append({
                "x": random.uniform(0, w), "y": random.uniform(0, h),
                "vx": random.uniform(-0.4, 0.4) * S, "vy": random.uniform(-1.6, -0.5) * S,
                "drag": 1.0, "size": random.uniform(5, 11) * S,
                "life": random.randint(50, 90), "max": 90, "phase": random.uniform(0, 6.28),
                "color": random.choice(NEON_PINKS),
            })

    def update_draw(self, frame, active, centers, power, now):
        h, w = frame.shape[:2]
        S = w / 640.0
        self.intensity += ((1.0 if active else 0.0) - self.intensity) * 0.12
        I = self.intensity

        if active and len(self.particles) < LOVE_MAX_PARTICLES:
            for cx, cy in centers:
                self.spawn_fountain(cx, cy, LOVE_FOUNTAIN * power, S)
            if LOVE_AMBIENT:
                self.spawn_ambient(w, h, 2, S)
        if active and now >= self.next_ring:
            for cx, cy in centers:
                self.rings.append({"x": cx, "y": cy, "r": 12 * S, "life": 1.0})
            self.next_ring = now + 0.45
        if I < 0.01 and not self.particles and not self.rings:
            return frame

        # 1) layar jadi pink + tepi bersinar pink
        if I > 0.01:
            frame = screen_const(frame, LOVE_TINT, 0.28 * I)
            vig = self.vignette(h, w)
            frame = screen_image(frame, vig if I > 0.98 else cv2.convertScaleAbs(vig, alpha=I))

        # 2) hati, cincin & kilau digambar ke layer hitam, lalu diberi glow (neon)
        layer = np.zeros_like(frame)
        alive = []
        for p in self.particles:
            p["vx"] *= p["drag"]
            p["vy"] *= p["drag"]
            p["x"] += p["vx"] + math.sin(p["phase"]) * 0.8 * S
            p["y"] += p["vy"]
            p["phase"] += 0.15
            p["life"] -= 1
            if p["life"] <= 0 or p["y"] < -30 * S:
                continue
            fade_in = min(1.0, (p["max"] - p["life"]) / 6)
            fade_out = min(1.0, p["life"] / 20)
            a = fade_in * fade_out * (0.75 + 0.25 * math.sin(p["phase"] * 2))
            color = tuple(int(c * a) for c in p["color"])
            cv2.fillPoly(layer, [heart_pts(p["x"], p["y"], p["size"] * (0.6 + 0.4 * fade_in))],
                         color, cv2.LINE_AA)
            alive.append(p)
        self.particles = alive

        rings = []
        for r in self.rings:
            r["r"] += 5 * S
            r["life"] -= 0.035
            if r["life"] <= 0:
                continue
            color = tuple(int(c * r["life"]) for c in (208, 143, 255))
            cv2.polylines(layer, [heart_pts(r["x"], r["y"], r["r"])], True, color,
                          max(1, int(3 * S)), cv2.LINE_AA)
            rings.append(r)
        self.rings = rings

        if active:
            for cx, cy in centers:
                for _ in range(6):
                    cv2.circle(layer, (int(cx + random.uniform(-90, 90) * S),
                                       int(cy - random.uniform(0, 220) * S)),
                               max(1, int(random.uniform(1, 2.5) * S)), (255, 255, 255), -1)

        # glow: layer diperkecil, di-blur, diperbesar lagi (lebih ringan daripada blur ukuran penuh)
        small = cv2.resize(layer, (w // 4, h // 4), interpolation=cv2.INTER_AREA)
        # cahaya pink lembut di sekitar tangan (hanya di glow, jadi tidak ada lingkaran tajam)
        if I > 0.01:
            for cx, cy in centers:
                cv2.circle(small, (int(cx / 4), int(cy / 4)), int(16 * S),
                           tuple(int(c * 0.35 * I) for c in (200, 90, 255)), -1, cv2.LINE_AA)
        small = cv2.GaussianBlur(small, (0, 0), 3)
        glow = cv2.resize(small, (w, h), interpolation=cv2.INTER_LINEAR)
        frame = cv2.add(frame, glow)
        frame = cv2.add(frame, cv2.GaussianBlur(layer, (0, 0), 2))
        return np.maximum(frame, layer)   # hati tajam di atas glow
