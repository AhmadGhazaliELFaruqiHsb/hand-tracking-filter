"""
Hand Tracking Filter — jalankan dari terminal / VS Code:

    python hand_effects.py

Gestur:
  👎 Jempol ke bawah        = Hujan + Petir
  🫰 Love (jari / 2 tangan) = Flying Love (hati neon pink)
  🤘 Metal                  = Disko + Laser

Kode program ada di folder handfx/ (lihat README.md).
"""
import time

import cv2

import handfx  # noqa: F401  (harus paling awal: mengatur variabel lingkungan OpenCV)
from handfx.camera import select_camera
from handfx.config import DISPLAY_WIDTH, GESTURE_FRAMES, HOLD_TIME, WIN
from handfx.drawing import draw_hand, put_text
from handfx.effects import Disco, FlyingLove, Rain
from handfx.gestures import (fingers_up, is_finger_heart, is_rock, is_thumb_down,
                             two_hand_heart)
from handfx.tracker import AsyncTracker


def main():
    print("Memuat model tangan (OpenCV)...")
    tracker = AsyncTracker()   # deteksi tangan & badan jalan di thread terpisah (async)

    cap, cfg = select_camera()
    if cap is None:
        print("Keluar.")
        return

    rain, love, disco = Rain(), FlyingLove(), Disco()
    last_seen = {"rain": -10.0, "heart": -10.0, "disco": -10.0}
    power = {"rain": 1, "heart": 1, "disco": 1}
    streak = {"rain": 0, "heart": 0, "disco": 0}
    forced = {"rain": False, "heart": False, "disco": False}
    last_report = {"rain": -10.0, "heart": -10.0, "disco": -10.0}
    names = {"rain": "Hujan + Petir", "heart": "Flying Love", "disco": "Disko + Laser"}
    love_pts = []

    display_width = DISPLAY_WIDTH
    need_resize = True
    fullscreen = False
    show_text = True
    show_skeleton = True
    fps, fps_n, fps_t = 0, 0, time.time()
    cv2.namedWindow(WIN, cv2.WINDOW_NORMAL)
    print("Jendela terbuka. Tekan q di jendela untuk keluar.\n")

    while True:
        ok, raw = cap.read()
        if not ok:
            if cv2.waitKey(10) & 0xFF == ord("q"):
                break
            continue

        raw = cv2.flip(raw, 1)  # mode cermin
        fh, fw = raw.shape[:2]
        frame = raw if fw == display_width else cv2.resize(
            raw, (display_width, int(fh * display_width / fw)))
        h, w = frame.shape[:2]
        now = time.time()

        tracker.submit(frame.copy())
        hands, mask = tracker.result()

        counts = {"rain": 0, "heart": 0, "disco": 0}
        heart_pts, info = [], []
        hand_list = [hd["lm"] for hd in hands]
        center = two_hand_heart(hand_list)

        for hd in hands:
            lm = hd["lm"]
            if show_skeleton:
                draw_hand(frame, lm)
            up = fingers_up(lm)
            gesture = ""
            if center:
                counts["heart"] += 1
                gesture = "Love 2 tangan"
            elif is_finger_heart(lm, up):
                counts["heart"] += 1
                heart_pts.append(((lm[4].x + lm[8].x) / 2 * w, (lm[4].y + lm[8].y) / 2 * h))
                gesture = "Love"
            elif is_thumb_down(lm, up):
                counts["rain"] += 1
                gesture = "Jempol bawah"
            elif is_rock(lm, up):
                counts["disco"] += 1
                gesture = "Metal"
            n = sum(up)
            info.append(f"{hd['side']}: {gesture or ('kepal' if n == 0 else f'{n} jari')}")
        if center:
            heart_pts.append((center[0] * w, center[1] * h))

        # gestur harus stabil beberapa frame (cegah efek muncul karena salah baca sekejap)
        for k in counts:
            streak[k] = streak[k] + 1 if counts[k] > 0 else 0
            if streak[k] < GESTURE_FRAMES:
                counts[k] = 0
        if counts["heart"] == 0:
            heart_pts = []

        # tombol tes 1/2/3 (tekan sekali = nyala, tekan lagi = mati)
        if forced["rain"]:
            counts["rain"] = 1
        if forced["disco"]:
            counts["disco"] = 1
        if forced["heart"]:
            counts["heart"] = 1
            heart_pts.append((w / 2, h * 0.7))

        for k, c in counts.items():
            if c > 0:
                last_seen[k] = now
                power[k] = min(2, c)
                if now - last_report[k] > 1.5:
                    print(f"[{time.strftime('%H:%M:%S')}] {names[k]} aktif  ({' | '.join(info) or 'tombol tes'})")
                last_report[k] = now
        if heart_pts:
            love_pts = heart_pts

        # segmentasi badan hanya saat disko aktif (supaya ringan)
        tracker.want_mask = now - last_seen["disco"] < HOLD_TIME or disco.intensity > 0.05

        # terapkan efek
        frame = rain.update_draw(frame, now - last_seen["rain"] < HOLD_TIME, power["rain"], now)
        frame = disco.update_draw(frame, now - last_seen["disco"] < HOLD_TIME,
                                  power["disco"], mask, now)
        love_on = now - last_seen["heart"] < HOLD_TIME
        frame = love.update_draw(frame, love_on, love_pts if love_on else [], power["heart"], now)

        # fps
        fps_n += 1
        if now - fps_t >= 1.0:
            fps, fps_n, fps_t = fps_n, 0, now

        # teks di bagian bawah layar
        S = w / 640.0
        if show_text:
            put_text(frame, "Terdeteksi: " + (" | ".join(info) if info else "tidak ada tangan"),
                     (10, int(h - 58 * S)), 0.55 * S, (0, 255, 120), max(1, round(1.4 * S)))
            put_text(frame, "Jempol bawah=Hujan+Petir | Love=Flying Love | Metal=Disko+Laser",
                     (10, int(h - 34 * S)), 0.45 * S, (255, 255, 255), 1)
        put_text(frame, f"FPS: {fps} (deteksi {tracker.det_fps}) | [F] Fullscreen | [H] Teks | [S] Rangka | [1/2/3] Tes | [C] Kamera | [Q] Keluar",
                 (10, int(h - 12 * S)), 0.4 * S, (220, 220, 220), 1)

        if need_resize:
            cv2.resizeWindow(WIN, w, h)
            need_resize = False
        cv2.imshow(WIN, frame)

        key = cv2.waitKey(1) & 0xFF
        if cv2.getWindowProperty(WIN, cv2.WND_PROP_VISIBLE) < 1:
            break
        if key == ord("q"):
            break
        elif key == ord("f"):
            fullscreen = not fullscreen
            cv2.setWindowProperty(WIN, cv2.WND_PROP_FULLSCREEN,
                                  cv2.WINDOW_FULLSCREEN if fullscreen else cv2.WINDOW_NORMAL)
            if not fullscreen:
                need_resize = True
        elif key == ord("h"):
            show_text = not show_text
        elif key == ord("s"):
            show_skeleton = not show_skeleton
        elif key in (ord("1"), ord("2"), ord("3")):
            k = {ord("1"): "rain", ord("2"): "heart", ord("3"): "disco"}[key]
            forced[k] = not forced[k]
        elif key in (ord("+"), ord("=")):
            display_width = min(1600, display_width + 160)
            need_resize = True
        elif key in (ord("-"), ord("_")):
            display_width = max(640, display_width - 160)
            need_resize = True
        elif key == ord("c"):  # buka lagi menu pilih kamera
            cap.release()
            cap, new_cfg = select_camera(cfg)
            if cap is None:
                break
            cfg = new_cfg

    tracker.stop()
    if cap is not None:
        cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
