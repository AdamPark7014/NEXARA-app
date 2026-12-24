#!/usr/bin/env python3
"""Publica una versión de NEXARA iOS en App Store Connect por la API (sin abrir la consola).

Uso (py -3.12):
  scripts/asc_publicar.py estado                       versiones y su estado
  scripts/asc_publicar.py builds                       últimos builds subidos
  scripts/asc_publicar.py preparar 1.4.1 17 "Novedades"  crea la versión, liga el build, pone novedades
  scripts/asc_publicar.py capturas 1.4.1 [carpeta]     cambia sus capturas por las de docs/store/app-store (con marco)
  scripts/asc_publicar.py textos 1.4.1                 descripción, promocional y palabras clave de docs/store/ficha
  scripts/asc_publicar.py ficha                        enseña los textos que hay en la tienda
  scripts/asc_publicar.py enviar 1.4.1                 la manda a revisión (sale sola al aprobarse)

Las capturas solo se pueden cambiar entre `preparar` y `enviar`; las de la versión publicada no se tocan.
La versión nueva hereda ficha, capturas y datos de revisión de la anterior. Antes de enviar,
revisar la lista de `docs/store/IOS-RESPUESTA-APPLE.md`.

Llave: la `.p8` y el Issuer ID de ASC_SECRETS (por omisión C:/dev/secrets/arta-ios, que ve el equipo
de NEXARA). Nunca se imprimen. Un 403 `REQUIRED_AGREEMENTS_MISSING_OR_EXPIRED` significa que el titular
debe aceptar el contrato nuevo en developer.apple.com/account (no en Negocio de ASC); tras aceptarlo,
la API tardó ~30 min en abrirse (14-11-2026).
"""
from __future__ import annotations

import glob
import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from asc_apple_id import make_jwt  # noqa: E402

APP_ID = "6814597698"
SEC = os.environ.get("ASC_SECRETS", r"C:/dev/secrets/arta-ios")


def _token() -> str:
    p8 = glob.glob(os.path.join(SEC, "*.p8"))[0]
    kid = os.path.basename(p8).split("_", 1)[1].rsplit(".", 1)[0]
    iss_file = [f for f in glob.glob(os.path.join(SEC, "*.txt")) if "iss" in os.path.basename(f).lower()][0]
    with open(iss_file, encoding="utf-8") as fh:
        iss = fh.read().strip()
    return make_jwt(p8, kid, iss)


_TOK: str | None = None


def call(method: str, path: str, body: dict | None = None) -> dict:
    global _TOK
    _TOK = _TOK or _token()
    url = path if path.startswith("http") else "https://api.appstoreconnect.apple.com" + path
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Authorization", "Bearer " + _TOK)
    if data is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        raise SystemExit(f"{method} {path} -> {e.code}: {e.read().decode()[:800]}")


def versiones() -> list[tuple[str, str, str]]:
    d = call("GET", f"/v1/apps/{APP_ID}/appStoreVersions?filter[platform]=IOS&limit=5")
    return [(v["id"], v["attributes"]["versionString"], v["attributes"]["appStoreState"]) for v in d["data"]]


def builds() -> list[tuple[str, str | None, str, str, str]]:
    d = call("GET", f"/v1/builds?filter[app]={APP_ID}&sort=-uploadedDate&limit=5&include=preReleaseVersion")
    pre = {i["id"]: i["attributes"]["version"] for i in d.get("included", []) if i["type"] == "preReleaseVersions"}
    out = []
    for b in d["data"]:
        pv = b["relationships"]["preReleaseVersion"]["data"]["id"]
        a = b["attributes"]
        out.append((b["id"], pre.get(pv), a["version"], a["processingState"], a["uploadedDate"]))
    return out


def preparar(version: str, build: str, novedades: str) -> None:
    b = [x for x in builds() if x[1] == version and x[2] == build]
    if not b or b[0][3] != "VALID":
        raise SystemExit(f"build {version} ({build}) aún no está VALID: {b}")
    existentes = {vs: vid for vid, vs, _ in versiones()}
    vid = existentes.get(version) or call("POST", "/v1/appStoreVersions", {"data": {
        "type": "appStoreVersions",
        "attributes": {"platform": "IOS", "versionString": version, "releaseType": "AFTER_APPROVAL"},
        "relationships": {"app": {"data": {"type": "apps", "id": APP_ID}}}}})["data"]["id"]
    call("PATCH", f"/v1/appStoreVersions/{vid}", {"data": {"type": "appStoreVersions", "id": vid,
        "attributes": {"releaseType": "AFTER_APPROVAL"},
        "relationships": {"build": {"data": {"type": "builds", "id": b[0][0]}}}}})
    locs = call("GET", f"/v1/appStoreVersions/{vid}/appStoreVersionLocalizations")["data"]
    for loc in locs:
        call("PATCH", f"/v1/appStoreVersionLocalizations/{loc['id']}", {"data": {
            "type": "appStoreVersionLocalizations", "id": loc["id"], "attributes": {"whatsNew": novedades}}})
    print("versión", version, "lista con build", build, "y novedades en", [l["attributes"]["locale"] for l in locs])


# Carpeta con marco (`scripts/store-demo/enmarcar-capturas.py`) -> tipo de captura de App Store Connect y medidas que acepta.
CAPTURAS = {
    "iphone-69": ("APP_IPHONE_67", {(1320, 2868), (1290, 2796), (1260, 2736)}),
    "iphone-65": ("APP_IPHONE_65", {(1284, 2778), (1242, 2688)}),
    # iPad 13" (Apple lo exige si la build declara iPad). Opcional mientras se publique solo iPhone (`soloIphone`).
    "ipad-13": ("APP_IPAD_PRO_3GEN_129", {(2064, 2752), (2048, 2732)}),
}
OPCIONALES = {"ipad-13"}
RAIZ_CAPTURAS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "docs", "store", "app-store")
RAIZ_FICHA = os.path.join(os.path.dirname(RAIZ_CAPTURAS), "ficha")


def leer_capturas(raiz: str) -> dict[str, list[tuple[str, bytes]]]:
    """PNG por tipo, ya revisados (1 a 10 por tamaño, medida exacta, sin alfa). Falla antes de tocar la tienda."""
    out: dict[str, list[tuple[str, bytes]]] = {}
    for slug, (tipo, medidas) in CAPTURAS.items():
        rutas = sorted(glob.glob(os.path.join(raiz, slug, "*.png")))
        if not rutas and slug in OPCIONALES:
            continue
        if not 1 <= len(rutas) <= 10:
            raise SystemExit(f"{slug}: se esperaban de 1 a 10 capturas y hay {len(rutas)}")
        out[tipo] = []
        for ruta in rutas:
            with open(ruta, "rb") as fh:
                png = fh.read()
            medida = (int.from_bytes(png[16:20], "big"), int.from_bytes(png[20:24], "big"))
            if png[:8] != b"\x89PNG\r\n\x1a\n" or medida not in medidas or png[25] in (4, 6):
                raise SystemExit(f"{ruta}: no es un PNG sin alfa de {sorted(medidas)} (mide {medida})")
            out[tipo].append((os.path.basename(ruta), png))
    return out


def ficha() -> None:
    """Solo lee: los textos de la versión más nueva."""
    vid, vs, st = versiones()[0]
    for loc in call("GET", f"/v1/appStoreVersions/{vid}/appStoreVersionLocalizations")["data"]:
        a = loc["attributes"]
        print(f"--- {vs} {st} {a['locale']}")
        for campo in ("promotionalText", "keywords", "description", "whatsNew"):
            print(f"[{campo}] {a.get(campo)}")


def textos(version: str) -> None:
    """Cambia los textos de una versión en preparación. No toca nombre ni subtítulo."""
    nuevos = {}
    for campo, archivo, tope in (("description", "descripcion", 4000), ("promotionalText", "promocional", 170), ("keywords", "palabras-clave", 100)):
        with open(os.path.join(RAIZ_FICHA, archivo + ".txt"), encoding="utf-8") as fh:
            nuevos[campo] = fh.read().strip()
        if campo == "description":  # El modo de muestra solo existe en iPhone y iPad: Google Play no lleva este párrafo.
            with open(os.path.join(RAIZ_FICHA, "solo-app-store.txt"), encoding="utf-8") as fh:
                nuevos[campo] = nuevos[campo].replace("\n\nAviso de privacidad", "\n\n" + fh.read().strip() + "\n\nAviso de privacidad")
        if not 0 < len(nuevos[campo]) <= tope:
            raise SystemExit(f"{archivo}: tiene {len(nuevos[campo])} caracteres y Apple acepta hasta {tope}")
    vid, st = {vs: (v, s) for v, vs, s in versiones()}[version]
    if st != "PREPARE_FOR_SUBMISSION":
        raise SystemExit(f"{version} está {st}: los textos solo se cambian en PREPARE_FOR_SUBMISSION")
    for loc in call("GET", f"/v1/appStoreVersions/{vid}/appStoreVersionLocalizations")["data"]:
        call("PATCH", f"/v1/appStoreVersionLocalizations/{loc['id']}", {"data": {
            "type": "appStoreVersionLocalizations", "id": loc["id"], "attributes": nuevos}})
        print(loc["attributes"]["locale"], "textos nuevos")


def subir_captura(set_id: str, nombre: str, png: bytes) -> str:
    d = call("POST", "/v1/appScreenshots", {"data": {"type": "appScreenshots",
        "attributes": {"fileName": nombre, "fileSize": len(png)},
        "relationships": {"appScreenshotSet": {"data": {"type": "appScreenshotSets", "id": set_id}}}}})["data"]
    for op in d["attributes"]["uploadOperations"]:
        req = urllib.request.Request(op["url"], data=png[op["offset"]:op["offset"] + op["length"]], method=op["method"])
        for h in op["requestHeaders"]:
            req.add_header(h["name"], h["value"])
        with urllib.request.urlopen(req, timeout=120):
            pass
    call("PATCH", f"/v1/appScreenshots/{d['id']}", {"data": {"type": "appScreenshots", "id": d["id"],
        "attributes": {"uploaded": True, "sourceFileChecksum": hashlib.md5(png).hexdigest()}}})
    return d["id"]


def capturas(version: str, raiz: str = RAIZ_CAPTURAS) -> None:
    nuevas = leer_capturas(raiz)
    vid, st = {vs: (v, s) for v, vs, s in versiones()}[version]
    if st != "PREPARE_FOR_SUBMISSION":
        raise SystemExit(f"{version} está {st}: las capturas solo se cambian en PREPARE_FOR_SUBMISSION")
    for loc in call("GET", f"/v1/appStoreVersions/{vid}/appStoreVersionLocalizations")["data"]:
        sets = {s["attributes"]["screenshotDisplayType"]: s["id"] for s in call(
            "GET", f"/v1/appStoreVersionLocalizations/{loc['id']}/appScreenshotSets?limit=50")["data"]}
        print(loc["attributes"]["locale"], "tamaños que ya tenía:", sorted(sets))
        for tipo, lista in nuevas.items():
            sid = sets.get(tipo) or call("POST", "/v1/appScreenshotSets", {"data": {"type": "appScreenshotSets",
                "attributes": {"screenshotDisplayType": tipo}, "relationships": {"appStoreVersionLocalization": {
                    "data": {"type": "appStoreVersionLocalizations", "id": loc["id"]}}}}})["data"]["id"]
            for vieja in call("GET", f"/v1/appScreenshotSets/{sid}/appScreenshots?limit=50")["data"]:
                call("DELETE", f"/v1/appScreenshots/{vieja['id']}")
            ids = [subir_captura(sid, nombre, png) for nombre, png in lista]
            call("PATCH", f"/v1/appScreenshotSets/{sid}/relationships/appScreenshots",
                 {"data": [{"type": "appScreenshots", "id": i} for i in ids]})
            for _ in range(36):
                estados = [c["attributes"]["assetDeliveryState"]["state"] for c in call(
                    "GET", f"/v1/appScreenshotSets/{sid}/appScreenshots?limit=50")["data"]]
                if "FAILED" in estados or (len(estados) == len(ids) and set(estados) == {"COMPLETE"}):
                    break
                time.sleep(5)
            if len(estados) != len(ids) or set(estados) != {"COMPLETE"}:
                raise SystemExit(f"{tipo}: Apple no terminó de procesar las capturas: {estados}")
            print(tipo, f"{len(ids)} capturas nuevas, COMPLETE")


def enviar(version: str) -> None:
    vid = {vs: v for v, vs, _ in versiones()}[version]
    sub = call("POST", "/v1/reviewSubmissions", {"data": {"type": "reviewSubmissions",
        "attributes": {"platform": "IOS"},
        "relationships": {"app": {"data": {"type": "apps", "id": APP_ID}}}}})["data"]["id"]
    call("POST", "/v1/reviewSubmissionItems", {"data": {"type": "reviewSubmissionItems", "relationships": {
        "reviewSubmission": {"data": {"type": "reviewSubmissions", "id": sub}},
        "appStoreVersion": {"data": {"type": "appStoreVersions", "id": vid}}}}})
    r = call("PATCH", f"/v1/reviewSubmissions/{sub}", {"data": {"type": "reviewSubmissions", "id": sub,
        "attributes": {"submitted": True}}})
    print("enviada:", r["data"]["attributes"].get("state"))


ABIERTAS = ("READY_FOR_REVIEW", "WAITING_FOR_REVIEW", "IN_REVIEW", "UNRESOLVED_ISSUES")


def reemplazar(anterior: str, version: str, build: str, novedades: str) -> None:
    """Saca `anterior` de la revisión (si sigue esperando), la renombra a `version`, le liga el build y la reenvía.

    Apple deja una sola versión en revisión a la vez: así una corrección urgente toma el lugar de la que esperaba."""
    b = [x for x in builds() if x[1] == version and x[2] == build]
    if not b or b[0][3] != "VALID":
        raise SystemExit(f"build {version} ({build}) aún no está VALID: {b}")
    vers = {vs: (vid, st) for vid, vs, st in versiones()}
    if anterior not in vers:
        raise SystemExit(f"no existe la versión {anterior}: {list(vers)}")
    vid, st = vers[anterior]
    if st in ("IN_REVIEW",):
        raise SystemExit(f"{anterior} ya está EN REVISIÓN; no se retira desde aquí")
    subs = call("GET", f"/v1/reviewSubmissions?filter[app]={APP_ID}&filter[platform]=IOS"
                       f"&filter[state]={','.join(ABIERTAS)}")["data"]
    for sub in subs:
        print("retirando envío", sub["id"], sub["attributes"].get("state"))
        call("PATCH", f"/v1/reviewSubmissions/{sub['id']}", {"data": {"type": "reviewSubmissions",
            "id": sub["id"], "attributes": {"canceled": True}}})
    for _ in range(36):
        pend = call("GET", f"/v1/reviewSubmissions?filter[app]={APP_ID}&filter[platform]=IOS"
                           f"&filter[state]=CANCELING,{','.join(ABIERTAS)}")["data"]
        st = {vs: s2 for _, vs, s2 in versiones()}.get(anterior)
        if not pend and st not in ("WAITING_FOR_REVIEW", "IN_REVIEW"):
            break
        time.sleep(5)
    else:
        raise SystemExit("el envío anterior no terminó de retirarse en 3 min")
    print(anterior, "fuera de revisión:", st)
    if anterior != version:
        call("PATCH", f"/v1/appStoreVersions/{vid}", {"data": {"type": "appStoreVersions", "id": vid,
            "attributes": {"versionString": version}}})
        print("renombrada", anterior, "->", version)
    preparar(version, build, novedades)
    enviar(version)


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "estado"
    if cmd == "estado":
        for _, vs, st in versiones():
            print(vs, st)
    elif cmd == "builds":
        for _, v, n, st, up in builds():
            print(v, f"({n})", st, up)
    elif cmd == "preparar":
        preparar(sys.argv[2], sys.argv[3], sys.argv[4])
    elif cmd == "capturas":
        capturas(*sys.argv[2:4])
    elif cmd == "textos":
        textos(sys.argv[2])
    elif cmd == "ficha":
        ficha()
    elif cmd == "enviar":
        enviar(sys.argv[2])
    elif cmd == "reemplazar":
        reemplazar(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5])
    else:
        raise SystemExit(__doc__)
