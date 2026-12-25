"""Una lámina por perfil, para revisar a ojo: python hojas.py <capturas> <salida>"""
import os
import sys
from pathlib import Path

from PIL import Image, ImageDraw

ENTRADA, SALIDA = Path(sys.argv[1]), Path(sys.argv[2])
SALIDA.mkdir(parents=True, exist_ok=True)
ACOSTADA = os.environ.get("PANTALLA") == "tableta"


def abrir(foto):
    """El iPad acostado guarda la foto de lado: aquí se endereza."""
    img = Image.open(foto)
    return img.rotate(90, expand=True) if ACOSTADA and img.height > img.width else img


AN, COL, POR_HOJA = 400, 6, 18
for perfil in sorted(p for p in ENTRADA.iterdir() if p.is_dir()):
    fotos = sorted(perfil.glob("*.png"))
    for parte in range(0, len(fotos), POR_HOJA):
        grupo = fotos[parte:parte + POR_HOJA]
        with abrir(grupo[0]) as una:
            # Acostada (tableta): más ancha y tres por renglón, para que se lea.
            an, col = (800, 3) if una.width > una.height else (AN, COL)
            alto = round(an * una.height / una.width)
        hoja = Image.new("RGB", (col * (an + 12), -(-len(grupo) // col) * (alto + 30)), "white")
        lapiz = ImageDraw.Draw(hoja)
        for i, f in enumerate(grupo):
            x, y = (i % col) * (an + 12), (i // col) * (alto + 30)
            lapiz.text((x + 6, y + 8), f.stem, fill="black")
            with abrir(f) as img:
                hoja.paste(img.convert("RGB").resize((an, alto), Image.LANCZOS), (x, y + 26))
        hoja.save(SALIDA / f"{perfil.name}-{parte // POR_HOJA + 1}.jpg", quality=80)
