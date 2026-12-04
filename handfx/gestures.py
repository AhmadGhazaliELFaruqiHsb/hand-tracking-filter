"""Membaca gestur dari 21 titik tangan: jari berdiri, love, jempol bawah, metal."""
import math

from .config import FIST_GUARD, PIPS, TIPS


def dist(a, b):
    return math.hypot(a.x - b.x, a.y - b.y)


def hand_size(lm):
    return dist(lm[0], lm[9]) + 1e-6


def fingers_up(lm):
    """List 5 boolean: [jempol, telunjuk, tengah, manis, kelingking]."""
    up = [dist(lm[4], lm[17]) > dist(lm[3], lm[17])]
    for tip, pip in zip(TIPS[1:], PIPS[1:]):
        up.append(dist(lm[tip], lm[0]) > dist(lm[pip], lm[0]))
    return up


def height_above_knuckle(lm, p):
    """
    Seberapa jauh titik p 'di atas' pangkal telunjuk (lm[5]), searah telapak
    (pergelangan -> pangkal jari tengah). Positif = ke arah ujung jari, negatif = ke telapak.
    """
    ux, uy = lm[9].x - lm[0].x, lm[9].y - lm[0].y
    length = math.hypot(ux, uy) + 1e-6
    return ((p.x - lm[5].x) * ux + (p.y - lm[5].y) * uy) / length


def is_thumb_down(lm, up):
    """Jempol ke bawah, 4 jari lain menekuk, jempol tidak menempel telunjuk."""
    size = hand_size(lm)
    others_folded = not any(up[1:])
    pointing_down = lm[4].y > lm[3].y > lm[2].y
    below_knuckle = lm[4].y > lm[5].y + 0.35 * size
    vertical = abs(lm[4].y - lm[2].y) > 1.0 * abs(lm[4].x - lm[2].x)
    not_touching_index = dist(lm[4], lm[8]) > 0.5 * size
    return (others_folded and pointing_down and below_knuckle
            and vertical and not_touching_index)


def is_finger_heart(lm, up):
    """
    Love jari: ujung jempol & telunjuk bersentuhan, 3 jari lain menekuk.
    Bedanya dengan KEPALAN: saat love jari, ujung jempol & telunjuk terangkat di atas
    pangkal telunjuk. Saat mengepal, ujung telunjuk melengkung masuk ke telapak.
    """
    size = hand_size(lm)
    close = dist(lm[4], lm[8]) < 0.45 * size
    others_folded = not (up[2] or up[3] or up[4])
    raised = (height_above_knuckle(lm, lm[8]) > FIST_GUARD * size and
              height_above_knuckle(lm, lm[4]) > FIST_GUARD * size)
    return close and others_folded and raised


def is_rock(lm, up):
    return up[1] and up[4] and not up[2] and not up[3]


def two_hand_heart(hands):
    """Dua tangan membentuk hati: ujung jempol & telunjuk kiri-kanan saling bertemu."""
    if len(hands) < 2:
        return None
    a, b = hands[0], hands[1]
    ref = (hand_size(a) + hand_size(b)) / 2
    # bentuk hati punya "lubang": jempol & telunjuk di tiap tangan berjauhan (kepalan tidak)
    opened = dist(a[4], a[8]) > 0.5 * hand_size(a) and dist(b[4], b[8]) > 0.5 * hand_size(b)
    if opened and dist(a[4], b[4]) < 0.8 * ref and dist(a[8], b[8]) < 0.8 * ref:
        cx = (a[4].x + b[4].x + a[8].x + b[8].x) / 4
        cy = (a[4].y + b[4].y + a[8].y + b[8].y) / 4
        return cx, cy
    return None
