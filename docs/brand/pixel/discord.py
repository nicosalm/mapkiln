# The Discord server icon: the mascot on a firelit night, embers rising, on a 32 by 32 grid
# drawn 16 times larger. Discord shows it in a circle: everything that matters keeps inside one.
import math, os, sys
from pix import Canvas, ramp_pick, hash01, draw_sprite, ember_colour, encode, LOOP_FRAMES, BLINK_FRAME
from sprite import frames, FILLS

GRID = 32
SCALE = 16
SPRITE_AT = (8, 5)
NIGHT = (1, 12, 25)
# The halo in clean bands, farthest first, each from where the glow reaches its threshold.
HALO = [(0.14, (12, 17, 40)), (0.30, (36, 20, 47)), (0.45, (76, 25, 43)), (0.60, (124, 35, 30))]
FLOOR = [(58, 26, 40), (91, 51, 41), (169, 70, 38), (231, 86, 35)]
FLOOR_Y = 26
GLOW_AT = (15.5, 19.0)
GLOW_RADIUS = 19.0
EMBERS = 12
EMBER_LIFE = LOOP_FRAMES // 2

def glow(x, y, frame):
    d = math.hypot(x + 0.5 - GLOW_AT[0], (y + 0.5 - GLOW_AT[1]) * 1.1)
    flicker = 1 + 0.05 * math.sin(frame * math.pi / 2)
    ragged = (hash01(x, y, frame // 2) - 0.5) * 0.08
    return max(0.0, 1 - d / GLOW_RADIUS) ** 1.25 * 1.1 * flicker + ragged

def halo(t):
    colour = NIGHT
    for threshold, band in HALO:
        if t >= threshold:
            colour = band
    return colour

def embers(frame):
    out = []
    for k in range(EMBERS):
        phase = int(hash01(k, 1) * LOOP_FRAMES)
        age = ((frame + phase) % EMBER_LIFE) / EMBER_LIFE
        x0 = 11 + int(hash01(k, 2) * 10)
        y0 = 14 - int(hash01(k, 3) * 4)
        rise = age * (y0 + 1)
        sway = math.sin(age * math.tau + hash01(k, 4) * math.tau)
        out.append((x0 + round(sway), y0 - round(rise), ember_colour(age)))
    return out

def render(out_dir):
    sway, blink = frames()
    os.makedirs(out_dir, exist_ok=True)
    for f in range(LOOP_FRAMES):
        c = Canvas(GRID, GRID, NIGHT)
        for y in range(GRID):
            for x in range(GRID):
                c.set(x, y, halo(glow(x, y, f)))
        for x in range(7, GRID - 7):
            near = 1 - abs(x + 0.5 - GLOW_AT[0]) / 9
            c.set(x, FLOOR_Y, ramp_pick(FLOOR, near, x, FLOOR_Y))
        for x, y, colour in embers(f):
            c.set(x, y, colour)
        rows = blink if f == BLINK_FRAME else sway[f % len(sway)]
        draw_sprite(c, rows, *SPRITE_AT, FILLS)
        c.write_ppm(f'{out_dir}/f{f:02d}.ppm')

if __name__ == '__main__':
    import tempfile
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
    with tempfile.TemporaryDirectory() as frames_dir:
        render(frames_dir)
        encode(frames_dir, LOOP_FRAMES, 3, f'{out}/discord-icon', SCALE)
