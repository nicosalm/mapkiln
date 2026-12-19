# The 88 by 31 badge: the mascot by its fire beside "mapkiln", the kiln as its last letter, on a
# night the fire lights. Drawn at its own size, a pixel each, so its dithering is its texture.
import math, os, sys
from pix import Canvas, ramp_pick, hash01, draw_sprite, ember_colour, encode, LOOP_FRAMES, BLINK_FRAME
from sprite import frames, FILLS

W, H = 88, 31
SPRITE_AT = (11, 4)
NIGHT = [(1, 12, 25), (8, 18, 38), (30, 20, 46), (70, 24, 42), (118, 34, 28), (166, 50, 22), (214, 78, 28)]
FLOOR = [(14, 31, 44), (45, 39, 43), (91, 51, 41), (169, 70, 38), (231, 86, 35), (245, 134, 50)]
BEVEL_LIT = [(64, 84, 102), (104, 70, 66), (190, 84, 44), (245, 134, 50)]
BEVEL_SHADE = [(14, 24, 36), (58, 30, 32), (138, 42, 17), (200, 70, 26)]
FLOOR_Y = 25
FIRE_AT = (18.5, 19.5)
KILN_AT = (72.5, 18.0)
PAPER = (254, 250, 240)
LIT = [(254, 250, 240), (255, 236, 196), (255, 214, 140)]
SHADOW = (0, 5, 12)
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

def nearest(ramp, t):
    return ramp[max(0, min(len(ramp) - 1, int(t * (len(ramp) - 1) + 0.5)))]

STARS = [(44, 4), (58, 2), (66, 6), (80, 3), (85, 9), (36, 6), (52, 7), (76, 7)]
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

def render(out_dir):
    sway, blink = frames()
    ink, kiln_flame = letters()
    ink_set = set(ink)
    flame_top = min(y for _, y, _ in kiln_flame)
    os.makedirs(out_dir, exist_ok=True)
    for f in range(LOOP_FRAMES):
        c = Canvas(W, H, NIGHT[0])
        for y in range(H):
            for x in range(W):
                c.set(x, y, ramp_pick(NIGHT, glow(x, y, f), x, y))
        for x in range(2, W - 2):
            c.set(x, FLOOR_Y, ramp_pick(FLOOR, glow(x, FLOOR_Y, f) * 1.25, x, FLOOR_Y))
        for x, y, colour in embers(f):
            if 1 <= x < W - 1 and 1 <= y < H - 1 and (x, y) not in ink_set:
                c.set(x, y, colour)
        for x, y in ink:
            if (x + 1, y + 1) not in ink_set:
                c.set(x + 1, y + 1, SHADOW)
        for k, (x, y) in enumerate(STARS):
            c.set(x, y, STAR[int(hash01(k, f // 2) * len(STAR))])
        for x, y in ink:
            c.set(x, y, nearest(LIT, (y - 15) / 6))
        # The kiln's flame flickers: its tip leans one way and the other.
        for x, y, colour in kiln_flame:
            c.set(x, y, colour)
        lean = (0, -1, 0, 1)[(f // 2) % 4]
        tip = [(x, y) for x, y, _ in kiln_flame if y == flame_top]
        for x, y in tip:
            c.set(x, y, ramp_pick(NIGHT, glow(x, y, f), x, y))
            c.set(x + lean, y, FILLS['R'])
        rows = blink if f == BLINK_FRAME else sway[f % len(sway)]
        draw_sprite(c, rows, *SPRITE_AT, FILLS)
        for x in range(W):
            for y in (0, H - 1):
                t = glow(x, y, f) * 1.6
                c.set(x, y, nearest(BEVEL_LIT if y == 0 else BEVEL_SHADE, t))
        for y in range(1, H - 1):
            for x in (0, W - 1):
                t = glow(x, y, f) * 1.6
                c.set(x, y, nearest(BEVEL_LIT if x == 0 else BEVEL_SHADE, t))
        c.write_ppm(f'{out_dir}/f{f:02d}.ppm')

if __name__ == '__main__':
    import tempfile
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
    with tempfile.TemporaryDirectory() as frames_dir:
        render(frames_dir)
        encode(frames_dir, LOOP_FRAMES, 3, f'{out}/88x31')
