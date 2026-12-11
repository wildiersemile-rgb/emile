"""Draws the app icon: a hard court from above with a ball. Needs: pip install pillow"""
import pathlib

from PIL import Image, ImageDraw

OUT = pathlib.Path(__file__).resolve().parent.parent / "app" / "icons"
S = 1024
img = Image.new("RGB", (S, S), "#1d57c4")
d = ImageDraw.Draw(img)
W = 34
for a, b in [((250, 0), (250, S)), ((774, 0), (774, S)), ((250, 560), (774, 560)), ((512, 560), (512, S))]:
    d.line([a, b], fill="white", width=W)
d.ellipse((430, 210, 630, 410), fill="white")
for size in (180, 192, 512):
    img.resize((size, size), Image.LANCZOS).save(OUT / f"icon-{size}.png", optimize=True)
