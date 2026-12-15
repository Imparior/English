#!/usr/bin/env python3
"""Shrink design/mockup/shots/**/*.png to 256-colour PNGs (about 5x smaller, no visible banding on these screens).
Usage: python3 design/mockup/tools/compress.py   (run after tools/shots.cjs)"""
import glob, os
from PIL import Image
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'shots')
before = after = 0
for f in glob.glob(os.path.join(root, '**', '*.png'), recursive=True):
    before += os.path.getsize(f)
    im = Image.open(f)
    if im.mode == 'P':
        after += os.path.getsize(f); continue
    im.convert('RGB').quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG).save(f, optimize=True)
    after += os.path.getsize(f)
print(f'{before/1e6:.1f} MB -> {after/1e6:.1f} MB')
