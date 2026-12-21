# What each badge shows, on a face 26 by 23: fires that grow, maps that grow, a map framed ever more
# richly, and one island with a flag for each person who drew it.
import math
from pix import ramp_pick, hash01

W, H = 26, 23
INK = (24, 32, 50)
PAPER = (254, 250, 238)
LAND, LAND_SHADE = (246, 236, 206), (220, 202, 158)
SEA, SEA_DARK, SHALLOWS = (46, 124, 172), (34, 98, 146), (132, 200, 224)
SEPIA = [(98, 56, 32), (140, 86, 48), (190, 130, 76)]
FIRE = {'O': (120, 28, 20), 'R': (228, 74, 30), 'r': (250, 136, 44), 'A': (255, 204, 92), 'W': (255, 246, 212)}

STAMPS = {
    'peak': ['...I...', '..IwI..', '.IwwsI.', 'IwwsssI'],
    'summit': ['....I....', '...IwI...', '..IwwsI..', '.IwwsssI.', 'IwwwssssI'],
    'tree': ['.G.', 'GGD', 'GGD'],
    'pine': ['..p..', '..p..', '.ppq.', '.ppq.', 'pppqq', 'pppqq', '..t..'],
    'town': ['.R.', 'RRO', 'PIP'],
    'ship': ['...IF..', '...ISS.', '..SISSS', '.SSISSS', '...I...', 'HHHHHHH', '.hhhhh.'],
    'fire': ['...R...', '...RR..', '..RrR..', '.RRrrR.', '.RrArRR', 'RrrAArR', 'RrAWWAR', '.RAWWR.'],
    'blaze': ['.....R.....', '.....RR....', '....RrR....', '.R..RrrR...', '.RR.RrrR.R.', '.RrRrrrRRR.', 'RrrRrArrRrR',
              'RrrrrAArrrR', 'RrrAAAArrrR', 'RrrAAWAAArR', '.RrAWWWAAR.', '.RrAWWWAR..', '..RRAWARR..'],
    'logs': ['L.......L', '.LLl.lLL.', '..lLLLl..', 'LLl...lLL'],
    'brazier': ['MMMMMMMMMMMMM', '.mCcCcCCcCcm.', '.mmcCcCcCcmm.', '..mmmmmmmmm..', '...m..m..m...', '..mm..m..mm..', '..m...m...m..'],
    'tower': ['NNNNNNN', '.NnNnN.', '.NNnnn.', '.NNnnn.', '.NNnnn.', '.NNnnn.'],
    'rosette': ['..RrR..', '.RrArR.', 'RrAWArR', '.RrArR.', '..RrR..', '..O.O..', '.OO.OO.'],
}
FILLS = {
    **FIRE, 'I': INK, 'w': PAPER, 's': (184, 164, 128), 'G': (126, 156, 84), 'D': (72, 108, 62), 'P': PAPER, 'S': PAPER,
    'F': (250, 136, 44), 'H': (140, 86, 48), 'h': (92, 52, 30), 'L': (150, 92, 52), 'l': (92, 52, 32),
    'p': (22, 52, 56), 'q': (12, 32, 42), 't': (40, 26, 24), 'M': (112, 116, 134), 'm': (52, 54, 70),
    'C': (255, 204, 92), 'c': (228, 74, 30), 'N': (120, 112, 124), 'n': (66, 62, 82),
}


def stamp(f, name, x, y):
    for j, row in enumerate(STAMPS[name]):
        for i, key in enumerate(row):
            if key in FILLS:
                f.set(x + i, y + j, FILLS[key])


def dots(f, color, *points):
    for x, y in points:
        f.set(x, y, color)


def glow(f, ramp, cx, cy, reach, squash=1.0):
    """A sky lit from a point: the ramp's last color at the point, its first from `reach` on."""
    for y in range(H):
        for x in range(W):
            f.set(x, y, ramp_pick(ramp, 1 - math.hypot(x - cx, (y - cy) * squash) / reach, x, y))


STAR, FAINT = (226, 234, 250), (126, 142, 178)


def kindling(f):
    glow(f, [(10, 18, 38), (22, 26, 52), (60, 34, 52), (132, 56, 40)], 12.5, 19, 16)
    dots(f, STAR, (4, 4), (18, 3), (22, 7)); dots(f, FAINT, (8, 6), (13, 2), (21, 3), (6, 10))
    for x in range(W):
        ground = 19 + (x < 5 or x > 20) * -1
        for y in range(ground, H):
            f.set(x, y, (62, 38, 34) if y == ground and 6 < x < 19 else (30, 26, 34))
    stamp(f, 'pine', 1, 12); stamp(f, 'pine', 20, 12); stamp(f, 'pine', 17, 11)
    stamp(f, 'logs', 8, 17); stamp(f, 'fire', 9, 10)
    dots(f, FIRE['A'], (14, 7), (10, 5)); dots(f, FIRE['r'], (15, 9), (11, 8))


def ember(f):
    glow(f, [(22, 14, 30), (56, 20, 34), (112, 34, 30), (178, 66, 32)], 12.5, 10, 15)
    for x in range(W):
        for y in (21, 22):
            f.set(x, y, (26, 18, 28))
    stamp(f, 'brazier', 6, 14); stamp(f, 'blaze', 7, 2)
    dots(f, FIRE['W'], (5, 5), (20, 7)); dots(f, FIRE['A'], (4, 10), (21, 3), (18, 3), (7, 3)); dots(f, FIRE['r'], (3, 7), (22, 11))


def blaze(f):
    """A beacon lit on the highest peak, and another answering far off."""
    glow(f, [(8, 14, 42), (18, 26, 70), (62, 38, 88), (150, 58, 60), (232, 112, 48)], 13, 6, 17)
    dots(f, STAR, (3, 3), (22, 2), (4, 8)); dots(f, FAINT, (6, 5), (20, 5), (23, 7))
    for x in range(W):
        for y in range(H):
            far = 16 + abs(x - 3) // 2 if x < 9 else 17 + abs(x - 22) // 2
            if y >= far:
                f.set(x, y, (36, 38, 78))
    for y in range(14, H):
        half = (y - 14) + 3
        for x in range(13 - half, 14 + half):
            ridge = x - 13 + (1 if hash01(y, 3) > 0.5 else 0)
            f.set(x, y, (250, 176, 104) if ridge < 0 and y < 17 else (150, 134, 160) if ridge < 0 else (58, 54, 92))
    stamp(f, 'tower', 10, 14)
    stamp(f, 'blaze', 8, 1)
    dots(f, FIRE['A'], (3, 14), (3, 15), (6, 3), (20, 4)); dots(f, FIRE['R'], (3, 13), (19, 8), (5, 6)); dots(f, FIRE['W'], (21, 9))


BRICK = [(214, 118, 76), (176, 84, 54), (118, 50, 38)]


def kiln(f):
    """A great kiln at full heat, sparks from its chimney."""
    glow(f, [(10, 14, 40), (22, 24, 66), (52, 36, 88)], 12.5, 14, 17)
    dots(f, STAR, (3, 3), (7, 2), (22, 3)); dots(f, FAINT, (4, 7), (23, 7))
    for y in range(3, 8):
        for x in range(10, 16):
            f.set(x, y, BRICK[2] if x == 15 or y == 4 else BRICK[0] if x == 10 or y == 3 else BRICK[1])
    for y in range(6, 21):
        for x in range(W):
            d = math.hypot((x - 12.5) / 10.5, (y - 17) / 11) if y < 17 else abs(x - 12.5) / 10.5
            if d > 1:
                continue
            course = y // 2
            mortar = y % 2 == 1 and (x + course % 2 * 2) % 4 == 0
            f.set(x, y, INK if d > 0.94 else BRICK[2] if mortar else BRICK[0] if x < 8 and y % 2 else BRICK[1])
    for y in range(9, 21):
        for x in range(W):
            d = math.hypot(x - 12.5, y - 15) if y < 15 else abs(x - 12.5)
            if d <= 4.6:
                f.set(x, y, ramp_pick([FIRE['R'], FIRE['r'], FIRE['A'], FIRE['W']], 1.15 - math.hypot(x - 12.5, (y - 18)) / 8, x, y))
            elif d <= 6.3:
                wedge = int(math.atan2(15 - y, x - 12.5) / math.pi * 7) if y < 15 else y // 2
                f.set(x, y, (255, 214, 140) if wedge % 2 else (232, 164, 84))
    for x in range(W):
        for y in (21, 22):
            f.set(x, y, (255, 190, 96) if y == 21 and 7 < x < 18 else (52, 28, 40))
    dots(f, FIRE['W'], (12, 1), (17, 1)); dots(f, FIRE['A'], (14, 0), (10, 1), (19, 4), (13, 2)); dots(f, FIRE['r'], (8, 4), (18, 5))


def land(*rows):
    """A mask of land from rows of (y, (from, to), ...)."""
    cells = set()
    for y, *spans in rows:
        for a, b in spans:
            cells.update((x, y) for x in range(a, b + 1))
    return cells


def chart(f, cells, x0=0, y0=0, width=W, height=H, sea=(SEA, SEA_DARK), lined=SHALLOWS, ground=(LAND, LAND_SHADE), coast=INK):
    """A map as the app draws one: an inked coast, a water line round it, the ground shaded to the south-east."""
    within = lambda x, y: 0 <= x < width and 0 <= y < height
    water = lambda x, y: within(x, y) and (x, y) not in cells
    for y in range(height):
        for x in range(width):
            if (x, y) in cells:
                edge = any(water(x + i, y + j) for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)))
                shade = any(water(x + i, y + j) for i, j in ((2, 0), (0, 2), (1, 1)))
                f.set(x0 + x, y0 + y, coast if edge else ground[1] if shade else ground[0])
                continue
            line = lined and any((x + i, y + j) in cells for i, j in ((2, 0), (-2, 0), (0, 2), (0, -2), (1, 1), (1, -1), (-1, 1), (-1, -1))) \
                and not any((x + i, y + j) in cells for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1)))
            f.set(x0 + x, y0 + y, lined if line else ramp_pick(sea, (y / height) * 1.1 - 0.1, x, y))


def waves(f, *points):
    for x, y in points:
        dots(f, SHALLOWS, (x, y), (x + 1, y - 1), (x + 2, y))


def landfall(f):
    chart(f, land((3, (12, 18)), (4, (10, 20)), (5, (9, 22)), (6, (9, 22)), (7, (10, 23)), (8, (9, 23)), (9, (9, 22)), (10, (10, 21)), (11, (12, 21)), (12, (13, 18))))
    waves(f, (2, 4), (19, 18), (3, 9))
    stamp(f, 'summit', 11, 4); stamp(f, 'tree', 19, 7); stamp(f, 'tree', 14, 9); stamp(f, 'ship', 2, 13)


def archipelago(f):
    chart(f, land((2, (4, 7), (17, 21)), (3, (2, 9), (15, 22)), (4, (2, 10), (14, 23)), (5, (2, 10), (14, 23)), (6, (3, 9), (15, 22)), (7, (5, 7), (16, 20)),
                  (12, (14, 19)), (13, (11, 21)), (14, (10, 22)), (15, (10, 23)), (16, (11, 23)), (17, (11, 22)), (18, (13, 21)), (19, (15, 18))))
    dots(f, PAPER, (7, 10), (9, 11), (11, 10), (13, 9), (15, 9))
    stamp(f, 'tree', 5, 3); stamp(f, 'peak', 15, 2); stamp(f, 'peak', 12, 13); stamp(f, 'tree', 19, 14); stamp(f, 'ship', 2, 13)


def continent(f):
    chart(f, land((1, (8, 16)), (2, (6, 19)), (3, (5, 21)), (4, (4, 22)), (5, (3, 22)), (6, (3, 23)), (7, (3, 23)), (8, (2, 23)), (9, (2, 21)), (10, (2, 19)), (11, (3, 19)),
                  (12, (3, 20)), (13, (4, 22)), (14, (5, 23)), (15, (6, 23)), (16, (8, 23)), (17, (9, 22)), (18, (10, 20)), (19, (11, 17))))
    dots(f, SEA, (11, 9), (11, 10), (10, 11), (10, 12), (9, 13), (9, 14), (8, 15), (8, 16))
    stamp(f, 'peak', 4, 5); stamp(f, 'summit', 8, 3); stamp(f, 'peak', 15, 4)
    stamp(f, 'tree', 14, 10); stamp(f, 'tree', 18, 13); stamp(f, 'tree', 15, 15); stamp(f, 'town', 5, 10); stamp(f, 'town', 11, 14); stamp(f, 'town', 19, 6)


def atlas(f):
    """The atlas open under its own light, gilt on its edges."""
    glow(f, [(16, 16, 48), (32, 30, 84), (84, 60, 120), (222, 160, 92)], 12.5, 8, 17)
    dots(f, PAPER, (3, 3), (21, 2), (12, 1)); dots(f, FIRE['A'], (6, 2), (17, 1), (23, 5), (2, 7))
    gilt, cover = (242, 198, 82), (166, 40, 28)
    for y in range(5, 21):
        for x in range(1, 25):
            f.set(x, y, cover if y < 20 else (104, 22, 22))
    for y in range(4, 19):
        for x in range(2, 24):
            f.set(x, y, gilt if y == 18 or x in (2, 23) else PAPER)
    for y in range(4, 19):
        dots(f, (214, 194, 150), (12, y)); dots(f, (170, 144, 104), (13, y))
    left = land((1, (2, 5)), (2, (1, 6)), (3, (1, 7)), (4, (1, 7)), (5, (2, 7)), (6, (2, 6)), (7, (3, 6)), (8, (3, 5)), (9, (4, 4)))
    right = land((1, (1, 4)), (2, (1, 5)), (3, (2, 4)), (5, (4, 6)), (6, (2, 7)), (7, (1, 7)), (8, (2, 7)), (9, (3, 5)))
    chart(f, left, 3, 5, 9, 11, lined=None); chart(f, right, 14, 5, 9, 11, lined=None)
    dots(f, INK, (6, 9), (7, 8), (8, 9)); dots(f, FILLS['s'], (7, 9)); dots(f, FILLS['G'], (18, 12), (19, 12)); dots(f, FIRE['R'], (16, 7), (7, 12))
    dots(f, (170, 144, 104), *((x, 17) for x in (4, 6, 8, 10, 15, 17, 19, 21)))
    dots(f, FIRE['r'], (13, 19), (13, 20), (13, 21), (14, 21)); dots(f, FIRE['R'], (14, 19), (14, 20), (14, 22))


ISLE = land((2, (4, 10)), (3, (3, 12)), (4, (2, 13)), (5, (2, 13)), (6, (3, 13)), (7, (4, 11)), (8, (6, 9)))
REALM = land((1, (3, 6)), (2, (1, 8)), (3, (0, 9)), (4, (0, 10), (13, 14)), (5, (1, 9), (12, 15)), (6, (3, 7), (12, 14)), (7, (4, 6)))


def hung(f, wall, moulding, thick, lamp, isle=ISLE, night=False):
    """The island in a frame on a wall; `night` paints it in gold on ink."""
    for y in range(H):
        for x in range(W):
            lit = max(0.0, 1 - math.hypot((x - 12.5) / 1.5, y - 2) / 15) if lamp else 0.35
            f.set(x, y, ramp_pick(wall, lit, x, y) if lamp else wall[1])
            if y >= 21:
                f.set(x, y, INK)
    light, face, dark = moulding
    x0, y0, x1, y1 = 5 - thick, 5 - min(thick, 2) + 1, 20 + thick, 15 + thick + (0 if thick > 2 else 1)
    dots(f, wall[0], *((x, y1 + 1) for x in range(x0 + 1, x1 + 2)))
    dots(f, wall[0], *((x1 + 1, y) for y in range(y0 + 1, y1 + 2)))
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            ring = min(x - x0, x1 - x, y - y0, y1 - y)
            if ring < thick:
                low = ring in (y1 - y, x1 - x)
                outer, inner = ring == 0, ring == thick - 1 and thick > 1
                f.set(x, y, (dark if low else light) if outer else (light if low else dark) if inner else face)
    width, height = x1 - x0 + 1 - 2 * thick, y1 - y0 + 1 - 2 * thick
    left, top = x0 + thick, y0 + thick
    lift = (height - 11) // 2
    cells = {(x + (width - 16) // 2, y + lift) for x, y in isle}
    if night:
        chart(f, cells, left, top, width, height, ((34, 42, 96), (20, 26, 66)), None, ((255, 226, 140), (226, 170, 66)), (110, 66, 20))
    else:
        chart(f, cells, left, top, width, height, lined=SHALLOWS if thick > 1 else None)
    return left + (width - 16) // 2, top + lift


GILT = ((255, 246, 204), (242, 198, 82), (170, 116, 28))
PLASTER = [(58, 40, 40), (84, 60, 54), (120, 86, 68), (184, 140, 98)]


def framed(f):
    x, y = hung(f, PLASTER, (SEPIA[2], SEPIA[1], SEPIA[0]), 1, False)
    stamp(f, 'tree', x + 6, y + 3)
    dots(f, INK, (12, 2), (13, 2), (11, 3), (14, 3), (10, 4), (15, 4))


def exhibited(f):
    x, y = hung(f, PLASTER, ((255, 186, 110), (226, 100, 40), (140, 44, 22)), 2, False)
    stamp(f, 'peak', x + 3, y + 3); stamp(f, 'tree', x + 9, y + 3)
    dots(f, INK, (12, 1), (13, 1), (11, 2), (14, 2), (10, 3), (15, 3))


def lamp(f):
    for x in range(8, 18):
        dots(f, GILT[1], (x, 1)); dots(f, PAPER, (x, 2))


def gilded(f):
    x, y = hung(f, [(28, 30, 62), (42, 46, 92), (66, 70, 128), (104, 108, 166)], GILT, 2, True)
    stamp(f, 'peak', x + 3, y + 3); stamp(f, 'tree', x + 9, y + 3)
    lamp(f)


def masterwork(f):
    x, y = hung(f, [(64, 12, 24), (104, 20, 32), (140, 32, 38), (178, 56, 48)], GILT, 3, True, REALM, night=True)
    stamp(f, 'peak', x + 1, y + 1)
    dots(f, PAPER, (x + 14, y + 1)); dots(f, (150, 164, 224), (x + 11, y), (x + 1, y + 7))
    lamp(f); stamp(f, 'rosette', 18, 13)


FLAGS = [((240, 84, 44), (168, 40, 24)), ((60, 104, 220), (32, 58, 150)), ((250, 200, 70), (190, 126, 28)),
         ((168, 84, 200), (110, 48, 140)), ((40, 164, 136), (22, 108, 94)), ((232, 84, 130), (164, 44, 86))]
FLAG_REACH = (3, 5, 4, 2)
HOME = land((5, (9, 16)), (6, (6, 19)), (7, (4, 21)), (8, (3, 22)), (9, (2, 22)), (10, (2, 23)), (11, (2, 23)), (12, (2, 23)), (13, (3, 23)), (14, (3, 22)), (15, (4, 21)), (16, (6, 20)), (17, (9, 17)))


def drawn_by(*poles):
    def scene(f):
        chart(f, HOME)
        for x, y in sorted(((4, 9), (18, 13)), key=lambda at: at[1]):
            if all(abs(px - x - 1) > 2 or not (y - 3 < py + 7 < y + 5) for px, py in poles):
                stamp(f, 'tree', x, y)
        for (x, y), (lit, dim) in zip(poles, FLAGS):
            dots(f, INK, *((x, y + j) for j in range(8)))
            dots(f, FILLS['s'], (x + 1, y + 7), (x + 2, y + 7))
            for j, reach in enumerate(FLAG_REACH):
                dots(f, dim if j == 3 else lit, *((x + i, y + j) for i in range(1, reach + 1)))
                f.set(x + reach, y + j, dim)
    return scene


# The left half of the logo's arch, its blocks apart as in the mark.
KILN_ARCH = [
    '......aa', '...a.abb', '..abb.bb', '.abbbb.b', '..bbbc..', 'aa.bc...', 'abb.....', 'abbc....',
    'abbc....', '........', 'abbc....', 'abbc....', 'abbc....', 'abbc....', 'bbcc....',
]
KILN_FLAME = ['...R....', '...RR...', '..RrR...', '.RRrrR..', '.RrrrRR.', 'RRrArrR.', 'RrAAArRR', 'RrAWWArR', '.RAWWAR.', '.RAWWAR.']


def gold_kiln(c, x0, y0, gold):
    """The logo: its arch in gold, lit from the left, round its flame."""
    away = {'a': 'b', 'b': 'b', 'c': 'c'}
    for y, row in enumerate(KILN_ARCH):
        for x, key in enumerate(row):
            if key in gold:
                c.set(x0 + x, y0 + y, gold[key])
                c.set(x0 + 15 - x, y0 + y, gold['c' if x == 0 else away[key]])
    for y, row in enumerate(KILN_FLAME):
        for x, key in enumerate(row):
            if key in FIRE:
                c.set(x0 + 4 + x, y0 + 5 + y, FIRE[key])


SCENES = {
    'karma': [kindling, ember, blaze, kiln],
    'listed': [landfall, archipelago, continent, atlas],
    'favorite': [framed, exhibited, gilded, masterwork],
    'coeditors': [
        drawn_by((8, 6), (15, 8)),
        drawn_by((6, 6), (12, 9), (18, 4)),
        drawn_by((5, 6), (10, 9), (13, 3), (18, 8)),
        drawn_by((5, 5), (10, 2), (16, 4), (7, 10), (13, 9), (18, 10)),
    ],
}
