#!/usr/bin/env python3
"""Cambia las capturas de teléfono de la ficha de Google Play con la API (sin abrir Play Console).

    python subir-ficha-play.py --paquete mx.nexara.mobile.nativeapp --ver
    python subir-ficha-play.py --paquete mx.nexara.mobile.nativeapp --capturas <carpeta con nexara-01.png…> --respaldo <carpeta>

Toca `phoneScreenshots` y, con `--textos docs/store/ficha`, la descripción corta y la completa; con `--icono`, el ícono de la
ficha. Ni nombre, ni gráfico destacado, ni la versión en revisión. Guarda antes lo que había. Usa la misma llave que `subir-play.py` (PLAY_JSON), que nunca va al repo.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
_spec = importlib.util.spec_from_file_location("subir_play", AQUI / "subir-play.py")
play = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(play)
TIPO = "phoneScreenshots"


def leer(carpeta: Path) -> list[tuple[str, bytes]]:
    """De 2 a 8 PNG sin alfa, entre 320 y 3840 px y con proporción de hasta 2:1. Falla antes de tocar la ficha."""
    rutas = sorted(carpeta.glob("*.png"))
    if not 2 <= len(rutas) <= 8:
        sys.exit(f"Se esperaban de 2 a 8 capturas y hay {len(rutas)} en {carpeta}")
    out = []
    for r in rutas:
        b = r.read_bytes()
        an, al = int.from_bytes(b[16:20], "big"), int.from_bytes(b[20:24], "big")
        if b[:8] != b"\x89PNG\r\n\x1a\n" or b[25] in (4, 6) or min(an, al) < 320 or max(an, al) > min(3840, 2 * min(an, al)) or len(b) > 8_000_000:
            sys.exit(f"{r.name}: Google no la acepta ({an}x{al}, {len(b)} bytes; PNG sin alfa, hasta 2:1 y 8 MB)")
        out.append((r.name, b))
    return out


def leer_textos(carpeta: Path) -> dict[str, str]:
    """Descripción corta (80) y completa (4000). Falla antes de tocar la ficha."""
    out = {}
    for campo, archivo, tope in (("shortDescription", "play-corta.txt", 80), ("fullDescription", "descripcion.txt", 4000)):
        t = (carpeta / archivo).read_text(encoding="utf-8").strip()
        if not 0 < len(t) <= tope:
            sys.exit(f"{archivo}: tiene {len(t)} caracteres y Google acepta hasta {tope}")
        out[campo] = t
    return out


def leer_icono(ruta: Path) -> bytes:
    """PNG de 512x512 y hasta 1 MB. Falla antes de tocar la ficha."""
    b = ruta.read_bytes()
    if b[:8] != b"\x89PNG\r\n\x1a\n" or (int.from_bytes(b[16:20], "big"), int.from_bytes(b[20:24], "big")) != (512, 512) or len(b) > 1_048_576:
        sys.exit(f"{ruta.name}: Google pide un PNG de 512x512 y hasta 1 MB")
    return b


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--paquete", required=True)
    p.add_argument("--capturas", type=Path)
    p.add_argument("--respaldo", type=Path, help="Carpeta donde se guardan las capturas que se quitan")
    p.add_argument("--textos", type=Path, help="Carpeta con play-corta.txt y descripcion.txt: también cambia los textos")
    p.add_argument("--icono", type=Path, help="PNG de 512x512: también cambia el ícono de la ficha")
    p.add_argument("--ver", action="store_true", help="Solo muestra canales, idiomas y capturas")
    p.add_argument("--llave", type=Path, default=play.llave_por_omision())
    a = p.parse_args()
    nuevas = [] if a.ver else leer(a.capturas or sys.exit("Falta --capturas"))

    textos = {} if a.ver or not a.textos else leer_textos(a.textos)
    icono = None if a.ver or not a.icono else leer_icono(a.icono)

    cred = play.service_account.Credentials.from_service_account_file(str(a.llave), scopes=[play.SCOPE])
    s = play.AuthorizedSession(cred)
    base = f"{play.API}/{a.paquete}/edits"
    edit = play.revisar(s.post(base, json={}), "abrir la edición")["id"]

    for t in play.revisar(s.get(f"{base}/{edit}/tracks"), "leer los canales").get("tracks", []):
        for rel in t.get("releases", []):
            print(f"canal {t['track']}: {rel.get('status', '')} {rel.get('name', '')} códigos {','.join(rel.get('versionCodes', []))}")
    if a.ver:  # Estado real ante Google: IN_REVIEW, APPROVED_NOT_PUBLISHED, PUBLISHED, QUEUED…
        for canal in ("production", "beta", "internal"):
            r = s.get(f"{play.API}/{a.paquete}/tracks/{canal}/releases")
            if r.status_code >= 300:
                print(f"revisión {canal}: no se pudo leer ({r.status_code}) {r.text[:300]}")
                continue
            for rel in r.json().get("releases", []):
                codigos = ",".join(str(x.get("versionCode", "")) for x in rel.get("activeArtifacts", []))
                estado = rel.get("releaseLifecycleState", "").removeprefix("RELEASE_LIFECYCLE_STATE_")
                print(f"revisión {canal}: {rel.get('releaseName', '')} códigos {codigos} {estado}")
    omision = play.revisar(s.get(f"{base}/{edit}/details"), "leer la ficha").get("defaultLanguage")
    idiomas = [f["language"] for f in play.revisar(s.get(f"{base}/{edit}/listings"), "leer los idiomas").get("listings", [])]
    print("idiomas:", idiomas, "· principal:", omision)

    def imagenes(idioma: str) -> list[dict]:
        return play.revisar(s.get(f"{base}/{edit}/listings/{idioma}/{TIPO}"), "leer las capturas").get("images", [])

    tocar = [i for i in idiomas if imagenes(i)] or [omision]
    for idioma in tocar:
        print(f"{idioma}: {len(imagenes(idioma))} capturas de teléfono")
    if a.ver:
        for f in play.revisar(s.get(f"{base}/{edit}/listings"), "leer los textos").get("listings", []):
            print(f"--- {f['language']} · {f.get('title', '')}\n{f.get('shortDescription', '')}\n{f.get('fullDescription', '')}")
        s.delete(f"{base}/{edit}")
        return

    for idioma in tocar:
        if a.respaldo:
            destino = a.respaldo / idioma
            destino.mkdir(parents=True, exist_ok=True)
            for n, img in enumerate(imagenes(idioma), start=1):
                r = play.requests.get(img["url"] + "=s0", timeout=60)
                r.raise_for_status()
                (destino / f"{n:02d}.png").write_bytes(r.content)
        play.revisar(s.delete(f"{base}/{edit}/listings/{idioma}/{TIPO}"), "quitar las capturas anteriores")
        for nombre, png in nuevas:
            r = s.post(f"{play.UPLOAD}/{a.paquete}/edits/{edit}/listings/{idioma}/{TIPO}", params={"uploadType": "media"},
                       data=png, headers={"Content-Type": "image/png"}, timeout=300)
            img = play.revisar(r, f"subir {nombre}")["image"]
            if img.get("sha256") and img["sha256"] != hashlib.sha256(png).hexdigest():
                sys.exit(f"{nombre}: Google recibió otra cosa (sha256 distinto). No se confirmó nada.")
        if len(imagenes(idioma)) != len(nuevas):
            sys.exit(f"{idioma}: quedaron {len(imagenes(idioma))} capturas y se subieron {len(nuevas)}. No se confirmó nada.")
        print(f"{idioma}: {len(nuevas)} capturas nuevas")
        if icono:
            url = f"{base}/{edit}/listings/{idioma}/icon"
            viejos = play.revisar(s.get(url), "leer el ícono").get("images", [])
            if a.respaldo and viejos:
                r = play.requests.get(viejos[0]["url"] + "=s0", timeout=60)
                r.raise_for_status()
                (a.respaldo / idioma / "icono.png").write_bytes(r.content)
            play.revisar(s.delete(url), "quitar el ícono anterior")
            r = s.post(f"{play.UPLOAD}/{a.paquete}/edits/{edit}/listings/{idioma}/icon", params={"uploadType": "media"},
                       data=icono, headers={"Content-Type": "image/png"}, timeout=300)
            img = play.revisar(r, "subir el ícono")["image"]
            if img.get("sha256") and img["sha256"] != hashlib.sha256(icono).hexdigest():
                sys.exit("Ícono: Google recibió otra cosa (sha256 distinto). No se confirmó nada.")
            print(f"{idioma}: ícono nuevo")
        if textos:
            anterior = play.revisar(s.get(f"{base}/{edit}/listings/{idioma}"), "leer los textos")
            if a.respaldo:
                (a.respaldo / idioma / "textos.json").write_text(json.dumps(anterior, ensure_ascii=False, indent=2), encoding="utf-8")
            play.revisar(s.patch(f"{base}/{edit}/listings/{idioma}", json=textos), "cambiar los textos")
            print(f"{idioma}: textos nuevos")

    r = s.post(f"{base}/{edit}:commit")
    if r.status_code >= 300 and "changesNotSentForReview" in r.text:
        play.revisar(s.post(f"{base}/{edit}:commit", params={"changesNotSentForReview": "true"}), "confirmar la edición")
        print("Guardadas, pero Play pide enviarlas a mano: Play Console > Resumen de publicación > Enviar cambios a revisión.")
        return
    play.revisar(r, "confirmar la edición")
    print("Listo: las capturas nuevas se enviaron a revisión de Google Play.")


if __name__ == "__main__":
    main()
