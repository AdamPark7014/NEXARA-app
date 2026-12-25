"""Genera los íconos y las imágenes del instalador a partir del isotipo de la plataforma y
del ícono de las apps del teléfono (apps/mobile-native/icono/cuadrado.png).
Uso: python scripts/imagenes.py (desde apps/escritorio; pide Pillow)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

RAIZ = Path(__file__).resolve().parent.parent
PAGINAS, BUILD = RAIZ / "src/paginas", RAIZ / "build"
FUENTE = PAGINAS / "inter.woff2"

marca = Image.open(RAIZ.parent / "web/public/brand/nexara-mark-v4-512.png").convert("RGBA")
marca = marca.crop(marca.getbbox())


def en_cuadro(lado, aire=0.02, fondo=None):
    lienzo = Image.new("RGBA", (lado, lado), fondo or (0, 0, 0, 0))
    m = marca.copy()
    caja = round(lado * (1 - 2 * aire))
    escala = min(caja / m.width, caja / m.height)
    m = m.resize((max(1, round(m.width * escala)), max(1, round(m.height * escala))), Image.LANCZOS)
    lienzo.alpha_composite(m, ((lado - m.width) // 2, (lado - m.height) // 2))
    return lienzo


def placa(lado, radio=0.23):
    """El ícono de las apps del teléfono con las esquinas redondeadas."""
    g = lado * (4 if lado <= 256 else 2)
    app = Image.open(RAIZ.parent / "mobile-native/icono/cuadrado.png").convert("RGBA").resize((g, g), Image.LANCZOS)
    corte = Image.new("L", (g, g), 0)
    ImageDraw.Draw(corte).rounded_rectangle((0, 0, g - 1, g - 1), round(g * radio), fill=255)
    app.putalpha(corte)
    return app.resize((lado, lado), Image.LANCZOS)


def letra(tamano, peso):
    f = ImageFont.truetype(str(FUENTE), tamano)
    f.set_variation_by_axes([peso] if len(f.get_variation_axes()) == 1 else [tamano, peso])
    return f


BUILD.mkdir(exist_ok=True)
placa(512).save(BUILD / "icono.png")
medidas = [16, 20, 24, 32, 40, 48, 64, 128, 256]
for destino in (BUILD / "icono.ico", PAGINAS / "bandeja.ico"):
    usar = medidas if destino.parent == BUILD else medidas[:6]
    cuadros = [placa(m) for m in usar]
    cuadros[-1].save(destino, sizes=[(m, m) for m in usar], append_images=cuadros[:-1])
en_cuadro(168).save(PAGINAS / "marca.png")

# Globos de pendientes para la barra de tareas.
(PAGINAS / "pendientes").mkdir(exist_ok=True)
for texto in [*map(str, range(1, 10)), "9+"]:
    g = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    d = ImageDraw.Draw(g)
    d.ellipse((2, 2, 126, 126), fill="#dc2626")
    d.text((64, 66), texto, font=letra(92 if len(texto) == 1 else 72, 700), fill="white", anchor="mm")
    g.resize((32, 32), Image.LANCZOS).save(PAGINAS / "pendientes" / f"{texto.replace('+', 'mas')}.png")

# Lateral del instalador (164×314 a doble tamaño: así se ve nítido con la pantalla al 125–200 %).
an, al = 328, 628
lateral = Image.new("RGBA", (an, al), "#0a0f1a")
capa = Image.new("RGBA", (an, al), (0, 0, 0, 0))
d = ImageDraw.Draw(capa)
for x in range(0, an, 41):
    d.line((x, 0, x, al), fill=(255, 255, 255, 9))
for y in range(0, al, 41):
    d.line((0, y, an, y), fill=(255, 255, 255, 9))
lateral.alpha_composite(capa)
lateral.alpha_composite(en_cuadro(176, 0), (32, 150))
d = ImageDraw.Draw(lateral)
d.text((34, 372), "Nexara", font=letra(52, 650), fill="#ffffff")
d.text((36, 440), "para computadora", font=letra(25, 450), fill="#a8b3c3")
lateral.convert("RGB").save(BUILD / "instalador-lateral.bmp")

# Encabezado de las demás páginas (150×57 a doble tamaño), sobre el blanco del asistente.
encabezado = Image.new("RGBA", (300, 114), "white")
encabezado.alpha_composite(en_cuadro(76, 0), (204, 19))
encabezado.convert("RGB").save(BUILD / "instalador-encabezado.bmp")

# Mac: la placa va con el aire que pide Apple (824 de 1024) y su sombra.
mac = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
sombra = Image.new("L", (1024, 1024), 0)
ImageDraw.Draw(sombra).rounded_rectangle((100, 112, 924, 936), 190, fill=90)
mac.putalpha(sombra.filter(ImageFilter.GaussianBlur(14)))
mac.alpha_composite(placa(824), (100, 100))
mac.save(BUILD / "icono-mac.png")

# Mac: fondo de la ventana donde se arrastra la app (660×440, también a doble tamaño). Es claro porque Finder escribe
# los nombres en negro sobre un fondo con imagen.
for e, nombre in ((1, "fondo-mac.png"), (2, "fondo-mac@2x.png")):
    an, al = 660 * e, 440 * e
    fondo = Image.new("RGBA", (an, al), "#f4f7fa")
    luz = Image.new("RGBA", (an // 8, al // 8), (244, 247, 250, 0))
    d = ImageDraw.Draw(luz)
    for x, color in ((180, "#6fc7da66"), (480, "#22a88448")):
        c, r = (x * e // 8, 215 * e // 8), 95 * e // 8
        d.ellipse((c[0] - r, c[1] - r, c[0] + r, c[1] + r), fill=color)
    fondo.alpha_composite(luz.filter(ImageFilter.GaussianBlur(5 * e)).resize((an, al), Image.BICUBIC))
    capa = Image.new("RGBA", (an, al), (0, 0, 0, 0))
    d = ImageDraw.Draw(capa)
    for x in range(0, an, 44 * e):
        d.line((x, 0, x, al), fill=(15, 23, 42, 9), width=e)
    for y in range(0, al, 44 * e):
        d.line((0, y, an, y), fill=(15, 23, 42, 9), width=e)
    fondo.alpha_composite(capa)
    d = ImageDraw.Draw(fondo)
    d.text((an / 2, 62 * e), "Arrastra Nexara a Aplicaciones", font=letra(25 * e, 650), fill="#0f172a", anchor="mm")
    d.text((an / 2, 94 * e), "Después ábrela desde esa carpeta", font=letra(14 * e, 450), fill="#5b6675", anchor="mm")
    flecha = Image.new("RGBA", (76 * 8, 40 * 8), (0, 0, 0, 0))
    f = ImageDraw.Draw(flecha)
    f.line((24, 160, 570, 160), fill="#178a6b", width=26)
    f.line((420, 30, 570, 160, 420, 290), fill="#178a6b", width=26, joint="curve")
    for x, y in ((24, 160), (420, 30), (420, 290)):
        f.ellipse((x - 13, y - 13, x + 13, y + 13), fill="#178a6b")
    flecha = flecha.resize((60 * e, 32 * e), Image.LANCZOS)
    fondo.alpha_composite(flecha, ((an - flecha.width) // 2, 215 * e - flecha.height // 2))
    fondo.convert("RGB").save(BUILD / nombre)
