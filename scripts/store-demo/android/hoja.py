"""Junta las capturas crudas en una sola imagen para revisarlas a ojo: python hoja.py <carpeta> <salida.jpg>"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw

fotos = sorted(Path(sys.argv[1]).glob("*.png"))
AN, AL, COL = 480, 853, 5
hoja = Image.new("RGB", (COL * (AN + 10), -(-len(fotos) // COL) * (AL + 34)), "white")
lapiz = ImageDraw.Draw(hoja)
for i, f in enumerate(fotos):
    x, y = (i % COL) * (AN + 10), (i // COL) * (AL + 34)
    lapiz.text((x + 6, y + 8), f.stem, fill="black")
    hoja.paste(Image.open(f).convert("RGB").resize((AN, AL), Image.LANCZOS), (x, y + 28))
hoja.save(sys.argv[2], quality=82)
# Qué hay en cada lugar, para comparar con las capturas de iPhone sin adivinar.
Path(sys.argv[2]).with_name("orden.txt").write_text("\n".join(f.stem for f in fotos) + "\n", encoding="utf-8")
