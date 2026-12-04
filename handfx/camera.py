"""Membuka webcam dan jendela "Pilih Kamera"."""
import cv2
import numpy as np

BACKENDS = [("MSMF", cv2.CAP_MSMF), ("DSHOW", cv2.CAP_DSHOW), ("AUTO", cv2.CAP_ANY)]
FORMATS = [None, "MJPG", "YUY2"]
SIZES = [(640, 480), (1280, 720), (1920, 1080)]
MAX_INDEX = 6  # cek kamera index 0 sampai 5


def open_cam(index, b, f, s):
    """Buka kamera sesuai pilihan. Return cap atau None."""
    cap = cv2.VideoCapture(index, BACKENDS[b][1])
    if not cap.isOpened():
        cap.release()
        return None
    fourcc = FORMATS[f]
    if fourcc:
        cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*fourcc))
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, SIZES[s][0])
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, SIZES[s][1])
    cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)  # kurangi antrean frame
    return cap


def cfg_text(cfg):
    index, b, f, s = cfg
    fmt = FORMATS[f] or "default"
    return f"Kamera {index} | {BACKENDS[b][0]} | {fmt} | {SIZES[s][0]}x{SIZES[s][1]}"


def select_camera(current=None):
    """
    Jendela pilih kamera dengan preview langsung.
      n / p = kamera berikutnya / sebelumnya
      b     = ganti backend (MSMF / DSHOW / AUTO)
      f     = ganti format (default / MJPG / YUY2)
      r     = ganti resolusi
      ENTER = pakai kamera ini
      q     = keluar
    """
    index, b, f, s = current if current else (0, 0, 0, 0)
    win = "Pilih Kamera"
    cap = None
    need_open = True

    while True:
        if need_open:
            if cap is not None:
                cap.release()
            cap = open_cam(index, b, f, s)
            need_open = False

        frame = None
        if cap is not None:
            ok, frame = cap.read()
            if not ok:
                frame = None

        if frame is None:
            view = np.zeros((480, 640, 3), np.uint8)
            cv2.putText(view, "Tidak ada gambar dari pengaturan ini",
                        (30, 240), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 255), 2)
        else:
            view = cv2.flip(frame, 1)
            if view.shape[1] > 960:
                view = cv2.resize(view, (960, int(view.shape[0] * 960 / view.shape[1])))

        vh, vw = view.shape[:2]
        cv2.rectangle(view, (0, 0), (vw, 62), (0, 0, 0), -1)
        cv2.putText(view, cfg_text((index, b, f, s)), (10, 22),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 255, 0), 2)
        cv2.putText(view, "n/p=kamera  b=backend  f=format  r=resolusi  ENTER=pakai  q=keluar",
                    (10, 48), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1)
        cv2.imshow(win, view)

        key = cv2.waitKey(30) & 0xFF
        if cv2.getWindowProperty(win, cv2.WND_PROP_VISIBLE) < 1:
            key = ord("q")

        if key in (13, 32):  # ENTER / SPASI
            if cap is not None and frame is not None:
                cv2.destroyWindow(win)
                cv2.waitKey(1)
                return cap, (index, b, f, s)
        elif key == ord("q"):
            if cap is not None:
                cap.release()
            cv2.destroyAllWindows()
            return None, None
        elif key == ord("n"):
            index = (index + 1) % MAX_INDEX
            need_open = True
        elif key == ord("p"):
            index = (index - 1) % MAX_INDEX
            need_open = True
        elif key == ord("b"):
            b = (b + 1) % len(BACKENDS)
            need_open = True
        elif key == ord("f"):
            f = (f + 1) % len(FORMATS)
            need_open = True
        elif key == ord("r"):
            s = (s + 1) % len(SIZES)
            need_open = True
