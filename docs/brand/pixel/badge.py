# The 88 by 31 badge: the mascot on the shore of a lake, "mapkiln" with the kiln as its last letter
# before a range under the moon, and the fire's light on the snow and the water, in a silver border.
# Only the fire is warm: the letters, the moon and the border are neutral or cool. Drawn at its own
# size, a pixel each, so its dithering is its texture.
import math, os, sys
from pix import Canvas, ramp_pick, hash01, draw_sprite, ember_colour, encode, LOOP_FRAMES, BLINK_FRAME
from sprite import frames, FILLS

W, H = 88, 31
SPRITE_AT = (11, 4)
NIGHT = [(1, 12, 25), (8, 18, 38), (30, 20, 46), (70, 24, 42), (118, 34, 28), (166, 50, 22), (214, 78, 28)]
SHORE = [(24, 34, 52), (45, 39, 43), (91, 51, 41), (169, 70, 38), (231, 86, 35), (245, 134, 50)]
WATER = [(6, 22, 44), (12, 36, 64), (30, 34, 62), (92, 40, 48), (178, 62, 32), (245, 134, 50)]
# The border's rings from the outside in, each by its color along the top and left and along the rest:
# a dark line that holds the edge on a light page, and a silver one that holds it on a dark page.
BORDER = [((14, 22, 34), (14, 22, 34)), ((206, 213, 224), (92, 108, 130))]
FLOOR_Y = 25
FIRE_AT = (18.5, 19.5)
KILN_AT = (72.5, 18.0)
PAPER = (254, 253, 253)
SHADOW = (0, 5, 12)
# The range, back to front: each peak's column, its top and the colors of its two sides. The west
# side faces the fire, and takes more of its light the nearer it stands.
PEAKS = [(35, 12, 'far'), (72, 9, 'far'), (84, 13, 'far'), (45, 7, 'near'), (60, 4, 'near')]
SIDES = {'far': ((30, 38, 72), (20, 28, 56)), 'near': ((46, 56, 98), (26, 34, 68))}
SNOW = ((158, 172, 212), (84, 98, 146))
SNOW_ROWS = 4
FIRELIGHT = (214, 92, 52)
PINES = [(79, 7), (82, 9), (85, 6), (3, 7), (6, 5)]
PINE, PINE_DARK = (18, 52, 56), (10, 32, 42)
MOON_AT, MOON_RADIUS = (79.5, 6.5), 3.1
MOON, MOON_SHADE = (240, 242, 247), (170, 180, 206)
# A star falls once in the loop, a few frames long.
FALLING_FROM, FALLING_FRAMES = 15, 4
EMBERS = 16
EMBER_LIFE = LOOP_FRAMES // 2

# "mapkiln" in its bold pixel face, the kiln as its last n with a flame inside: `w` a letter's
# pixel, the rest the sprite's colours. Its top left corner stands at WORDMARK_AT.
WORDMARK_AT = (30, 8)
WORDMARK = [
    '..................................................',
    '..................................................',
    '..........................ww........ww............',
    '..........................ww.....ww.ww............',
    '..........................ww........ww............',
    '...wwwwwww...wwww..wwwww..ww..ww.ww.ww..wwwww.....',
    '...ww.ww.ww.....ww.ww..ww.ww.ww..ww.ww.ww...ww....',
    '...ww.ww.ww..wwwww.ww..ww.wwww...ww.ww.ww...ww....',
    '...ww.ww.ww.ww..ww.ww..ww.www....ww.ww.ww.R.ww....',
    '...ww.ww.ww.ww..ww.ww..ww.wwww...ww.ww.wwRrRww....',
    '...ww.ww.ww.ww..ww.ww..ww.ww.ww..ww.ww.wwrArww....',
    '...ww.ww.ww..wwwww.wwwww..ww..ww.ww.ww.wwAWAww....',
    '...................ww.............................',
    '...................ww.............................',
    '...................ww.............................',
    '..................................................',
]

def letters():
    """The wordmark's pixels: the letters, and the kiln's own flame with its colours."""
    ink, flame = [], []
    for dy, row in enumerate(WORDMARK):
        for dx, ch in enumerate(row):
            x, y = WORDMARK_AT[0] + dx, WORDMARK_AT[1] + dy
            if ch == 'w':
                ink.append((x, y))
            elif ch in FILLS:
                flame.append((x, y, FILLS[ch]))
    return ink, flame

def glow(x, y, f):
    flicker = 1 + 0.06 * math.sin(f * math.pi / 2)
    fire = max(0.0, 1 - math.hypot(x + 0.5 - FIRE_AT[0], (y + 0.5 - FIRE_AT[1]) * 1.3) / 27) ** 1.3 * 1.05
    kiln = max(0.0, 1 - math.hypot(x + 0.5 - KILN_AT[0], (y + 0.5 - KILN_AT[1]) * 1.2) / 11) ** 1.4 * 0.55
    floor = max(0.0, 1 - abs(y - FLOOR_Y) / 7) ** 2 * 0.22 * max(0.0, 1 - abs(x - FIRE_AT[0]) / 60)
    grain = (hash01(x, y) - 0.5) * 0.10
    dusk = max(0.0, 1 - y / 14) * 0.2
    return (fire + kiln + floor) * flicker + grain + dusk

STARS = [(37, 4), (50, 3), (54, 6), (67, 3), (71, 6), (85, 3), (33, 8), (40, 8)]
STAR = [(54, 68, 96), (110, 128, 160), (190, 204, 226)]

def embers(f):
    out = []
    for k in range(EMBERS):
        phase = int(hash01(k, 7) * LOOP_FRAMES)
        age = ((f + phase) % EMBER_LIFE) / EMBER_LIFE
        near_kiln = k % 5 == 4
        x0 = 71 + int(hash01(k, 8) * 4) if near_kiln else 5 + int(hash01(k, 9) * 24)
        y0 = 15 if near_kiln else 12 + int(hash01(k, 10) * 12)
        rise = age * (y0 - 1)
        drift = age * (2 + hash01(k, 11) * 3)
        sway = math.sin(age * math.tau + hash01(k, 12) * math.tau)
        out.append((x0 + round(drift + sway), y0 - round(rise), ember_colour(age)))
    return out

def mixed(a, b, share):
    return tuple(round(p + (q - p) * share) for p, q in zip(a, b))

def moon(c):
    cx, cy = MOON_AT
    for y in range(H):
        for x in range(W):
            if math.hypot(x - cx, y - cy) <= MOON_RADIUS:
                c.set(x, y, MOON_SHADE if math.hypot(x - cx + 1.4, y - cy + 1.2) > MOON_RADIUS else MOON)

def mountains(c):
    for px, top, depth in PEAKS:
        west, east = SIDES[depth]
        for y in range(top, FLOOR_Y):
            half = y - top
            for x in range(px - half, px + half + 1):
                facing = x < px + (1 if hash01(px, y) > 0.5 else 0)
                snowy = depth == 'near' and half < SNOW_ROWS + (hash01(x, px) > 0.5)
                colour = (SNOW if snowy else (west, east))[0 if facing else 1]
                warmth = max(0.0, 1 - (x - FIRE_AT[0]) / 46) * max(0.3, 1 - half / 22) if facing else 0
                if 1 <= x < W - 1:
                    c.set(x, y, ramp_pick([mixed(colour, FIRELIGHT, step / 6) for step in range(5)], warmth, x, y))

def pines(c):
    for px, tall in PINES:
        for j in range(tall):
            half = min(2, (j + 1) // 2 if j < 4 else 1 + j % 2)
            for x in range(px - half, px + half + 1):
                if 1 <= x < W - 1:
                    c.set(x, FLOOR_Y - tall + j, PINE if x <= px else PINE_DARK)

def lake(c, f):
    """The water under the shore: the fire's light in broken lines that shift, and the moon's."""
    for x in range(1, W - 1):
        c.set(x, FLOOR_Y, ramp_pick(SHORE, glow(x, FLOOR_Y, f) * 1.25, x, FLOOR_Y))
        for y in range(FLOOR_Y + 1, H - 1):
            depth = y - FLOOR_Y
            ripple = math.sin(x * 0.9 + depth * 2.1 + f * math.tau / LOOP_FRAMES * 3)
            fire = max(0.0, 1 - abs(x - FIRE_AT[0]) / (13 + depth * 2)) * (0.95 if ripple > -0.2 else 0.45)
            c.set(x, y, ramp_pick(WATER, max(fire, 0.12 + 0.1 * ripple), x, y))
            if abs(x - MOON_AT[0]) <= 3 - depth * 0.5 and ripple > 0.1:
                c.set(x, y, MOON_SHADE)

def border(c):
    for inset, (lit, shade) in enumerate(BORDER):
        right, foot = W - 1 - inset, H - 1 - inset
        for x in range(inset, right + 1):
            c.set(x, inset, lit)
            c.set(x, foot, shade)
        for y in range(inset + 1, foot):
            c.set(inset, y, lit)
            c.set(right, y, shade)
        c.set(right, inset, shade)

def falling_star(c, f):
    step = f - FALLING_FROM
    if 0 <= step < FALLING_FRAMES:
        for tail in range(3):
            c.set(49 - step * 4 + tail * 2, 2 + step - tail // 2, STAR[2 - tail])

def render(out_dir):
    sway, blink = frames()
    ink, kiln_flame = letters()
    ink_set = set(ink)
    around = {(x + i, y + j) for x, y in ink for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1))} - ink_set - {(x, y) for x, y, _ in kiln_flame}
    flame_top = min(y for _, y, _ in kiln_flame)
    os.makedirs(out_dir, exist_ok=True)
    for f in range(LOOP_FRAMES):
        c = Canvas(W, H, NIGHT[0])
        for y in range(H):
            for x in range(W):
                c.set(x, y, ramp_pick(NIGHT, glow(x, y, f), x, y))
        for k, (x, y) in enumerate(STARS):
            c.set(x, y, STAR[int(hash01(k, f // 2) * len(STAR))])
        falling_star(c, f)
        moon(c)
        mountains(c)
        pines(c)
        lake(c, f)
        for x, y in around:
            c.set(x, y, SHADOW)
        for x, y, colour in embers(f):
            if 1 <= x < W - 1 and 1 <= y < H - 1 and (x, y) not in ink_set:
                c.set(x, y, colour)
        for x, y in ink:
            c.set(x, y, PAPER)
        # The kiln's flame flickers: its tip leans one way and the other.
        for x, y, colour in kiln_flame:
            c.set(x, y, colour)
        lean = (0, -1, 0, 1)[(f // 2) % 4]
        tip = [(x, y) for x, y, _ in kiln_flame if y == flame_top]
        for x, y in tip:
            c.set(x, y, SHADOW)
            c.set(x + lean, y, FILLS['R'])
        rows = blink if f == BLINK_FRAME else sway[f % len(sway)]
        draw_sprite(c, rows, *SPRITE_AT, FILLS)
        border(c)
        c.write_ppm(f'{out_dir}/f{f:02d}.ppm')

if __name__ == '__main__':
    import tempfile
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
    with tempfile.TemporaryDirectory() as frames_dir:
        render(frames_dir)
        encode(frames_dir, LOOP_FRAMES, 3, f'{out}/88x31')
