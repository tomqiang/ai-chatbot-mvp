"""夜里的日本小街招牌用的字体（都是 SIL OFL 许可），只留街上用得到的字。

改了招牌上的字就重新跑一次。在仓库外面准备字体：
  npm i @fontsource/{dela-gothic-one,yuji-boku,yusei-magic,zen-maru-gothic,shippori-mincho-b1,dotgothic16}
  pip install fonttools brotli
  python3 scripts/night-street-font.py <那个 node_modules/@fontsource>
"""
import io
import re
import sys
from pathlib import Path

from fontTools.merge import Merger
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont

FONTS = {
    'fat': ('dela-gothic-one', '400'),
    'brush': ('yuji-boku', '400'),
    'hand': ('yusei-magic', '400'),
    'round': ('zen-maru-gothic', '700'),
    'serif': ('shippori-mincho-b1', '800'),
    'dot': ('dotgothic16', '400'),
}
root = Path(__file__).resolve().parent.parent
source = Path(sys.argv[1])
code = re.sub(r'//.*', '', (root / 'features/night-street/lib/street.ts').read_text('utf8'))
text = ''.join(re.findall(r"'([^'\n]*)'", code))
japanese = sorted({c for c in text if 0x3000 <= ord(c) <= 0xFFFF})
chars = japanese + list('0123456789')
out = root / 'public/fonts/night-street'
out.mkdir(parents=True, exist_ok=True)
(out / 'chars.txt').write_text(''.join(japanese) + '\n', 'utf8')


def covers(rule):
    for part in rule.split(','):
        a, _, b = part.strip()[2:].partition('-')
        yield int(a, 16), int(b or a, 16)


licenses = []
for name, (package, weight) in FONTS.items():
    css = (source / package / f'{weight}.css').read_text('utf8')
    faces = re.findall(r'src: url\(\./(files/[^)]+\.woff2)\).*?unicode-range: ([^;]+);', css, re.S)
    left = {ord(c) for c in chars}
    pieces = []
    for file, rule in faces:
        ranges = list(covers(rule))
        want = {c for c in left if any(a <= c <= b for a, b in ranges)}
        if not want:
            continue
        font = TTFont(source / package / file)
        want &= set(font.getBestCmap())
        if not want:
            continue
        left -= want
        options = Options()
        options.layout_features = []
        options.hinting = False
        options.notdef_outline = True
        sub = Subsetter(options)
        sub.populate(unicodes=want)
        sub.subset(font)
        for tag in ('GSUB', 'GPOS', 'GDEF', 'vhea', 'vmtx', 'VORG', 'BASE', 'STAT', 'DSIG', 'gasp', 'meta'):
            if tag in font:
                del font[tag]
        font.flavor = None
        piece = io.BytesIO()
        font.save(piece)
        piece.seek(0)
        pieces.append(piece)
    merged = Merger().merge(pieces) if len(pieces) > 1 else TTFont(pieces[0])
    merged.flavor = 'woff2'
    merged.save(out / f'{name}.woff2')
    licenses.append(f'{name}.woff2: {package}\n' + (source / package / 'LICENSE').read_text('utf8').strip())
    print(name, len(chars), 'chars, missing', ''.join(map(chr, sorted(left))) or 'none', (out / f'{name}.woff2').stat().st_size // 1024, 'KB')

(out / 'LICENSE.txt').write_text('\n\n====================\n\n'.join(licenses) + '\n', 'utf8')
