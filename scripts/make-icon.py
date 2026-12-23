"""Draws Bureau's app icon: a one-eyed rubber stamp on an acid-lime tile.
Writes desktop/build/icon.ico (all Windows sizes), icon.png (1024) and the web app icons."""
from PIL import Image, ImageDraw, ImageFilter
import os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIME, BLACK, RED, PAPER, KNOB = (217, 255, 67), (10, 10, 10), (245, 71, 71), (245, 244, 239), (30, 30, 30)

def tile(size, simple=False):
    S = size * 4  # supersample
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    pad = int(S * 0.04)
    r = int(S * 0.24)
    d.rounded_rectangle([pad, pad, S - pad, S - pad], r, fill=LIME)
    # soft top-left glare on the tile for a tactile feel
    if not simple:
        g = Image.new("L", (S, S), 0)
        ImageDraw.Draw(g).ellipse([int(-S * .25), int(-S * .35), int(S * .75), int(S * .45)], fill=70)
        g = g.filter(ImageFilter.GaussianBlur(S * 0.06))
        mask = Image.new("L", (S, S), 0)
        ImageDraw.Draw(mask).rounded_rectangle([pad, pad, S - pad, S - pad], r, fill=255)
        hl = Image.new("RGBA", (S, S), (255, 255, 255, 0))
        hl.putalpha(Image.composite(g, Image.new("L", (S, S), 0), mask))
        im = Image.alpha_composite(im, hl)
        d = ImageDraw.Draw(im)
    u = S / 100
    # knob and neck
    d.ellipse([38 * u, 12 * u, 62 * u, 32 * u], fill=KNOB if not simple else BLACK)
    if not simple:
        d.ellipse([42 * u, 15 * u, 50 * u, 20 * u], fill=(90, 90, 90))
    d.rounded_rectangle([44 * u, 27 * u, 56 * u, 40 * u], int(4 * u), fill=BLACK)
    # stamp body, tilted slightly for character
    body = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    bd = ImageDraw.Draw(body)
    bd.rounded_rectangle([20 * u, 36 * u, 80 * u, 80 * u], int(15 * u), fill=BLACK)
    bd.rounded_rectangle([23 * u, 73 * u, 77 * u, 84 * u], int(5 * u), fill=RED)
    # the eye
    ex, ey, er = 57 * u, 56 * u, (13 if not simple else 14) * u
    bd.ellipse([ex - er, ey - er, ex + er, ey + er], fill=PAPER)
    pr = (6 if not simple else 7) * u
    px, py = ex + 3 * u, ey + 2 * u
    bd.ellipse([px - pr, py - pr, px + pr, py + pr], fill=BLACK)
    if not simple:
        hr = 2.2 * u
        bd.ellipse([px + 2 * u - hr, py - 3 * u - hr, px + 2 * u + hr, py - 3 * u + hr], fill=(255, 255, 255))
        bd.rounded_rectangle([25 * u, 40 * u, 31 * u, 66 * u], int(3 * u), fill=(40, 40, 40))
    body = body.rotate(-5, resample=Image.BICUBIC, center=(50 * u, 60 * u))
    im = Image.alpha_composite(im, body)
    return im.resize((size, size), Image.LANCZOS)

out = os.path.join(ROOT, "desktop", "build")
os.makedirs(out, exist_ok=True)
master = tile(1024)
master.save(os.path.join(out, "icon.png"))
sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
frames = [tile(s, simple=s <= 32) for s in sizes]
frames[-1].save(os.path.join(out, "icon.ico"), sizes=[(s, s) for s in sizes], append_images=frames[:-1])
pub = os.path.join(ROOT, "web", "public")
tile(192).save(os.path.join(pub, "icon-192.png"))
tile(512).save(os.path.join(pub, "icon-512.png"))
tile(256).save(os.path.join(out, "icon-256.png"))
# contact sheet for checking the small sizes by eye
sheet = Image.new("RGBA", (sum(sizes) + 20 * len(sizes) + 20, 300), (228, 228, 224, 255))
x = 20
for s, f in zip(sizes, frames):
    sheet.paste(f, (x, 280 - s), f); x += s + 20
dark = Image.new("RGBA", sheet.size, (28, 28, 26, 255))
x = 20
for s, f in zip(sizes, frames):
    dark.paste(f, (x, 280 - s), f); x += s + 20
both = Image.new("RGBA", (sheet.width, 600)); both.paste(sheet, (0, 0)); both.paste(dark, (0, 300))
both.save("/tmp/icon-sheet.png")
print("ok")
