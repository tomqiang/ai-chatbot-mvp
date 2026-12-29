"""Export the five website line icons to the iPhone asset catalog."""
from pathlib import Path
import re

root = Path(__file__).resolve().parents[1]
source = (root / 'shared/ui/AppGlyph.tsx').read_text()
for sport in ['workout', 'climb', 'golf', 'swing', 'ski']:
    body = source.split('  ' + sport + ': (')[1].split('</>')[0].split('<>')[1]
    body = re.sub(r'stroke(Opacity|Dasharray)', lambda m: 'stroke-' + m[1].lower(), body)
    svg = '<svg xmlns="http://www.w3.org/2000/svg" width="29" height="29" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'
    target = root / 'apple/Phone/Assets.xcassets' / ('web-' + sport + '.imageset')
    target.mkdir(exist_ok=True)
    (target / 'icon.svg').write_text(svg + body.rstrip().replace('currentColor', '#fff') + '\n</svg>\n')
    (target / 'Contents.json').write_text('''{
  "images": [{ "idiom": "universal", "filename": "icon.svg" }],
  "info": { "author": "xcode", "version": 1 },
  "properties": { "preserves-vector-representation": true }
}
''')
