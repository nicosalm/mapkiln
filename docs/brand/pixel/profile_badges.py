# The profile's badges (PLAN D135): a scene let into a fired tile. The tile is the level, richer at
# each: bare clay, ember glaze with studs, cobalt trimmed in gold under a gem, and gold under a crown.
# Founder has no levels and is no tile: a struck medal of obsidian and gold, on a ribbon.
# Writes <kind>-<level>.png and founder.png, 36 by 36 with a clear surround, into the app's assets or
# the folder named. Run from anywhere: python3 docs/brand/pixel/profile_badges.py [folder]
import math, os, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from pix import Canvas, ramp_pick
import badge_scenes

ASSETS = os.path.join(HERE, '../../../apps/web/src/lib/assets/badges')
SIZE = 36
# Drawn on a key color no badge uses, which becomes the clear surround.
KEY = (255, 0, 255)

TILE_X0, TILE_Y0, TILE_X1, TILE_Y1 = 3, 5, 32, 31
FOOT, CUT, RIM = 3, 3, 2
FACE_X0, FACE_Y0 = TILE_X0 + RIM, TILE_Y0 + RIM

GOLD = {'a': (255, 246, 204), 'b': (242, 198, 82), 'c': (184, 130, 34), 'd': (96, 60, 14)}
GEMS = {'I': (232, 250, 255), 'i': (120, 206, 240), 'j': (44, 124, 190), 'R': (240, 84, 44), 'r': (160, 28, 26), 'W': (255, 255, 255)}
# Lit edge, glaze, shaded edge, foot.
GLAZES = {
    1: [(214, 156, 124), (184, 118, 88), (150, 88, 62), (98, 54, 38)],
    2: [(255, 208, 132), (242, 126, 46), (196, 70, 26), (128, 38, 18)],
    3: [(158, 186, 250), (54, 88, 204), (32, 54, 146), (15, 25, 80)],
    4: [GOLD['a'], GOLD['b'], GOLD['c'], GOLD['d']],
}

# Left halves of what stands on a tile's top edge; the right half mirrors it.
GEM = ['..dda', '.dbIi', 'dbIii', '.dbij', '..dbb']
CROWN = [
    '.......d',
    '......da',
    '.d...dab',
    'dad.dabR',
    'dabdabbR',
    'dbbbbbbb',
    '.dcccccc',
]


def inside(x, y, x0, y0, x1, y1, cut):
    if not (x0 <= x <= x1 and y0 <= y <= y1):
        return False
    return min(x - x0, x1 - x) + min(y - y0, y1 - y) >= cut


def on_tile(x, y):
    return inside(x, y, TILE_X0, TILE_Y0, TILE_X1, TILE_Y1, CUT)


def on_face(x, y):
    return inside(x, y, TILE_X0 + RIM, TILE_Y0 + RIM, TILE_X1 - RIM, TILE_Y1 - RIM, CUT - 1)


class Face:
    """The tile's face, 26 by 23, addressed from its own corner; what falls outside is not drawn."""
    def __init__(self, canvas):
        self.canvas = canvas

    def set(self, x, y, color):
        if on_face(x + FACE_X0, y + FACE_Y0):
            self.canvas.set(x + FACE_X0, y + FACE_Y0, color)


def mirrored(c, half, y0, fills):
    middle = SIZE // 2
    for y, row in enumerate(half):
        for x, key in enumerate(row):
            if key in fills:
                left = middle - len(row) + x
                c.set(left, y0 + y, fills[key])
                c.set(SIZE - 1 - left, y0 + y, fills[key])


def tile(c, level):
    lit, glaze, shaded, foot = GLAZES[level]
    for y in range(SIZE):
        for x in range(SIZE):
            if on_tile(x, y):
                edge = not on_tile(x, y - 1) or (level > 1 and not on_tile(x - 1, y) and y < SIZE // 2)
                c.set(x, y, lit if edge else shaded if not on_tile(x + 1, y) else glaze)
            elif inside(x, y, TILE_X0, TILE_Y0 + FOOT, TILE_X1, TILE_Y1 + FOOT, CUT):
                c.set(x, y, foot)


def bevel(c, level):
    """The edge of the well the scene lies in: shadow above, light below; gold from cobalt up."""
    _, _, shaded, foot = GLAZES[level]
    above, below = (GOLD['c'], GOLD['b']) if level == 3 else (foot, shaded)
    for y in range(SIZE):
        for x in range(SIZE):
            if on_face(x, y):
                if not on_face(x, y - 1) or not on_face(x - 1, y):
                    c.set(x, y, above)
                elif not on_face(x, y + 1) or not on_face(x + 1, y):
                    c.set(x, y, below)


def ornament(c, level):
    if level == 1:
        for x, y in ((8, 30), (24, 6), (3, 19), (32, 13), (27, 30)):
            c.set(x, y, GLAZES[1][2])
    if level == 2:
        for x in (TILE_X0 + 3, TILE_X1 - 3):
            for y in (TILE_Y0 + 3, TILE_Y1 - 3):
                c.set(x, y, GLAZES[2][3])
                c.set(x - 1, y, GOLD['b']); c.set(x, y - 1, GOLD['b']); c.set(x - 1, y - 1, GOLD['a'])
    if level >= 3:
        light, dark = (GOLD['a'], GOLD['c']) if level == 3 else (GEMS['W'], GOLD['d'])
        for x, inward in ((TILE_X0, 1), (TILE_X1, -1)):
            for y, down in ((TILE_Y0, 1), (TILE_Y1, -1)):
                for step in range(CUT + 1):
                    c.set(x + inward * step, y + down * (CUT - step), light if down > 0 else dark)
                    if level == 3:
                        for inner in (1, 2):
                            if not on_face(x + inward * step, y + down * (CUT - step + inner)):
                                c.set(x + inward * step, y + down * (CUT - step + inner), GOLD['b'])
    if level == 3:
        mirrored(c, GEM, 2, {**GOLD, **GEMS})
        c.set(SIZE // 2, 4, GEMS['j'])
        c.set(SIZE // 2, 3, GEMS['i'])
    if level == 4:
        mirrored(c, CROWN, 0, {**GOLD, **GEMS})
        c.set(SIZE // 2, 3, GEMS['r'])
        c.set(SIZE // 2, 4, GEMS['r'])
        c.set(SIZE // 2 - 1, 3, (255, 190, 150))
        for x in range(TILE_X0 + 4, TILE_X1 - 3):
            if (x - TILE_X0) % 3 == 0:
                c.set(x, TILE_Y1 + 2, GOLD['c'])


MEDAL_X, MEDAL_Y, MEDAL_R = 17.5, 15.0, 14.0
# The medal's edge is cut in points, this many of them and this deep.
POINTS, POINT_DEPTH = 16, 1.0
OBSIDIAN = [(10, 10, 20), (24, 22, 42), (44, 38, 72)]
RIBBON = [(250, 124, 58), (214, 62, 28), (130, 28, 18)]


def founder(c):
    """The logo's kiln in gold on obsidian, its fire lit, struck as a medal."""
    for y in range(24, SIZE):
        for x in range(6, 15):
            tail = SIZE - 1 - (1 if x in (6, 14) else 0) - max(0, 3 - abs(x - 10))
            if y <= tail:
                color = RIBBON[2] if x in (6, 14) or y == tail else GOLD['b'] if x == 10 else RIBBON[0] if x < 10 else RIBBON[1]
                c.set(x, y, color)
                c.set(SIZE - 1 - x, y, color)
    for y in range(SIZE):
        for x in range(SIZE):
            dx, dy = x - MEDAL_X, y - MEDAL_Y
            d = math.hypot(dx, dy)
            edge = MEDAL_R + POINT_DEPTH * math.cos(POINTS * math.atan2(dy, dx))
            if d > edge:
                continue
            light = -(dx + dy) / (d * math.sqrt(2)) if d else 0
            if d > edge - 1:
                color = GOLD['d']
            elif d > MEDAL_R - 3:
                color = GOLD['a'] if light > 0.55 else GOLD['b'] if light > -0.35 else GOLD['c']
            elif d > MEDAL_R - 4:
                color = GOLD['d'] if light > 0 else GOLD['b']
            else:
                sheen = 0.5 - (dx + dy) / 26
                color = ramp_pick(OBSIDIAN, sheen, x, y)
            c.set(x, y, color)
    badge_scenes.gold_kiln(c, 10, 7, GOLD)


def write(c, name, scratch, out):
    ppm = os.path.join(scratch, f'{name}.ppm')
    c.write_ppm(ppm)
    subprocess.run(['magick', ppm, '-transparent', 'rgb(255,0,255)', '-strip',
                    f'PNG32:{os.path.join(out, name)}.png'], check=True)


def main(out):
    with tempfile.TemporaryDirectory() as scratch:
        medal = Canvas(SIZE, SIZE, KEY)
        founder(medal)
        write(medal, 'founder', scratch, out)
        for kind, scenes in badge_scenes.SCENES.items():
            for level, scene in enumerate(scenes, 1):
                c = Canvas(SIZE, SIZE, KEY)
                tile(c, level)
                scene(Face(c))
                bevel(c, level)
                ornament(c, level)
                write(c, f'{kind}-{level}', scratch, out)


main(sys.argv[1] if len(sys.argv) > 1 else ASSETS)
