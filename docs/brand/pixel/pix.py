# A small RGB canvas, Bayer dithering and the frame timing shared by both pictures.
import math, subprocess

BAYER4 = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
FRAME_CS = 14            # 140 ms: the footer's sway, four frames in 560 ms
LOOP_FRAMES = 26         # 3.64 s: one blink each loop, as the footer's 3.6 s
BLINK_FRAME = 25

class Canvas:
    def __init__(self, w, h, fill):
        self.w, self.h = w, h
        self.px = [[fill] * w for _ in range(h)]
    def set(self, x, y, c):
        if 0 <= x < self.w and 0 <= y < self.h and c is not None:
            self.px[y][x] = c
    def get(self, x, y):
        return self.px[y][x]
    def write_ppm(self, path):
        with open(path, 'wb') as f:
            f.write(f'P6 {self.w} {self.h} 255\n'.encode())
            f.write(bytes(v for row in self.px for c in row for v in c))

def ramp_pick(ramp, t, x, y):
    """A colour of the ramp for t in [0, 1], dithered between neighbours by a 4x4 Bayer matrix."""
    t = max(0.0, min(1.0, t)) * (len(ramp) - 1)
    lo = int(math.floor(t))
    if lo >= len(ramp) - 1:
        return ramp[-1]
    frac = t - lo
    threshold = (BAYER4[y % 4][x % 4] + 0.5) / 16
    return ramp[lo + 1] if frac > threshold else ramp[lo]

def hash01(*ints):
    h = 2166136261
    for v in ints:
        h = ((h ^ (v & 0xffffffff)) * 16777619) & 0xffffffff
    h ^= h >> 13
    h = (h * 0x5bd1e995) & 0xffffffff
    h ^= h >> 15
    return h / 0xffffffff

def draw_sprite(canvas, rows, ox, oy, fills):
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch in fills:
                canvas.set(ox + x, oy + y, fills[ch])

# An ember cools as it rises: white-hot, amber, orange, red, then the outline's dark red.
EMBER_AGES = [(255, 241, 200), (255, 201, 94), (245, 134, 50), (231, 86, 35), (138, 42, 17)]

def ember_colour(age):
    return EMBER_AGES[min(len(EMBER_AGES) - 1, int(age * len(EMBER_AGES)))]

def encode(frames_dir, count, png_frame, out_base, scale=1):
    # OptimizeFrame, not Optimize: Optimize folds colors close to one another into one.
    resize = ['-filter', 'point', '-resize', f'{scale * 100}%'] if scale != 1 else []
    subprocess.run(['magick', f'{frames_dir}/f{png_frame:02d}.ppm', *resize, f'{out_base}.png'], check=True)
    files = [f'{frames_dir}/f{i:02d}.ppm' for i in range(count)]
    subprocess.run(['magick', '-delay', str(FRAME_CS), '-loop', '0', *files, *resize,
                    '-dither', 'None', '-layers', 'OptimizeFrame', f'{out_base}.gif'], check=True)
