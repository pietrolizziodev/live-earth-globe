# assets/earth-night.jpg is NASA's Black Marble (2016) with the land darkened and the city lights turned up:
# on a globe the original bluish land hides them. Usage: python3 scripts/night-texture.py black-marble.jpg assets/earth-night.jpg
import sys
import numpy as np
from PIL import Image, ImageFilter

a = np.asarray(Image.open(sys.argv[1]).convert('RGB').resize((4096, 2048))).astype(np.float32)
r, g, b = a[..., 0], a[..., 1], a[..., 2]
warm = np.clip(r - 0.42 * b - 5, 0, None)  # city lights are the only warm colour of the picture
glow = np.asarray(Image.fromarray(np.clip(warm * 2, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(4))).astype(np.float32)
light = np.clip(warm * 4.2 + glow * 1.3, 0, 255)
grey = (r + g + b) / 3
land = np.stack([grey * 0.20 + r * 0.08, grey * 0.42 + g * 0.18, grey * 0.78 + b * 0.24], -1)
out = land + light[..., None] * np.array([1.0, 0.80, 0.50])
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(sys.argv[2], quality=86, optimize=True, progressive=True)
