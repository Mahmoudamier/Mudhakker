from PIL import Image, ImageDraw
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "resources"
BUILD = ROOT / "build"
RES.mkdir(exist_ok=True)
BUILD.mkdir(exist_ok=True)

# ---------- App icon from the provided brand mark ----------
src = Image.open(RES / "logo.jpg").convert("RGB")
size = 512
img = src.resize((size, size), Image.LANCZOS).convert("RGBA")
mask = Image.new("L", (size * 2, size * 2), 0)
d = ImageDraw.Draw(mask)
d.rounded_rectangle((0, 0, size * 2 - 1, size * 2 - 1), radius=230, fill=255)
mask = mask.resize((size, size), Image.LANCZOS)
img.putalpha(mask)

img.save(RES / "icon.png")
img.save(BUILD / "icon.png")
img.save(RES / "icon.ico", format="ICO", sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)])
img.save(BUILD / "icon.ico", format="ICO", sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)])
# Also a 256 flat png for runtime window icon
img.resize((256, 256), Image.LANCZOS).save(RES / "icon-256.png")


def draw_tray(scale: int) -> Image.Image:
    s = 256 * scale
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    dr = ImageDraw.Draw(im)

    def p(x, y):
        return (int(x * scale), int(y * scale))

    # soft dark rounded tile
    dr.rounded_rectangle((10 * scale, 10 * scale, 246 * scale, 246 * scale), radius=70 * scale, fill=(24, 28, 23, 255), outline=(163, 167, 122, 255), width=11 * scale)
    # mihrab arch
    arch = [p(80, 200), p(80, 112), p(92, 86), p(110, 68), p(128, 46), p(146, 68), p(164, 86), p(176, 112), p(176, 200)]
    dr.line(arch, fill=(241, 240, 230, 255), width=13 * scale, joint="curve")
    for pt in arch:
        r = 6 * scale
        dr.ellipse((pt[0] - r, pt[1] - r, pt[0] + r, pt[1] + r), fill=(241, 240, 230, 255))
    # olive diamond
    cx, cy, rad = 128, 146, 22
    dr.polygon([p(cx, cy - rad), p(cx + rad, cy), p(cx, cy + rad), p(cx - rad, cy)], fill=(163, 167, 122, 255))
    # tiny dot above arch
    dr.ellipse((p(122, 24)[0], p(122, 24)[1], p(134, 36)[0], p(134, 36)[1]), fill=(201, 204, 160, 255))
    return im


tray_big = draw_tray(4)
tray_big.resize((64, 64), Image.LANCZOS).save(RES / "tray@2x.png")
tray_big.resize((32, 32), Image.LANCZOS).save(RES / "tray.png")
tray_big.resize((32, 32), Image.LANCZOS).save(BUILD / "tray.png")
print("Assets generated:", [p.name for p in RES.iterdir()])
