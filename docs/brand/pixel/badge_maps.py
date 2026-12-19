# Worlds listed, drawn as MapKiln's own maps: ink coasts with water lining, hills, forest, towns.
import math
from pix import Canvas, ramp_pick, hash01

SEA_FLAT = (52, 120, 162)
SEA_DEEP = (40, 100, 142)
WAVE = (96, 164, 198)
LINING = (128, 186, 214)
LAND = (240, 230, 202)
LAND_SHADE = (220, 204, 164)
FOREST = (110, 132, 84)
FOREST_DARK = (78, 98, 60)
INK = (27, 37, 56)
PAPER = (254, 250, 240)
SHEET = (244, 236, 214)
SAIL = (254, 250, 240)
HULL = (120, 74, 40)
RIBBON = [(245, 134, 50), (200, 70, 26), (138, 42, 17)]
SHIP = [
    '...I...',
    '...SS..',
    '...SSS.',
    '...SSSS',
    '...I...',
    'HHHHHHH',
    '.HHHHH.',
]


def blob(cx, cy, r, seed, stretch=1.0):
    def d(x, y):
        a = math.atan2(y - cy, (x - cx) / stretch)
        wob = sum(hash01(seed, k) * 0.3 * math.cos(k * a + hash01(seed, k, 9) * 6.28) for k in range(2, 6))
        return math.hypot((x - cx) / stretch, y - cy) / (r * (1 + wob * 0.6))
    return d


def draw_map(f, size, islands, sea=True, hills=(), forests=(), towns=(), rivers=(), route=(), ship=None, seed=1, palette=None):
    global SEA_FLAT, SEA_DEEP, WAVE, LINING
    if palette:
        SEA_FLAT, SEA_DEEP, WAVE, LINING = palette
    fields = [blob(*i) for i in islands]
    dist = lambda x, y: min(g(x, y) for g in fields)
    for y in range(size):
        for x in range(size):
            d = dist(x, y)
            if d <= 1.0:
                f.set(x, y, LAND)
            elif sea:
                f.set(x, y, SEA_FLAT if (y + int(hash01(seed, y) * 3)) % 7 else SEA_DEEP)
    if sea:
        for i in range(14):
            wx, wy = int(hash01(seed, i, 1) * size), int(hash01(seed, i, 2) * size)
            if dist(wx, wy) > 1.7 and dist(wx + 2, wy) > 1.7:
                f.set(wx, wy, WAVE)
                f.set(wx + 1, wy - 1, WAVE)
                f.set(wx + 2, wy, WAVE)
    for y in range(size):
        for x in range(size):
            d = dist(x, y)
            if 1.22 < d <= 1.38 and sea:
                f.set(x, y, LINING)
            if d <= 1.0:
                if any(dist(x + i, y + j) > 1.0 for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                    f.set(x, y, INK)
                elif any(dist(x + i, y + j) > 1.0 for i, j in ((1, 1), (0, 2), (1, 2))):
                    f.set(x, y, LAND_SHADE)
    for fx, fy, n in forests:
        for i in range(n):
            tx = fx + int(hash01(seed, fx, i, 1) * 6) - 3
            ty = fy + int(hash01(seed, fy, i, 2) * 4) - 2
            if dist(tx, ty) < 0.8 and dist(tx + 1, ty + 1) < 0.8:
                f.set(tx, ty, FOREST)
                f.set(tx + 1, ty, FOREST)
                f.set(tx, ty + 1, FOREST_DARK)
                f.set(tx + 1, ty + 1, FOREST_DARK)
    for path in rivers:
        for x, y in path:
            f.set(x, y, SEA_FLAT)
    for px, py in hills:
        for i in range(-2, 3):
            f.set(px + i, py + abs(i), INK)
        f.set(px - 1, py + 2, LAND_SHADE)
        f.set(px, py + 2, LAND_SHADE)
        f.set(px + 1, py + 2, LAND_SHADE)
        f.set(px, py + 1, LAND_SHADE)
    for tx, ty in towns:
        for i, j in ((0, 0), (1, 0), (0, 1), (1, 1)):
            f.set(tx + i, ty + j, INK)
        f.set(tx - 1, ty, LAND)
        f.set(tx + 2, ty + 1, LAND)
    for i, (x, y) in enumerate(route):
        if i % 2 == 0:
            f.set(x, y, PAPER)
    if ship:
        sx, sy = ship
        fills = {'I': HULL, 'S': SAIL, 'H': HULL}
        for y, row in enumerate(SHIP):
            for x, ch in enumerate(row):
                if ch in fills:
                    f.set(sx + x, sy + y, fills[ch])
        f.set(sx + 3, sy - 1, RIBBON[0])
        for x in range(sx - 1, sx + 8):
            if (x + sy) % 2 == 0:
                f.set(x, sy + 7, LINING)


def line(x0, y0, x1, y1):
    n = max(abs(x1 - x0), abs(y1 - y0))
    return [(round(x0 + (x1 - x0) * t / n), round(y0 + (y1 - y0) * t / n)) for t in range(n + 1)]


def compass(f, cx, cy):
    for i in range(-4, 5):
        f.set(cx, cy + i, INK)
        f.set(cx + i, cy, INK)
    for i in (-1, 1):
        f.set(cx + i, cy + i, INK)
        f.set(cx + i, cy - i, INK)
    f.set(cx, cy - 5, RIBBON[1])
    f.set(cx, cy, PAPER)


def listed(clip, level):
    S = 32
    if level == 1:
        draw_map(clip, S, [(18, 15, 5.5, 3, 1.15)], hills=[(19, 12)], forests=[(16, 16, 4)], seed=1, ship=(5, 15))
    elif level == 2:
        draw_map(clip, S, [(9, 9, 3.6, 4), (21, 8, 3.2, 5, 1.2), (16, 19, 4.2, 7, 1.25), (26, 20, 2.2, 8)],
                 forests=[(21, 8, 3), (16, 19, 3)],
                 route=line(12, 11, 18, 8) + line(10, 13, 14, 16) + line(20, 19, 24, 20), seed=2, ship=(4, 18))
    elif level == 3:
        draw_map(clip, S, [(15.5, 14.5, 10.5, 21, 1.15)],
                 hills=[(10, 9), (14, 8), (18, 9)], forests=[(20, 15, 8), (9, 16, 5)],
                 rivers=[line(14, 11, 13, 15) + line(13, 15, 15, 22)], towns=[(15, 20), (22, 12)], seed=3)
    else:
        for y in range(S):
            for x in range(S):
                clip.set(x, y, SHEET)
        sub = Canvas(S, S, SHEET)
        keep = (SEA_FLAT, SEA_DEEP, WAVE, LINING)
        draw_map(sub, S, [(14, 14.5, 7.6, 21, 1.15), (22, 20, 2, 23)], hills=[(10, 11), (14, 10)], forests=[(16, 16, 6), (10, 16, 3)],
                 rivers=[line(14, 13, 13, 16) + line(13, 16, 14, 20)], towns=[(15, 18)], seed=3,
                 palette=((176, 210, 214), (168, 204, 210), (150, 192, 204), (140, 184, 200)))
        draw_map(Canvas(1, 1, SHEET), 1, [(0, 0, 1, 1)], palette=keep)
        T, B = 4, 22
        for y in range(T + 1, B):
            for x in range(5, 27):
                clip.set(x, y, sub.get(x, y + 1))
        for x in range(4, 28):
            for y in (T, B):
                clip.set(x, y, INK)
        for y in range(T, B + 1):
            for x in (4, 27):
                clip.set(x, y, INK)
        for x in range(6, 27, 3):
            clip.set(x, T + 1, INK)
            clip.set(x, B - 1, INK)
        for y in range(T + 3, B - 1, 3):
            clip.set(5, y, INK)
            clip.set(26, y, INK)
        compass(clip, 22, 10)
        for x in range(9, 23):
            clip.set(x, 21, RIBBON[0])
            clip.set(x, 22, RIBBON[0])
            clip.set(x, 23, RIBBON[1])
        for x, y in ((8, 22), (7, 23), (8, 24), (6, 24), (23, 22), (24, 23), (23, 24), (25, 24)):
            clip.set(x, y, RIBBON[2])
        for x in range(11, 21, 2):
            clip.set(x, 22, PAPER)
