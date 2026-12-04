"""Menggambar rangka tangan dan teks di layar."""
import cv2

from .config import HAND_CONNECTIONS, SKELETON_COLOR


def draw_hand(img, lm):
    """Gambar rangka tangan neon seperti di video."""
    h, w = img.shape[:2]
    pts = [(int(p.x * w), int(p.y * h)) for p in lm]
    for a, b in HAND_CONNECTIONS:
        cv2.line(img, pts[a], pts[b], SKELETON_COLOR, 3, cv2.LINE_AA)
    for p in pts:
        cv2.circle(img, p, 4, SKELETON_COLOR, -1, cv2.LINE_AA)


def put_text(img, text, org, scale, color, thick=1):
    """Teks dengan garis hitam di belakang supaya terbaca di latar apa pun."""
    cv2.putText(img, text, org, cv2.FONT_HERSHEY_SIMPLEX, scale, (0, 0, 0), thick + 3, cv2.LINE_AA)
    cv2.putText(img, text, org, cv2.FONT_HERSHEY_SIMPLEX, scale, color, thick, cv2.LINE_AA)
