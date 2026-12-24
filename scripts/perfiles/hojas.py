"""Una lámina por perfil, para revisar a ojo: python hojas.py <capturas> <salida>"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw

ENTRADA, SALIDA = Path(sys.argv[1]), Path(sys.argv[2])
SALIDA.mkdir(parents=True, exist_ok=True)
AN, COL, POR_HOJA = 400, 6, 18
for perfil in sorted(p for p in ENTRADA.iterdir() if p.is_dir()):
    fotos = sorted(perfil.glob("*.png"))
    for parte in range(0, len(fotos), POR_HOJA):
        grupo = fotos[parte:parte + POR_HOJA]
        with Image.open(grupo[0]) as una:
            alto = round(AN * una.height / una.width)
        hoja = Image.new("RGB", (COL * (AN + 12), -(-len(grupo) // COL) * (alto + 30)), "white")
        lapiz = ImageDraw.Draw(hoja)
        for i, f in enumerate(grupo):
            x, y = (i % COL) * (AN + 12), (i // COL) * (alto + 30)
            lapiz.text((x + 6, y + 8), f.stem, fill="black")
            with Image.open(f) as img:
                hoja.paste(img.convert("RGB").resize((AN, alto), Image.LANCZOS), (x, y + 26))
        hoja.save(SALIDA / f"{perfil.name}-{parte // POR_HOJA + 1}.jpg", quality=80)
