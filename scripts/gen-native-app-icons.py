"""Genera el icono de Android, el de iPhone y el de la ficha de Play desde `apps/mobile-native/icono`.

Uso:  node apps/mobile-native/icono/pintar.js && python scripts/gen-native-app-icons.py   (requiere Pillow)

El logo toma la forma del icono (Adam, 25-12-2026): `cuadrado` para iPhone y las fichas de las tiendas,
`redondo` para Android, sobre negro y sin texto. Todos salen de aqui a proposito: si la ficha divergiera
del icono instalado, Play rechaza la app por "afirmaciones enganosas".
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent / "apps" / "mobile-native"
RES = ROOT / "android/app/src/main/res"
IOS = ROOT / "ios/Resources/Assets.xcassets/AppIcon.appiconset/icon-1024.png"
DENSITIES = {"mdpi": 1.0, "hdpi": 1.5, "xhdpi": 2.0, "xxhdpi": 3.0, "xxxhdpi": 4.0}


def maestro(nombre):
    return Image.open(ROOT / f"icono/{nombre}.png").convert("RGBA")


CUADRADO, REDONDO, MONO, FONDO = map(maestro, ("cuadrado", "redondo", "monocromo", "fondo"))


def a(im, px):
    return im.resize((px, px), Image.LANCZOS)


def capa(im, s):
    """El dibujo en los 72 dp visibles del lienzo de 108 dp del icono adaptable."""
    lienzo = Image.new("RGBA", (round(108 * s),) * 2, (0, 0, 0, 0))
    lienzo.paste(a(im, round(72 * s)), (round(18 * s),) * 2)
    return lienzo


def recortado(im, px, forma):
    mascara = Image.new("L", (px * 4, px * 4), 0)
    d, caja = ImageDraw.Draw(mascara), [0, 0, px * 4 - 1, px * 4 - 1]
    d.ellipse(caja, fill=255) if forma == "circulo" else d.rounded_rectangle(caja, radius=px * 0.9, fill=255)
    im = a(im, px)
    im.putalpha(a(mascara, px))
    return im


def write(path, img):
    img.save(path, "PNG")
    print(f"  {path.relative_to(ROOT)}  {img.width}x{img.height}")


for nombre, s in DENSITIES.items():
    write(RES / f"drawable-{nombre}/ic_launcher_foreground.png", capa(REDONDO, s))
    write(RES / f"drawable-{nombre}/ic_launcher_monochrome.png", capa(MONO, s))
    write(RES / f"drawable-{nombre}/ic_launcher_background.png", a(FONDO, round(108 * s)))
    write(RES / f"mipmap-{nombre}/ic_launcher.png", recortado(CUADRADO, round(48 * s), "cuadro"))
    write(RES / f"mipmap-{nombre}/ic_launcher_round.png", recortado(Image.alpha_composite(FONDO, REDONDO), round(48 * s), "circulo"))

write(ROOT / "play-assets/icon-512.png", a(CUADRADO, 512).convert("RGB"))
write(IOS, a(CUADRADO, 1024).convert("RGB"))
