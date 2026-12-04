"""Efek hujan + petir."""
import random

import cv2
import numpy as np


class Rain:
    def __init__(self):
        self.drops = []
        self.intensity = 0.0
        self.next_bolt = 0.0
        self.bolt = None
        self.bolt_time = -10.0
        self.was_active = False

    @staticmethod
    def jagged(x, y, steps, step_h, spread, drift=0):
        pts = [(int(x), int(y))]
        for _ in range(steps):
            x += random.randint(-spread, spread) + drift
            y += random.randint(int(step_h * 0.6), int(step_h * 1.2))
            pts.append((int(x), int(y)))
        return pts

    def make_bolt(self, w, h):
        main = self.jagged(random.randint(int(w * 0.1), int(w * 0.9)), 0,
                           random.randint(6, 9), h / 8, max(2, int(w * 0.05)))
        paths = [main]
        for _ in range(2):
            i = random.randint(2, len(main) - 2)
            bx, by = main[i]
            paths.append(self.jagged(bx, by, random.randint(2, 4), h / 12,
                                     max(2, int(w * 0.04)),
                                     random.choice([-1, 1]) * int(w * 0.03)))
        return paths

    def update_draw(self, frame, active, power, now):
        h, w = frame.shape[:2]
        S = w / 640.0
        self.intensity += ((1.0 if active else 0.0) - self.intensity) * 0.12

        if active:
            if not self.was_active:
                self.next_bolt = now + random.uniform(0.3, 0.8)
            for _ in range(12 * power):
                self.drops.append([random.randint(0, w), -20,
                                   random.uniform(18, 32) * S, random.uniform(15, 35) * S])
            if now >= self.next_bolt:
                self.bolt = self.make_bolt(w, h)
                self.bolt_time = now
                self.next_bolt = now + random.uniform(0.7, 2.0) / power
        self.was_active = active

        # langit menggelap kebiruan
        if self.intensity > 0.02:
            tint = np.full_like(frame, (60, 35, 15))
            frame = cv2.addWeighted(frame, 1 - 0.45 * self.intensity,
                                    tint, 0.45 * self.intensity, 0)

        # tetes hujan
        alive = []
        for d in self.drops:
            x, y, speed, length = d
            cv2.line(frame, (int(x), int(y)), (int(x - 3 * S), int(y + length)),
                     (255, 210, 160), max(1, int(2 * S)))
            d[0] -= 2 * S
            d[1] += speed
            if d[1] < h + 40:
                alive.append(d)
        self.drops = alive

        # petir
        age = now - self.bolt_time
        if self.bolt is not None and age < 0.35:
            if age < 0.2 and not (0.09 < age < 0.12):  # sedikit berkedip
                layer = np.zeros_like(frame)
                for idx, pts in enumerate(self.bolt):
                    k = 1.0 if idx == 0 else 0.6
                    arr = np.array(pts, np.int32).reshape(-1, 1, 2)
                    cv2.polylines(layer, [arr], False, (200, 120, 40),
                                  max(1, int(11 * S * k)), cv2.LINE_AA)
                    cv2.polylines(layer, [arr], False, (255, 200, 130),
                                  max(1, int(5 * S * k)), cv2.LINE_AA)
                    cv2.polylines(layer, [arr], False, (255, 255, 255),
                                  max(1, int(2 * S * k)), cv2.LINE_AA)
                frame = cv2.add(frame, layer)
            flash = (0.55 * max(0.0, 1 - age / 0.35)
                     + 0.25 * max(0.0, 1 - abs(age - 0.13) / 0.06))
            if flash > 0.01:
                frame = cv2.addWeighted(frame, 1 - flash,
                                        np.full_like(frame, (255, 245, 235)), flash, 0)
        return frame
