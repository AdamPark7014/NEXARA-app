"""Capturas de la ficha con marco: fondo teal NEXARA, titular y la pantalla en el aparato. Las MISMAS en las dos tiendas.

Entrada: capturas crudas con datos ficticios. Android, las del artefacto «play-capturas-crudas» de `android-capturas.yml`;
iPhone y iPad, las de `docs/store/ios-screenshots/<aparato>` (`ios-screenshots.yml`). Salida: PNG sin alfa, de la medida
exacta que pide cada tienda.

    python scripts/store-demo/enmarcar-capturas.py --entrada <carpeta con inicio-direccion.png…> \
        --salida apps/mobile-native/play-assets/screenshots/phone
    python scripts/store-demo/enmarcar-capturas.py --aparato iphone-69 --entrada docs/store/ios-screenshots/iphone-69 \
        --salida docs/store/app-store/iphone-69
"""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

# aparato: (ancho y alto del lienzo, ancho de la pantalla, dónde empieza, radio de la esquina, bisel, titular, bajada)
APARATOS = {
    "android": ((1080, 1920), 820, 370, 64, 18, 76, 42),
    "iphone-69": ((1320, 2868), 1060, 500, 128, 22, 96, 54),
    "iphone-65": ((1284, 2778), 1030, 484, 124, 21, 93, 52),
    "ipad-13": ((2064, 2752), 1660, 470, 52, 30, 128, 68),
}
# Teal de la marca (rediseño v2): #0F5F4F → #1F9E84, como la barra de las apps.
AZUL_OSCURO = (15, 95, 79)
AZUL = (31, 158, 132)
TEXTO = (255, 255, 255)
SUBTEXTO = (207, 236, 228)
BISEL = (15, 23, 42)
SOMBRA = (6, 40, 34)

# La misma letra de los títulos de la app (IBM Plex Sans, licencia OFL): así sale igual en Windows, Linux y Mac.
FUENTES = Path(__file__).resolve().parents[2] / "apps/mobile-native/android/app/src/main/res/font"
FUENTE_TITULO = str(FUENTES / "ibm_plex_sans_bold.ttf")
FUENTE_SUBTITULO = str(FUENTES / "ibm_plex_sans_semibold.ttf")

# (nombre, titular, bajada) en el orden en que salen en la tienda.
CAPTURAS = [
    ("inicio-direccion", "Tu operación en una pantalla", "Tu equipo y lo que te toca decidir"),
    ("asignar-con-ia", "Asigna con inteligencia artificial", "Dilo o escríbelo y se arma la actividad"),
    ("inicio-tecnico", "Cada quien sabe qué sigue", "Jornada, meta de hoy y actividad en curso"),
    ("actividades-equipo", "Tu equipo, al momento", "Quién está trabajando, atrasado o libre"),
    ("chat", "Coordina el trabajo en campo", "Mensajes, notas de voz y cotizaciones"),
    ("cotizaciones", "Tus cotizaciones, al día", "Lo que falta por cerrar y lo que ya ganaste"),
    ("modulos", "Toda la empresa en una app", "Proyectos, almacén, vehículos, nómina y más"),
    ("inicio-direccion-oscuro", "También en modo oscuro", "El mismo trabajo, descansando la vista"),
]
# Cómo se llaman en las crudas de Android las que no se llaman igual.
EN_ANDROID = {"asignar-con-ia": "asignar-ia-propuesta", "actividades-equipo": "equipo", "chat": "chat-conversacion"}


def cruda(entrada: Path, n: int, nombre: str, aparato: str) -> Path:
    archivo = f"{EN_ANDROID.get(nombre, nombre)}.png" if aparato == "android" else f"{n:02d}-{nombre}.png"
    return entrada / archivo


def degradado(ancho: int, alto: int) -> Image.Image:
    columna = Image.new("RGB", (1, alto))
    for y in range(alto):
        t = y / (alto - 1)
        columna.putpixel((0, y), tuple(round(AZUL_OSCURO[i] + (AZUL[i] - AZUL_OSCURO[i]) * t) for i in range(3)))
    return columna.resize((ancho, alto))


def renglon(draw: ImageDraw.ImageDraw, ancho: int, y: int, texto: str, letra: str, tam: int, color) -> None:
    fuente = ImageFont.truetype(letra, tam)
    while draw.textlength(texto, font=fuente) > ancho * 0.89:
        tam -= 2
        fuente = ImageFont.truetype(letra, tam)
    draw.text((ancho / 2, y), texto, font=fuente, fill=color, anchor="mm")


def enmarcar(origen: Path, titulo: str, bajada: str, aparato: str) -> Image.Image:
    (ancho, alto), ancho_p, y, radio, bisel, tam_t, tam_b = APARATOS[aparato]
    lienzo = degradado(ancho, alto)
    draw = ImageDraw.Draw(lienzo)
    renglon(draw, ancho, round(y * 0.42), titulo, FUENTE_TITULO, tam_t, TEXTO)
    renglon(draw, ancho, round(y * 0.68), bajada, FUENTE_SUBTITULO, tam_b, SUBTEXTO)

    pantalla = Image.open(origen).convert("RGB")
    alto_p = round(pantalla.height * ancho_p / pantalla.width)
    pantalla = pantalla.resize((ancho_p, alto_p), Image.LANCZOS)
    x = (ancho - ancho_p) // 2
    caja = (x - bisel, y - bisel, x + ancho_p + bisel, y + alto_p + bisel)
    if caja[3] > alto:
        raise SystemExit(f"{origen}: la pantalla no cabe en el lienzo de {aparato} ({caja[3]} de {alto})")

    # La sombra se difumina a un cuarto de tamaño: se ve igual y tarda una fracción.
    sombra = Image.new("L", (ancho // 4, alto // 4), 0)
    ImageDraw.Draw(sombra).rounded_rectangle(tuple(v // 4 + (8 if i % 2 else 0) for i, v in enumerate(caja)), (radio + bisel) // 4, fill=150)
    sombra = sombra.filter(ImageFilter.GaussianBlur(10)).resize((ancho, alto), Image.BICUBIC)
    lienzo.paste(Image.new("RGB", (ancho, alto), SOMBRA), mask=sombra)

    ImageDraw.Draw(lienzo).rounded_rectangle(caja, radio + bisel, fill=BISEL)
    # Al doble y reducida: las esquinas salen lisas.
    mascara = Image.new("L", (ancho_p * 2, alto_p * 2), 0)
    ImageDraw.Draw(mascara).rounded_rectangle((0, 0, ancho_p * 2 - 1, alto_p * 2 - 1), radio * 2, fill=255)
    lienzo.paste(pantalla, (x, y), mascara.resize((ancho_p, alto_p), Image.LANCZOS))
    return lienzo


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--aparato", choices=sorted(APARATOS), default="android")
    parser.add_argument("--entrada", required=True, type=Path)
    parser.add_argument("--salida", required=True, type=Path)
    args = parser.parse_args()
    faltan = [str(p) for n, (nombre, *_) in enumerate(CAPTURAS, 1) if not (p := cruda(args.entrada, n, nombre, args.aparato)).is_file()]
    if faltan:  # Antes de borrar las anteriores: a medias no sirve.
        raise SystemExit("Faltan capturas crudas: " + ", ".join(faltan))
    args.salida.mkdir(parents=True, exist_ok=True)
    for viejo in args.salida.glob("nexara-*.png"):
        viejo.unlink()
    for n, (nombre, titulo, bajada) in enumerate(CAPTURAS, 1):
        destino = args.salida / f"nexara-{n:02d}.png"
        enmarcar(cruda(args.entrada, n, nombre, args.aparato), titulo, bajada, args.aparato).save(destino, optimize=True)
        print(destino)


if __name__ == "__main__":
    main()
