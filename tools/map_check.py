"""Use two synthetic frames to check the map aperture in the real WebGL composition."""
import base64
import importlib.util
import io
import json
from pathlib import Path
import subprocess

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

TOOLS = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('nsk_render', TOOLS / 'render.py')
R = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)


def frame(page, scene, value):
    # Simulate a uniform frame drawn below the whole cluster. The delta
    # between black and white locates every exposed pixel, including text.
    page.evaluate("""v => {
      const c = document.createElement('canvas'); c.width = c.height = 2;
      const g = c.getContext('2d');
      g.fillStyle = v ? 'white' : 'black'; g.fillRect(0,0,2,2);
      return texImg('back', c.toDataURL());
    }""", value)
    url = page.evaluate('s => renderScene(s)', scene)
    image = Image.open(io.BytesIO(base64.b64decode(url.split(',')[1]))).convert('RGB')
    return R.draw_texts(np.array(image), scene['texts'])


def main():
    data = json.loads(subprocess.check_output(['node', str(TOOLS / 'make_preview.js'), '--map-test']))
    x, y, w, h = data['rect']
    window = np.zeros((720, 1920), dtype=bool)
    window[y:y+h, x:x+w] = True
    # The bottom strip is intentionally transparent in both renders.
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=R.CHROME, args=[
            '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        page = browser.new_page(viewport={'width': 1920, 'height': 720})
        page.set_content(R.HTML)
        page.evaluate('init()')
        for key, file in [('atlas', 'atlas_r8.npy'), ('grain', 'grain_r8.npy')]:
            pixels = np.load(TOOLS / 'generated' / file)
            side = 1024 if key == 'atlas' else 256
            page.evaluate('a => tex8(a[0],a[1],a[2],a[2])',
                          [key, base64.b64encode(pixels.tobytes()).decode(), side])
        for pair in data['scenes']:
            def delta(scene):
                return frame(page, scene, 1).astype(int) - frame(page, scene, 0)
            before, after = delta(pair['closed']), delta(pair['open'])
            if np.any(before[window]) or np.any(after[window] != 255) or np.any(after[~window] != before[~window]):
                raise AssertionError('incorrect map aperture in ' + pair['open']['name'])
        browser.close()
    print('HORIZON: %d pixel aperture, %d scenes' % (w*h, len(data['scenes'])))


if __name__ == '__main__':
    main()
