"""Genera el icono de Android, el de iPhone y el de la ficha de Play desde el logo maestro.

Uso:  python scripts/gen-native-app-icons.py   (requiere Pillow y numpy)

Todos salen de aqui a proposito: Android y iPhone se ven iguales, y si el de la ficha
(play-assets/icon-512.png) divergiera del instalado, Play rechaza la app por
"afirmaciones enganosas". App Store toma el suyo del propio binario.

El emblema solo, sin el texto, sobre negro y llenando el icono (Adam, 25-12-2026). El tamano
lo manda el recorte redondo de Android: el punto del emblema mas lejano del centro queda
dentro de la zona segura (66 de los 72 dp visibles), asi que ninguna mascara lo corta.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent / "apps" / "mobile-native"
RES = ROOT / "android/app/src/main/res"
SRC = RES / "drawable/logo_nexara.png"
IOS = ROOT / "ios/Resources/Assets.xcassets/AppIcon.appiconset/icon-1024.png"

NEGRO = (6, 8, 11)
WORDMARK_TOP = 2600      # fila donde acaba el emblema y empieza el texto
LLENO = 66 / 72          # diametro del circulo que encierra al emblema / lado visible
DENSITIES = {"mdpi": 1.0, "hdpi": 1.5, "xhdpi": 2.0, "xxhdpi": 3.0, "xxxhdpi": 4.0}


def emblema():
    """El emblema recortado, su centro (el del circulo que lo encierra) y el radio de ese circulo."""
    im = Image.open(SRC).convert("RGBA")
    im = im.crop((0, 0, im.width, WORDMARK_TOP))
    im = im.crop(im.getchannel("A").point(lambda v: 255 if v > 40 else 0).getbbox())
    ys, xs = np.nonzero(np.asarray(im.getchannel("A")) > 40)
    pts = np.stack([xs, ys], 1).astype(float)
    # Solo el borde: el primero y el ultimo pixel de cada fila.
    orden = np.lexsort((xs, ys))
    pts = pts[orden]
    corte = np.flatnonzero(np.diff(pts[:, 1])) + 1
    borde = pts[np.unique(np.concatenate([[0], corte, corte - 1, [len(pts) - 1]]))]
    c = borde.mean(0)
    for paso in range(1, 4001):  # Badoiu-Clarkson: circulo minimo
        lejos = borde[np.argmax(((borde - c) ** 2).sum(1))]
        c += (lejos - c) / (paso + 1)
    return im, c, float(np.sqrt(((borde - c) ** 2).sum(1)).max())


MARCA, CENTRO, RADIO = emblema()


def poner(lienzo, lado_visible):
    e = lado_visible * LLENO / 2 / RADIO
    marca = MARCA.resize((round(MARCA.width * e), round(MARCA.height * e)), Image.LANCZOS)
    lienzo.alpha_composite(marca, (round(lienzo.width / 2 - CENTRO[0] * e), round(lienzo.height / 2 - CENTRO[1] * e)))
    return lienzo


def vacio(px):
    return Image.new("RGBA", (px, px), (0, 0, 0, 0))


def lleno(px):
    return Image.new("RGBA", (px, px), NEGRO + (255,))


def monocromo(px, visible):
    """Silueta para el icono tematico de Android: las piezas de color, sin el fondo oscuro del emblema."""
    im = poner(vacio(px * 4), visible * 4)
    a = np.asarray(im).astype(float)
    brillo = a[..., :3].max(2)
    alfa = np.clip((brillo - 60) / 12, 0, 1) * a[..., 3]
    out = np.full(a.shape, 255, np.uint8)
    out[..., 3] = alfa.astype(np.uint8)
    return Image.fromarray(out).resize((px, px), Image.LANCZOS)


def write(path, img):
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, "PNG")
    print(f"  {path.relative_to(ROOT)}  {img.width}x{img.height}")


for nombre, s in DENSITIES.items():
    px = round(108 * s)
    write(RES / f"drawable-{nombre}/ic_launcher_foreground.png", poner(vacio(px), 72 * s))
    write(RES / f"drawable-{nombre}/ic_launcher_background.png", lleno(px))
    write(RES / f"drawable-{nombre}/ic_launcher_monochrome.png", monocromo(px, 72 * s))

    px = round(48 * s)
    for archivo, forma in (("ic_launcher", "cuadro"), ("ic_launcher_round", "circulo")):
        mascara = Image.new("L", (px * 4, px * 4), 0)
        d = ImageDraw.Draw(mascara)
        caja = [0, 0, px * 4 - 1, px * 4 - 1]
        d.ellipse(caja, fill=255) if forma == "circulo" else d.rounded_rectangle(caja, radius=px * 0.8, fill=255)
        im = poner(lleno(px), px)
        im.putalpha(mascara.resize((px, px), Image.LANCZOS))
        write(RES / f"mipmap-{nombre}/{archivo}.png", im)

write(ROOT / "play-assets/icon-512.png", poner(lleno(512), 512).convert("RGB"))
write(IOS, poner(lleno(1024), 1024).convert("RGB"))
