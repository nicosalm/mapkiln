# The Discord server icon: the mascot alone on paper, or on ink, each of its pixels drawn 20 times
# larger. Discord shows it in a circle: the whole sprite keeps inside one, its body at the middle.
import os, subprocess, sys, tempfile
from pix import Canvas, draw_sprite, FRAME_CS, LOOP_FRAMES, BLINK_FRAME
from sprite import frames, FILLS

SIZE_PX = 512
SCALE = 20
SPRITE_COLUMNS = 15
GROUNDS = {'discord-icon': (246, 240, 228), 'discord-icon-ink': (27, 37, 56)}

def render(out_dir, ground):
    sway, blink = frames()
    rows = len(blink)
    for f in range(LOOP_FRAMES):
        c = Canvas(SPRITE_COLUMNS, rows, ground)
        draw_sprite(c, blink if f == BLINK_FRAME else sway[f % len(sway)], 0, 0, FILLS)
        c.write_ppm(f'{out_dir}/f{f:02d}.ppm')
    return rows

def placed(rows, ground):
    left = (SIZE_PX - SPRITE_COLUMNS * SCALE) // 2
    top = (SIZE_PX - rows * SCALE) // 2
    return ['-filter', 'point', '-resize', f'{SCALE * 100}%', '-background', '#%02X%02X%02X' % ground,
            '-gravity', 'northwest', '-extent', f'{SIZE_PX}x{SIZE_PX}-{left}-{top}']

if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
    for name, ground in GROUNDS.items():
        with tempfile.TemporaryDirectory() as frames_dir:
            layout = placed(render(frames_dir, ground), ground)
            subprocess.run(['magick', f'{frames_dir}/f00.ppm', *layout, f'{out}/{name}.png'], check=True)
            files = [f'{frames_dir}/f{i:02d}.ppm' for i in range(LOOP_FRAMES)]
            subprocess.run(['magick', '-delay', str(FRAME_CS), '-loop', '0', *files, *layout,
                            '-dither', 'None', '-layers', 'OptimizeFrame', f'{out}/{name}.gif'], check=True)
