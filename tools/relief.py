"""Bake NASA's Moon height map into east/north slopes: python3 -I tools/relief.py heights.jpg out.jpg"""
import sys
import numpy as np
from PIL import Image

im = Image.open(sys.argv[1]).convert('L')
w, h = im.size
pad = 16  # wrap the edges so there is no seam at the far side
wide = Image.new('L', (w + 2 * pad, h))
wide.paste(im.crop((w - pad, 0, w, h)), (0, 0)); wide.paste(im, (pad, 0)); wide.paste(im.crop((0, 0, pad, h)), (w + pad, 0))
z = np.asarray(wide, np.float32)
for ax in (0, 1):  # binomial blur hides the 8-bit steps
    for _ in range(3):
        z = (np.roll(z, 1, ax) + 2 * z + np.roll(z, -1, ax)) / 4
z *= 257 * 0.5 / 1000  # km
px = 2 * np.pi * 1737.4 / w
lat = (0.5 - (np.arange(h) + 0.5) / h) * np.pi
east = (np.roll(z, -1, 1) - np.roll(z, 1, 1)) / (2 * px * np.maximum(np.cos(lat), 0.15)[:, None])
north = (np.roll(z, 1, 0) - np.roll(z, -1, 0)) / (2 * px)
north[[0, -1]] = 0
enc = lambda s: np.clip(128 + s[:, pad:-pad] * 127 / 0.5, 0, 255).astype(np.uint8)  # +-0.5 slope
Image.fromarray(np.dstack([enc(east), enc(north), np.full((h, w), 128, np.uint8)])).resize((3072, 1536), Image.LANCZOS).save(sys.argv[2], quality=78, subsampling=0)
