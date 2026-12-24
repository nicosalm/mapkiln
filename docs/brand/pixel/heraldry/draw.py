"""Redraws the flags' symbols on a pixel grid and writes them where the app reads them.

    python3 draw.py <folder of drawings>

The folder holds a PNG of each symbol in `sources.json`, named by its id (`lion.png`), 500 pixels
wide on a clear ground. `sources.json` says where each drawing comes from, who drew it and its
license: only public domain and CC0 drawings are taken. The crown is ours (`crown.svg`).

Each symbol is drawn twice: large, to stand alone, and small, to stand among others. A pixel is
clear, body or line. A new symbol is one entry in `sources.json`, its drawing in the folder, and
its name in `packages/packs/src/content/flags.ts`. Needs ImageMagick.
"""
import base64
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[3] / 'packages/packs/src/content/flag-symbol-pixels.ts'
LICENSES = {'Public domain', 'CC0', 'own work'}

# The most a symbol may measure in each size, in pixels of the flag.
SIZES = {'large': (52, 48), 'small': (27, 25)}
# How much of a pixel, of 255, is covered before it is part of the symbol.
COVERED = 112
# How much of a pixel, of 255, is dark before it is a line; more is asked of a drawing that is
# mostly dark, and of a small one, which has room for few lines.
DARK = {'light drawing': 105, 'dark drawing': 200, 'small': 150}
MOSTLY_DARK = 0.5
# A drawing this dark is an outline: what it encloses is its body.
OUTLINE = 0.9
# A line of one lone pixel is dropped below this share of the way down; above it, it is an eye.
HEAD = 0.3
CLEAR, BODY, LINE = 0, 1, 2
SIDES = ((1, 0), (-1, 0), (0, 1), (0, -1))
AROUND = [(i, j) for i in (-1, 0, 1) for j in (-1, 0, 1) if i or j]


def magick(drawing, *args):
    done = subprocess.run(
        ['magick', str(drawing), *args], capture_output=True, timeout=30, check=True
    )
    return done.stdout


def outside(body, w, h):
    """The clear pixels that can be reached from the edge without crossing the body."""
    edge = [(x, y) for y in range(h) for x in range(w) if x in (0, w - 1) or y in (0, h - 1)]
    todo = [(x, y) for x, y in edge if not body[y][x]]
    seen = set(todo)
    while todo:
        x, y = todo.pop()
        for i, j in SIDES:
            at = (x + i, y + j)
            if 0 <= at[0] < w and 0 <= at[1] < h and at not in seen and not body[at[1]][at[0]]:
                seen.add(at)
                todo.append(at)
    return seen


def redraw(drawing, size):
    """A drawing as rows of clear, body and line."""
    fit = '{}x{}'.format(*SIZES[size])
    asked = magick(drawing, '-trim', '+repage', '-resize', fit, '-format', '%w %h', 'info:')
    w, h = map(int, asked.split())
    to_grid = ['-filter', 'Box', '-resize', f'{w}x{h}!', '-depth', '8', 'gray:-']
    cover = magick(
        drawing, '-alpha', 'extract', '-write', 'mpr:a', '+delete', 'mpr:a', '-trim', '+repage', *to_grid
    )[: w * h]
    ink = magick(
        drawing, '-trim', '+repage',
        '(', '+clone', '-alpha', 'extract', ')',
        '(', '-clone', '0', '-alpha', 'off', '-colorspace', 'Gray', '-threshold', '38%', '-negate', ')',
        '-delete', '0', '-compose', 'Multiply', '-composite', *to_grid,
    )[: w * h]
    dark = sum(ink) / max(1, sum(cover))
    body = [[cover[y * w + x] > COVERED for x in range(w)] for y in range(h)]
    lines = None
    if round(dark, 4) > OUTLINE:
        lines = body
        beyond = outside(body, w, h)
        body = [[(x, y) not in beyond for x in range(w)] for y in range(h)]
    least = DARK['small'] if size == 'small' else DARK['dark drawing' if dark >= MOSTLY_DARK else 'light drawing']

    def on_edge(x, y):
        return any(
            not (0 <= x + i < w and 0 <= y + j < h) or not body[y + j][x + i] for i, j in SIDES
        )

    def pixel(x, y):
        if not body[y][x]:
            return CLEAR
        inked = lines[y][x] if lines else ink[y * w + x] > least
        return LINE if inked and not on_edge(x, y) else BODY

    rows = [[pixel(x, y) for x in range(w)] for y in range(h)]

    def lone(x, y):
        return not any(
            0 <= x + i < w and 0 <= y + j < h and rows[y + j][x + i] == LINE for i, j in AROUND
        )

    return [
        [
            BODY if p == LINE and lone(x, y) and (size == 'small' or y > h * HEAD) else p
            for x, p in enumerate(row)
        ]
        for y, row in enumerate(rows)
    ]


def packed(rows):
    """Two bits to a pixel, four pixels to a byte from its low end."""
    pixels = [p for row in rows for p in row]
    out = bytearray((len(pixels) + 3) // 4)
    for i, p in enumerate(pixels):
        out[i >> 2] |= p << ((i & 3) * 2)
    text = base64.b64encode(bytes(out)).decode()
    return f'[\n\t\t\t{len(rows[0])},\n\t\t\t{len(rows)},\n\t\t\t\'{text}\',\n\t\t]'


def main(folder):
    sources = json.loads((HERE / 'sources.json').read_text())
    barred = [id for id, source in sources.items() if source['license'] not in LICENSES]
    absent = [id for id in sources if not (folder / f'{id}.png').is_file()]
    if barred or absent:
        sys.exit(f'Not free to use: {barred}. No drawing in {folder}: {absent}.')
    jobs = [(id, size) for id in sources for size in SIZES]
    with ThreadPoolExecutor() as pool:
        drawn = dict(zip(jobs, pool.map(lambda job: redraw(folder / f'{job[0]}.png', job[1]), jobs)))
    # The part above the table, which types it, is kept as it is.
    head = OUT.read_text().split('> = {\n')[0] + '> = {\n'
    key = lambda id: id if id.isidentifier() else f"'{id}'"
    table = ''.join(
        f'\t{key(id)}: {{\n' + ''.join(f'\t\t{size}: {packed(drawn[id, size])},\n' for size in SIZES) + '\t},\n'
        for id in sources
    )
    OUT.write_text(head + table + '};\n')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(Path(sys.argv[1]))
