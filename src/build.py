"""Sestaví stránky: src/*.html -> index.html, dino/index.html, pejsek/index.html, hafici/index.html.
Do každé vloží společný styl, engine a jen ty obrázky z img/, které používá. Spuštění: python3 src/build.py"""
import base64, json, pathlib, re
root = pathlib.Path(__file__).resolve().parent.parent
MIME = {'.webp': 'image/webp', '.svg': 'image/svg+xml'}
for name, out in (('index', 'index.html'), ('dino', 'dino/index.html'), ('pejsek', 'pejsek/index.html'), ('hafici', 'hafici/index.html')):
    s = (root / f'src/{name}.html').read_text(encoding='utf-8')
    for f in ('common.css', 'engine.js'):
        s = s.replace(f'/*@{f}*/', (root / 'src' / f).read_text(encoding='utf-8'))
    data = {p.stem: f'data:{MIME[p.suffix]};base64,' + base64.b64encode(p.read_bytes()).decode()
            for p in sorted((root / 'img').iterdir()) if p.suffix in MIME and re.search(rf"""['"]{re.escape(p.stem)}['"]""", s)}
    assert s.count('/*IMGS*/{}') == 1, name
    (root / out).parent.mkdir(exist_ok=True)
    (root / out).write_text(s.replace('/*IMGS*/{}', json.dumps(data)), encoding='utf-8')
    print(out, len(data), 'images,', (root / out).stat().st_size // 1024, 'KB')
