"""Regenerate every logo, icon and splash image from one source logo.

Usage: python scripts/generate-brand-assets.py [path/to/logo.png]
Without an argument it uses src/assets/new-ransiri-logo.png. Needs Pillow.
"""
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "android/app/src/main/res"
APP_LOGO = ROOT / "src/assets/new-ransiri-logo.png"
WHITE = (255, 255, 255)


def trim(img):
    diff = ImageChops.difference(img, Image.new("RGB", img.size, WHITE)).convert("L")
    return img.crop(diff.point(lambda v: 255 if v > 24 else 0).getbbox())


def fit(img, width, height, scale):
    """Centre img on a white canvas, filling at most `scale` of it."""
    ratio = min(width * scale / img.width, height * scale / img.height)
    small = img.resize((round(img.width * ratio), round(img.height * ratio)), Image.LANCZOS)
    canvas = Image.new("RGB", (width, height), WHITE)
    canvas.paste(small, ((width - small.width) // 2, (height - small.height) // 2))
    return canvas


def circle(img):
    mask = Image.new("L", (img.width * 4, img.height * 4), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, mask.width - 1, mask.height - 1), fill=255)
    out = img.convert("RGBA")
    out.putalpha(mask.resize(img.size, Image.LANCZOS))
    return out


source = Image.open(sys.argv[1] if len(sys.argv) > 1 else APP_LOGO).convert("RGB")
logo = trim(source)

# 0.86 keeps the whole logo visible where the UI shows it in a circle
square = fit(logo, 720, 720, 0.86)
for target in (APP_LOGO, ROOT / "public/new-ransiri-logo.png", ROOT / "public/logo.png", ROOT / "public/app-icon.png"):
    square.save(target, optimize=True)
fit(logo, 512, 512, 0.96).save(ROOT / "build/icon.png", optimize=True)

# The lettering is unreadable at tab size, so the favicon is only the chef's head
head = trim(logo.crop((0, 0, logo.width, int(logo.height * 0.53))))
fit(head, 64, 64, 1).save(ROOT / "public/favicon.png", optimize=True)

for density, size, foreground in (("mdpi", 48, 108), ("hdpi", 72, 162), ("xhdpi", 96, 216), ("xxhdpi", 144, 324), ("xxxhdpi", 192, 432)):
    folder = RES / f"mipmap-{density}"
    fit(logo, size, size, 0.92).save(folder / "ic_launcher.png", optimize=True)
    circle(fit(logo, size, size, 0.82)).save(folder / "ic_launcher_round.png", optimize=True)
    # Adaptive icons only guarantee the central 66dp of 108dp
    fit(logo, foreground, foreground, 0.58).save(folder / "ic_launcher_foreground.png", optimize=True)

for splash in RES.glob("drawable*/splash.png"):
    with Image.open(splash) as current:
        width, height = current.size
    side = round(min(width, height) * 0.6)
    canvas = Image.new("RGB", (width, height), WHITE)
    canvas.paste(fit(logo, side, side, 1), ((width - side) // 2, (height - side) // 2))
    canvas.save(splash, optimize=True)
