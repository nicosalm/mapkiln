# The mascot, read from ember-frames.ts so the art stays the sprite pixel for pixel.
import re
import os
SRC = os.path.join(os.path.dirname(__file__), '../../../apps/web/src/lib/components/brand/ember-frames.ts')

def frames():
    text = open(SRC).read()
    sway_block = text[text.index('sway: ['):text.index('blink: [')]
    blink_block = text[text.index('blink: ['):text.index('};')]
    rows = lambda block: re.findall(r"'([.A-Za-z]+)'", block)
    sway_rows = rows(sway_block)
    height = len(rows(blink_block))
    sway = [sway_rows[i:i + height] for i in range(0, len(sway_rows), height)]
    return sway, rows(blink_block)

FILLS = {
    'O': (138, 42, 17),
    'R': (231, 86, 35),
    'r': (245, 134, 50),
    'A': (255, 201, 94),
    'W': (255, 241, 200),
    'K': (27, 37, 56),
    'H': (255, 255, 255),
}
