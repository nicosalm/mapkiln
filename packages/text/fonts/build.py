#!/usr/bin/env python3
"""Builds the label faces from fonts under the SIL Open Font License 1.1.

The fonts come from the google/fonts repository's `ofl` directory: sourcesans3 (Adobe's
Source Sans 3), sourceserif4 (Adobe's Source Serif 4), neucha (Jovanny Lemonad's Neucha) and
jost (Owen Earl's Jost).
Each face is cut to one weight, trimmed to Latin, Greek and Cyrillic with kerning as its only
layout feature, given what it lacks of those from Source Sans 3 at its weight, and renamed:
a trimmed copy is a Modified Version, which a license's Reserved Font Name may not name.

    Kiln Sans   Source Sans 3: regular, medium, semibold, italic
    Kiln Serif  Source Serif 4 at its default optical size: regular, medium, semibold, italic
    Kiln Hand   Neucha, which has one style: every role a name is set in takes it
    Kiln Geometric  Jost: regular, medium, semibold, italic

    python3 -m venv venv && venv/bin/pip install fonttools
    venv/bin/python build.py <the ofl directory> [family ...]
"""
import subprocess
import sys
import tempfile
from pathlib import Path

from fontTools.merge import Merger
from fontTools.ttLib import TTFont
from fontTools.ttLib.scaleUpem import scale_upem

SANS = ('sourcesans3', 'SourceSans3[wght].ttf', 'SourceSans3-Italic[wght].ttf')
SERIF = ('sourceserif4', 'SourceSerif4[opsz,wght].ttf', 'SourceSerif4-Italic[opsz,wght].ttf')
GEOMETRIC = ('jost', 'Jost[wght].ttf', 'Jost-Italic[wght].ttf')
# Source Serif 4's own default: the optical size its text is drawn for.
SERIF_OPTICAL_SIZE = 20
FAMILIES = {
    'Kiln Sans': [
        ('Regular', SANS, False, 'wght=400'),
        ('Medium', SANS, False, 'wght=500'),
        ('SemiBold', SANS, False, 'wght=600'),
        ('Italic', SANS, True, 'wght=400'),
    ],
    'Kiln Serif': [
        ('Regular', SERIF, False, f'wght=400 opsz={SERIF_OPTICAL_SIZE}'),
        ('Medium', SERIF, False, f'wght=500 opsz={SERIF_OPTICAL_SIZE}'),
        ('SemiBold', SERIF, False, f'wght=600 opsz={SERIF_OPTICAL_SIZE}'),
        ('Italic', SERIF, True, f'wght=400 opsz={SERIF_OPTICAL_SIZE}'),
    ],
    'Kiln Hand': [
        ('Regular', ('neucha', 'Neucha.ttf', 'Neucha.ttf'), False, None),
    ],
    'Kiln Geometric': [
        ('Regular', GEOMETRIC, False, 'wght=400'),
        ('Medium', GEOMETRIC, False, 'wght=500'),
        ('SemiBold', GEOMETRIC, False, 'wght=600'),
        ('Italic', GEOMETRIC, True, 'wght=400'),
    ],
}
UNICODES = ','.join([
    'U+0020-007E', 'U+00A0-00FF', 'U+0100-017F', 'U+0218-021B',
    'U+0370-0377', 'U+037A-037F', 'U+0384-038A', 'U+038C', 'U+038E-03A1', 'U+03A3-03FF',
    'U+0400-045F', 'U+0490-0491',
    'U+2010-2027', 'U+2030-203A', 'U+2044',
])
EXTENSION_LOOKUP = 9
COPYRIGHT = 0
FAMILY_NAMES = (1, 16)
STYLE_NAMES = (2, 17)
FULL_NAME = 4
POSTSCRIPT_NAME = 6
UNIQUE_ID = 3
VARIATIONS_PREFIX = 25


def run(*args):
    subprocess.run([sys.executable, '-m', *args], check=True)


def unwrap_extensions(font):
    """Kerning held in extension lookups is passed over by opentype.js: hold it plainly."""
    if 'GPOS' not in font:
        return
    for lookup in font['GPOS'].table.LookupList.Lookup:
        if lookup.LookupType == EXTENSION_LOOKUP:
            tables = [sub.ExtSubTable for sub in lookup.SubTable]
            lookup.LookupType = tables[0].LookupType
            lookup.SubTable = tables
            lookup.SubTableCount = len(tables)


def rename(font, family, style):
    names = font['name']
    names.removeNames(nameID=VARIATIONS_PREFIX)
    for record in list(names.names):
        if record.nameID in FAMILY_NAMES:
            record.string = family
        elif record.nameID in STYLE_NAMES:
            record.string = style
        elif record.nameID == FULL_NAME:
            record.string = f'{family} {style}'
        elif record.nameID in (POSTSCRIPT_NAME, UNIQUE_ID):
            record.string = f'{family.replace(" ", "")}-{style}'


def cut(source, location, unicodes, out):
    """A face at one weight, trimmed to some characters with kerning alone."""
    instance = out.with_suffix('.instance.ttf')
    if location:
        run('fontTools.varLib.instancer', str(source), *location.split(), '-q', '-o', str(instance))
    else:
        instance.write_bytes(source.read_bytes())
    run('fontTools.subset', str(instance), f'--unicodes={unicodes}', '--layout-features=kern',
        '--no-hinting', '--desubroutinize', '--notdef-outline', '--name-IDs=*', f'--output-file={out}')
    instance.unlink()


def build(ofl, family, style, files, italic, location, here, scratch):
    folder, upright, slanted = files
    base = scratch / f'{family}-{style}.ttf'
    cut(ofl / folder / (slanted if italic else upright), location, UNICODES, base)
    face = TTFont(base)
    lacks = sorted(set(TTFont(scratch / 'sans-cover.ttf').getBestCmap()) - set(face.getBestCmap()))
    if lacks:
        # What the face lacks, from Source Sans 3 at its weight and slant, in its units to the em.
        weight = (location or 'wght=400').split()[0]
        fallback = scratch / f'{family}-{style}-fallback.ttf'
        sans = ofl / SANS[0] / (SANS[2] if italic else SANS[1])
        cut(sans, weight, ','.join(f'U+{code:04X}' for code in lacks), fallback)
        filler = TTFont(fallback)
        scale_upem(filler, face['head'].unitsPerEm)
        filler.save(fallback)
        face.save(base)
        own = face['GPOS']
        borrowed = filler['name'].getDebugName(COPYRIGHT)
        face = Merger().merge([str(base), str(fallback)])
        # The face's own kerning alone: a merged pair of kerning features is read as the borrowed
        # one, and the borrowed characters need none.
        face['GPOS'] = own
        # What is borrowed keeps its own copyright notice, as the license asks.
        for record in face['name'].names:
            if record.nameID == COPYRIGHT and borrowed and borrowed not in record.toUnicode():
                record.string = f'{record.toUnicode()} {borrowed}'
    unwrap_extensions(face)
    rename(face, family, style)
    out = here / f'{family.replace(" ", "")}-{style}.ttf'
    face.save(out)
    return out.name


def main():
    ofl = Path(sys.argv[1])
    wanted = sys.argv[2:] or list(FAMILIES)
    here = Path(__file__).parent
    with tempfile.TemporaryDirectory() as directory:
        scratch = Path(directory)
        # Every character the faces are cut to that Source Sans 3 has: what each face is given.
        cut(ofl / SANS[0] / SANS[1], 'wght=400', UNICODES, scratch / 'sans-cover.ttf')
        for family in wanted:
            for style, files, italic, location in FAMILIES[family]:
                print(build(ofl, family, style, files, italic, location, here, scratch))


if __name__ == '__main__':
    main()
