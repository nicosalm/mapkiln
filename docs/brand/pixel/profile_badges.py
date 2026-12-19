# The profile's badges (PLAN D135), drawn as small scenes in the fired tile: the frame's glaze is
# the level (clay, ember, cobalt, gold luster) and the face what the badge is for, its scene growing
# with the level. Founder stands apart, in bisque trimmed in gold, with the logo's kiln in pixels.
# Writes apps/web/src/lib/assets/badges/<kind>-<level>.png and founder.png, each 32 by 32 with a
# clear surround. Run from anywhere: python3 -I docs/brand/pixel/profile_badges.py
import math, os, re, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from pix import Canvas, ramp_pick, hash01
from sprite import frames, FILLS
import badge_maps

OUT = os.path.join(HERE, '../../../apps/web/src/lib/assets/badges')
MARK_SVG = os.path.join(HERE, '../tile-ember.svg')
MARK_PX = 22
S = 32
X0, Y0, X1, Y1, FOOT, CUT = 1, 1, 30, 27, 3, 3
RIM = 2
# Drawn on a key color no badge uses, which becomes the clear surround.
KEY = (255, 0, 255)
PAPER = (254, 250, 240)
INK = (27, 37, 56)

GLAZES = {
    1: [(214, 150, 118), (188, 116, 86), (156, 88, 62), (98, 52, 36)],
    2: [(255, 214, 140), (245, 134, 50), (200, 70, 26), (138, 42, 17)],
    3: [(150, 176, 240), (58, 92, 200), (34, 56, 140), (16, 26, 78)],
    4: [(255, 236, 170), (232, 184, 72), (176, 124, 30), (102, 66, 12)],
}
NIGHT = [(1, 12, 25), (8, 18, 38), (30, 20, 46), (70, 24, 42), (118, 34, 28), (166, 50, 22)]
SEA = [(20, 64, 102), (35, 98, 140), (74, 152, 190), (150, 204, 222)]
LAND = [(236, 226, 196), (214, 198, 156), (176, 156, 112)]
BRICK = [(176, 96, 64), (140, 70, 46), (96, 46, 32)]


def inside(x, y, x0, y0, x1, y1, cut):
    if not (x0 <= x <= x1 and y0 <= y <= y1):
        return False
    return min(x - x0, x1 - x) + min(y - y0, y1 - y) >= cut


def face(x, y):
    return inside(x, y, X0 + RIM, Y0 + RIM, X1 - RIM, Y1 - RIM, CUT - 1)


class Clip:
    """A canvas that draws only on the tile's face."""
    def __init__(self, c):
        self.c = c
    def set(self, x, y, col):
        if face(x, y):
            self.c.set(x, y, col)


def frame(c, level):
    """A fired tile, as the interface's buttons are: a flat glaze, lit along its top edge, on a
    solid foot; the scene is let into it, shaded along its top and left as a field is."""
    g = GLAZES[level]
    for y in range(S):
        for x in range(S):
            if inside(x, y, X0, Y0 + FOOT, X1, Y1 + FOOT, CUT):
                c.set(x, y, g[3])
    for y in range(S):
        for x in range(S):
            if inside(x, y, X0, Y0, X1, Y1, CUT):
                c.set(x, y, g[1])
    for x in range(S):
        for y in range(Y0, Y0 + 2):
            if inside(x, y, X0, Y0, X1, Y1, CUT) and not inside(x, y - 1, X0, Y0, X1, Y1, CUT):
                c.set(x, y, g[0])
    for y in range(S):
        for x in range(S):
            if face(x, y):
                top = not face(x, y - 1)
                left = not face(x - 1, y)
                bottom = not face(x, y + 1)
                right = not face(x + 1, y)
                if top or left:
                    c.set(x, y, g[3])
                elif bottom or right:
                    c.set(x, y, g[2])
    if level == 4:
        for gx, gy in ((X1 - 3, Y0 + 1), (X0 + 1, Y1 - 4)):
            for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)):
                c.set(gx + dx, gy + dy, PAPER if (dx, dy) == (0, 0) else g[0])


def sprite(c, rows, ox, oy, fills=FILLS):
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch in fills:
                c.set(ox + x, oy + y, fills[ch])


MASCOT = frames()[0][0]
SPARK = [
    '...O...',
    '..ORO..',
    '.ORrRO.',
    'ORrrrRO',
    'ORKrKRO',
    'ORrArRO',
    'ORAAARO',
    '.OAWAO.',
    '..OOO..',
]
KINDLE = [
    '....O....',
    '...ORO...',
    '...ORO...',
    '..ORrRO..',
    '.ORrrrRO.',
    'ORrrrrrRO',
    'ORrKrKrRO',
    'ORrrArrRO',
    'ORAAAAARO',
    '.OAAWAAO.',
    '..OAAAO..',
    '...OOO...',
]
WOOD = [(120, 74, 40), (86, 50, 28), (54, 30, 18)]


def night(c, glow=0.85, fx=15.5):
    for y in range(S):
        for x in range(S):
            d = math.hypot((x - fx) / 1.1, y - (Y1 + 2)) / 26
            c.set(x, y, ramp_pick(NIGHT, (1 - d) * glow, x, y))


def stars(c, count, seed):
    for i in range(count):
        x = 4 + int(hash01(seed, i, 7) * 24)
        y = 4 + int(hash01(seed, i, 8) * 8)
        c.set(x, y, (200, 210, 230) if hash01(seed, i, 9) > 0.5 else (120, 140, 170))


def embers(c, count, seed, top=4, bottom=18, left=4, right=27):
    for i in range(count):
        x = left + int(hash01(seed, i, 1) * (right - left))
        y = top + int(hash01(seed, i, 2) * (bottom - top))
        hot = hash01(seed, i, 3)
        c.set(x, y, (255, 241, 200) if hot > 0.6 else (255, 201, 94) if hot > 0.3 else (245, 134, 50))


def floor(c, y=24):
    for x in range(S):
        c.set(x, y, (45, 39, 43))
        for yy in range(y + 1, S):
            c.set(x, yy, (14, 31, 44))


def logs(c, cx, y, width):
    """Two logs crossed under a fire."""
    for i in range(width):
        x = cx - width // 2 + i
        t = i / max(1, width - 1)
        c.set(x, y - int(t * 2), WOOD[0])
        c.set(x, y + 1 - int(t * 2), WOOD[1])
        c.set(x, y - int((1 - t) * 2), WOOD[0])
        c.set(x, y + 1 - int((1 - t) * 2), WOOD[1])
    c.set(cx - width // 2, y, WOOD[2])
    c.set(cx + width // 2, y, WOOD[2])


def arch(c):
    """The kiln of the wordmark's n: an arch of brick against the night, its mouth glowing."""
    cx, cy, ro, ri, base = 15.5, 14.0, 12.5, 9.0, 24
    def dist(x, y):
        return math.hypot(x - cx, (y - cy) * 1.1) if y < cy else abs(x - cx)
    for y in range(S):
        for x in range(S):
            if y > base:
                continue
            d = dist(x, y)
            if ri <= d <= ro:
                row = (base - y) // 2
                mortar = (base - y) % 2 == 0 or (x + (row % 2) * 2) % 4 == 0
                edge = d > ro - 0.8 or d < ri + 0.8
                c.set(x, y, (40, 18, 14) if edge else BRICK[2] if mortar else BRICK[1] if (x + y) % 3 else BRICK[0])
            elif d < ri:
                t = 1 - d / ri
                c.set(x, y, ramp_pick([(60, 16, 12), (110, 30, 16), (170, 52, 20)], t * 0.7 + (y - cy) / 30, x, y))


def karma(c, level):
    f = Clip(c)
    night(f, [0, 0.62, 0.7, 0.85, 0.9][level])
    stars(f, [0, 3, 4, 5, 7][level], level)
    if level == 4:
        arch(f)
    floor(f)
    if level == 1:
        logs(f, 16, 23, 9)
        sprite(f, KINDLE, 12, 11)
        embers(f, 2, 1, 8, 12, 12, 20)
        return
    if level == 3:
        logs(f, 16, 23, 15)
        embers(f, 9, 3)
    if level == 4:
        embers(f, 6, 4, 3, 9, 6, 26)
    sprite(f, MASCOT, 8, 3 if level >= 3 else 4)
def listed(c, level):
    badge_maps.listed(Clip(c), level)


FRAMES = {
    1: [(150, 98, 56), (110, 68, 36), (70, 42, 22)],
    2: [(245, 134, 50), (200, 70, 26), (138, 42, 17)],
    3: [(255, 236, 170), (232, 184, 72), (140, 96, 20)],
    4: [(255, 248, 210), (240, 196, 80), (150, 104, 22)],
}
WALL = [(92, 70, 62), (74, 56, 50), (58, 44, 40)]


def favorite(c, level):
    """The world hung on a wall: a plain frame, then a gilded one under a light, then gold with a rosette."""
    f = Clip(c)
    for y in range(S):
        for x in range(S):
            lit = 0.0
            if level >= 3:
                cone = abs(x - 15.5) <= 4 + (y - 2) * 0.55
                lit = max(0.0, 1 - (y - 2) / 26) if cone else 0.0
            f.set(x, y, ramp_pick([WALL[2], WALL[1], WALL[0], (128, 104, 90), (176, 150, 126)], 0.35 + lit * (0.75 if level == 3 else 0.95), x, y))
    for x in range(S):
        f.set(x, 26, (40, 30, 28))
        f.set(x, 27, (40, 30, 28))
    fr = FRAMES[level]
    x0, y0, x1, y1 = (7, 7, 24, 21) if level <= 2 else (6, 6, 25, 22)
    border = 1 if level == 1 else 2
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            ring = min(x - x0, x1 - x, y - y0, y1 - y)
            if ring < border:
                lit = (y - y0 < border) or (x - x0 < border)
                f.set(x, y, fr[0] if lit and ring == 0 else fr[1] if lit else fr[2])
    for x in range(x0 + 1, x1 + 2):
        f.set(x, y1 + 1, WALL[2])
    sub = Canvas(S, S, (0, 0, 0))
    badge_maps.draw_map(sub, S, [(15.5, 14, 3.3 + level * 0.3, 24, 1.1)], hills=[(15, 12)] if level >= 2 else (),
                     forests=[(18, 15, 4)] if level >= 3 else (), towns=[(13, 16)] if level >= 4 else (), seed=21)
    for y in range(y0 + border, y1 - border + 1):
        for x in range(x0 + border, x1 - border + 1):
            f.set(x, y, sub.get(x, y))
    if level <= 2:
        f.set(15, 5, INK)
        f.set(16, 5, INK)
        f.set(14, 6, INK)
        f.set(17, 6, INK)
    if level == 4:
        rose = GLAZES[2]
        cx, cy = 22, 19
        for i in range(4):
            f.set(cx - 1 - i // 2, cy + 2 + i, rose[3])
            f.set(cx + 1 + i // 2, cy + 2 + i, rose[2])
        for y in range(S):
            for x in range(S):
                d = math.hypot(x - cx, y - cy)
                a = math.atan2(y - cy, x - cx)
                petal = 2.8 + 0.5 * math.cos(a * 8)
                if d <= petal:
                    f.set(x, y, rose[3] if d > petal - 0.9 else rose[1] if d > 1.3 else rose[0])


def coeditors(c, level):
    """Embers gathered behind a map spread on a table, more of them as the circle grows."""
    f = Clip(c)
    night(f, 0.7)
    stars(f, 3 if level < 4 else 0, 11)
    count = min(level + 1, 4)
    step = 6 if count == 4 else 7
    if level == 4:
        for x in range(3, 29):
            y = 4 + int(2.2 * math.sin((x - 3) / 25 * math.pi))
            f.set(x, y, (70, 60, 60))
            if x % 4 == 1:
                f.set(x, y + 1, [(255, 201, 94), (245, 134, 50), (150, 204, 222), (255, 241, 200)][(x // 4) % 4])
    span = step * (count - 1) + 7
    for i in range(count):
        sprite(f, SPARK, 16 - span // 2 + i * step, 9 + (i % 2) + (1 if level == 4 else 0))
    sub = Canvas(S, S, (0, 0, 0))
    badge_maps.draw_map(sub, S, [(13, 22, 3.6, 31, 1.5), (22, 22, 2.4, 32, 1.4)], forests=[(13, 22, 3)], seed=31)
    for y in range(17, 27):
        inset = (26 - y) // 3
        for x in range(4 + inset, 28 - inset):
            edge = x in (4 + inset, 27 - inset) or y == 17
            f.set(x, y, (150, 120, 80) if edge else sub.get(x, y + 1))
    for x in range(S):
        for y in range(26, S):
            f.set(x, y, WOOD[1])


OBSIDIAN = [(236, 226, 208), (214, 200, 178), (176, 160, 138), (122, 106, 88)]
GILT = [(255, 248, 210), (240, 196, 80), (176, 124, 30), (102, 66, 12)]


def founder_frame(c):
    """A tile of obsidian trimmed in gold: the one badge that is no level of anything."""
    g = OBSIDIAN
    for y in range(S):
        for x in range(S):
            if inside(x, y, X0, Y0 + FOOT, X1, Y1 + FOOT, CUT):
                c.set(x, y, g[3])
    for y in range(S):
        for x in range(S):
            if inside(x, y, X0, Y0, X1, Y1, CUT):
                c.set(x, y, g[1])
                if not inside(x, y, X0 + 1, Y0 + 1, X1 - 1, Y1 - 1, CUT):
                    c.set(x, y, GILT[1] if y < Y1 - 1 else GILT[2])
    for x in range(S):
        for y in range(Y0, Y0 + 2):
            if inside(x, y, X0, Y0, X1, Y1, CUT) and not inside(x, y - 1, X0, Y0, X1, Y1, CUT):
                c.set(x, y, GILT[0])
    for y in range(S):
        for x in range(S):
            if face(x, y):
                if not face(x, y - 1) or not face(x - 1, y):
                    c.set(x, y, g[3])
                elif not face(x, y + 1) or not face(x + 1, y):
                    c.set(x, y, g[2])
    for gx, gy in ((X1 - 3, Y0 + 1), (X0 + 3, Y0 + 1)):
        for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)):
            c.set(gx + dx, gy + dy, PAPER if (dx, dy) == (0, 0) else GILT[0])


EMBER_TILE = (232, 84, 30)
EMBER_TILE_SHADE = (190, 62, 22)
MARK_INK = (27, 37, 56)
MARK_PAPER = (246, 240, 228)


def read_ppm(path):
    data = open(path, 'rb').read()
    parts = data.split(maxsplit=4)
    w, h = int(parts[1]), int(parts[2])
    px = parts[4]
    return w, h, [[tuple(px[(y * w + x) * 3:(y * w + x) * 3 + 3]) for x in range(w)] for y in range(h)]


def nearest(col, choices):
    return min(choices, key=lambda c: sum((a - b) ** 2 for a, b in zip(col, c)))


def founder(c, level):
    """The logo itself in pixels: the kiln's arch in ink on the ember, its flame in paper."""
    f = Clip(c)
    for y in range(S):
        for x in range(S):
            f.set(x, y, EMBER_TILE)
    w, h, px = read_ppm(MARK)
    ox, oy = (S - w) // 2, 5
    for y in range(h):
        for x in range(w):
            col = nearest(px[y][x], [EMBER_TILE, MARK_INK, MARK_PAPER])
            if col == MARK_INK:
                f.set(ox + x + 1, oy + y + 1, EMBER_TILE_SHADE)
    for y in range(h):
        for x in range(w):
            col = nearest(px[y][x], [EMBER_TILE, MARK_INK, MARK_PAPER])
            if col != EMBER_TILE:
                f.set(ox + x, oy + y, col)


KINDS = {
    'karma': (karma, [1, 2, 3, 4]),
    'listed': (listed, [1, 2, 3, 4]),
    'favorite': (favorite, [1, 2, 3, 4]),
    'coeditors': (coeditors, [1, 2, 3, 4]),
}
SPECIAL = {'founder': founder}


def mark_ppm(folder):
    """The logo's mark alone, without its tile, at the size the founder's face holds it."""
    svg = open(MARK_SVG).read()
    paths = ''.join(re.findall(r'<path[^>]*/>', svg))
    mark = os.path.join(folder, 'mark.svg')
    open(mark, 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="96 112 320 288">{paths}</svg>')
    big, small = os.path.join(folder, 'mark.png'), os.path.join(folder, 'mark.ppm')
    subprocess.run(['rsvg-convert', '-w', str(MARK_PX * 8), mark, '-o', big], check=True)
    subprocess.run(['magick', big, '-background', '#e8541e', '-flatten', '-filter', 'box',
                    '-resize', f'{MARK_PX}x', '-depth', '8', small], check=True)
    return small


def write(c, name, folder):
    ppm = os.path.join(folder, f'{name}.ppm')
    c.write_ppm(ppm)
    subprocess.run(['magick', ppm, '-transparent', 'rgb(255,0,255)', '-strip',
                    f'PNG32:{os.path.join(OUT, name)}.png'], check=True)


with tempfile.TemporaryDirectory() as folder:
    MARK = mark_ppm(folder)
    for kind, draw in SPECIAL.items():
        c = Canvas(S, S, KEY)
        founder_frame(c)
        draw(c, 1)
        write(c, kind, folder)
    for kind, (draw, levels) in KINDS.items():
        for level in levels:
            c = Canvas(S, S, KEY)
            frame(c, level)
            draw(c, level)
            write(c, f'{kind}-{level}', folder)
print('drawn')
