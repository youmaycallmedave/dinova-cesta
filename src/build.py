"""Vloží obrázky z img/ přímo do stránky: src/index.html -> index.html. Spuštění: python3 src/build.py"""
import base64, json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
src = (root / 'src/index.html').read_text(encoding='utf-8')
data = {p.stem: 'data:image/webp;base64,' + base64.b64encode(p.read_bytes()).decode() for p in sorted((root / 'img').glob('*.webp'))}
assert src.count('/*IMGS*/{}') == 1
(root / 'index.html').write_text(src.replace('/*IMGS*/{}', json.dumps(data)), encoding='utf-8')
print(len(data), 'images,', (root / 'index.html').stat().st_size // 1024, 'KB')
