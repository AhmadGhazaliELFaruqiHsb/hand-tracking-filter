"""Efek disko + laser di belakang badan."""
import math
import random

import cv2
import numpy as np

LASER_COLORS = [(0, 255, 0), (0, 0, 255), (255, 255, 0), (255, 0, 255), (0, 255, 255)]


class Disco:
    def __init__(self):
        self.intensity = 0.0

    @staticmethod
    def hue_color(hue):
        bgr = cv2.cvtColor(np.uint8([[[int(hue) % 180, 255, 255]]]),
                           cv2.COLOR_HSV2BGR)[0][0]
        return tuple(int(c) for c in bgr)

    @staticmethod
    def glow(img, sigma):
        h, w = img.shape[:2]
        small = cv2.resize(img, (max(1, w // 4), max(1, h // 4)))
        small = cv2.GaussianBlur(small, (0, 0), sigma)
        return cv2.resize(small, (w, h))

    def draw_lasers(self, img, w, h, t, power, S):
        emitters = [(0.0, 0.0), (1.0, 0.0), (0.5, 0.0)]
        if power >= 2:
            emitters += [(0.25, 0.0), (0.75, 0.0)]  # 2 tangan = laser lebih banyak
        cx, cy = w / 2, h * 0.6
        length = 2 * math.hypot(w, h)
        for ei, (ex, ey) in enumerate(emitters):
            ox, oy = ex * w, ey * h
            color = LASER_COLORS[ei % len(LASER_COLORS)]
            dim = tuple(int(c * 0.35) for c in color)
            base = math.atan2(cy - oy, cx - ox)
            for k in range(5):
                ang = base + math.radians(55) * math.sin(t * 1.7 + k * 0.9 + ei * 1.3)
                p0 = (int(ox), int(oy))
                p1 = (int(ox + math.cos(ang) * length), int(oy + math.sin(ang) * length))
                cv2.line(img, p0, p1, dim, max(1, int(7 * S)), cv2.LINE_AA)
                cv2.line(img, p0, p1, color, max(1, int(2 * S)), cv2.LINE_AA)

    def update_draw(self, frame, active, power, mask, now):
        h, w = frame.shape[:2]
        S = w / 640.0
        self.intensity += ((1.0 if active else 0.0) - self.intensity) * 0.15
        I = self.intensity
        if I < 0.02:
            return frame
        t = now

        bg = cv2.convertScaleAbs(frame, alpha=0.38)   # latar digelapkan ala klub

        layer = np.zeros_like(frame)                   # sorot lampu + bola cahaya
        n = 7
        for i in range(n):
            color = self.hue_color(t * 80 + i * 25)
            x0 = (i + 0.5) * w / n
            angle = math.sin(t * 2.2 + i * 1.3) * 0.7
            x1 = x0 + math.tan(angle) * h
            pts = np.array([[x0 - 8 * S, 0], [x0 + 8 * S, 0],
                            [x1 + 110 * S, h], [x1 - 110 * S, h]], dtype=np.int32)
            cv2.fillPoly(layer, [pts], color)
        for _ in range(6):
            c = self.hue_color(random.randint(0, 179))
            cv2.circle(layer, (random.randint(0, w - 1), random.randint(0, h - 1)),
                       int(random.randint(25, 70) * S), c, -1)
        layer = cv2.add(layer, self.glow(layer, 5))
        bg = cv2.add(bg, cv2.convertScaleAbs(layer, alpha=0.6))

        lasers = np.zeros_like(frame)                  # laser di BELAKANG badan
        self.draw_lasers(lasers, w, h, t, power, S)
        lasers = cv2.add(lasers, self.glow(lasers, 4))
        bg = cv2.add(bg, lasers)

        if (t * 3) % 1.0 < 0.1:                        # strobo
            bg = cv2.convertScaleAbs(bg, alpha=0.8, beta=51)
        for _ in range(20):                            # kilauan
            cv2.circle(bg, (random.randint(0, w - 1), random.randint(0, h - 1)),
                       random.randint(1, 3), (255, 255, 255), -1)

        # badan di depan, kena cahaya warna-warni
        if mask is not None:
            wash = tuple(c * 0.18 for c in self.hue_color(t * 60)) + (0,)
            person = cv2.add(cv2.convertScaleAbs(frame, alpha=0.82), wash)
            # haluskan tepi masker di ukuran kecil (lebih ringan), lalu perbesar
            m = cv2.resize(mask, (w // 4, h // 4), interpolation=cv2.INTER_AREA)
            m = cv2.GaussianBlur(m, (0, 0), 1)
            m = cv2.resize(m, (w, h), interpolation=cv2.INTER_LINEAR)
            np.copyto(bg, person, where=(m > 0.5)[..., None])
        return cv2.addWeighted(frame, 1 - I, bg, I, 0)
