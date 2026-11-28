#!/usr/bin/env python3
"""Builds the label faces from Source Sans 3 (Adobe, SIL Open Font License 1.1).

The variable fonts come from the google/fonts repository, ofl/sourcesans3: SourceSans3[wght].ttf
and SourceSans3-Italic[wght].ttf. Each face is cut to one weight, trimmed to Latin, Greek and
Cyrillic with kerning as its only layout feature, and renamed Kiln Sans: a trimmed copy is a
Modified Version, which the license's Reserved Font Name ("Source") may not name.

    python3 -m venv venv && venv/bin/pip install fonttools
    venv/bin/python build.py <directory holding the two variable fonts>
"""
import subprocess
import sys
from pathlib import Path

from fontTools.ttLib import TTFont

FAMILY = 'Kiln Sans'
FACES = [
    ('Regular', 'SourceSans3[wght].ttf', 400),
    ('Medium', 'SourceSans3[wght].ttf', 500),
    ('SemiBold', 'SourceSans3[wght].ttf', 600),
    ('Italic', 'SourceSans3-Italic[wght].ttf', 400),
]
UNICODES = ','.join([
    'U+0020-007E', 'U+00A0-00FF', 'U+0100-017F', 'U+0218-021B',
    'U+0370-0377', 'U+037A-037F', 'U+0384-038A', 'U+038C', 'U+038E-03A1', 'U+03A3-03FF',
    'U+0400-045F', 'U+0490-0491',
    'U+2010-2027', 'U+2030-203A', 'U+2044',
])
EXTENSION_LOOKUP = 9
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
    for lookup in font['GPOS'].table.LookupList.Lookup:
        if lookup.LookupType == EXTENSION_LOOKUP:
            tables = [sub.ExtSubTable for sub in lookup.SubTable]
            lookup.LookupType = tables[0].LookupType
            lookup.SubTable = tables
            lookup.SubTableCount = len(tables)


def rename(font, style):
    names = font['name']
    names.removeNames(nameID=VARIATIONS_PREFIX)
    for record in list(names.names):
        if record.nameID in FAMILY_NAMES:
            record.string = FAMILY
        elif record.nameID in STYLE_NAMES:
            record.string = style
        elif record.nameID == FULL_NAME:
            record.string = f'{FAMILY} {style}'
        elif record.nameID == POSTSCRIPT_NAME:
            record.string = f'{FAMILY.replace(" ", "")}-{style}'
        elif record.nameID == UNIQUE_ID:
            record.string = f'{FAMILY.replace(" ", "")}-{style}'


def main():
    source = Path(sys.argv[1])
    here = Path(__file__).parent
    for style, variable, weight in FACES:
        instance = here / f'instance-{style}.ttf'
        out = here / f'KilnSans-{style}.ttf'
        run('fontTools.varLib.instancer', str(source / variable), f'wght={weight}', '-q', '-o', str(instance))
        run('fontTools.subset', str(instance), f'--unicodes={UNICODES}', '--layout-features=kern',
            '--no-hinting', '--desubroutinize', '--notdef-outline', "--name-IDs=*", f'--output-file={out}')
        instance.unlink()
        font = TTFont(out)
        unwrap_extensions(font)
        rename(font, style)
        font.save(out)
        print(out.name)


if __name__ == '__main__':
    main()
