"""Hace tareas del día de cada perfil tocando la app Android real, y dice cuáles se completan y en qué paso se atoran.

El recorrido (`recorrer_android.py`) dice si una pantalla abre; esto dice si el trabajo se termina.
    PERFILES_CLAVE=… python tareas_android.py <salida> <cuenta> [<cuenta> …]
Deja una lámina por tarea y `tareas-<cuenta>.txt`. Una tarea atorada es un hallazgo, no una falla de la corrida.
Con MODO=chat hace las de `chat.py`: mensajes de video y stickers.
Con MODO=fallas hace las de `fallas.py`: las mismas, con el servidor caído, la respuesta perdida, la señal cortada y el doble toque.
"""
import json
import os
import re
import sys
import time
from collections import Counter
from pathlib import Path

import recorrer_android as r

CON_FALLAS = os.environ.get("MODO") in ("fallas", "chat")
if os.environ.get("MODO") == "chat":
    from chat import TAREAS
elif CON_FALLAS:
    from fallas import FALLAS as TAREAS
else:
    from tareas import TAREAS

# Lo mismo que busca el iPhone (`TareasUITests.swift`).
SE_ENTIENDE = re.compile(r"no se pud|no pudimos|sin conexi|sin señal|sin internet|intenta|vuelve a|en (el|tu) teléfono|se enviar|por enviar|no respond|no contest", re.I)
SE_LEE_FEO = re.compile(r"HTTP|\b50\d\b|Gateway|<html|Exception|JSON|Unexpected|\bnull\b|undefined|failed|timeout|Internal|Unauthorized|stream", re.I)


class Averia:
    """Le dice a `averias.py` qué falla toca y recuerda lo que había en pantalla antes de ella."""
    carpeta = Path(os.environ.get("AVERIAS") or ".")
    numero, modo, antes, hallazgos, desde, grabaciones = 0, "bien", set(), [], 0, set()

    @classmethod
    def poner(cls, modo):
        if modo in ("caido", "lecturas"):
            cls.antes = set(r.textos(r.arbol())) if modo == "caido" else set()
        cls.numero, cls.modo = cls.numero + 1, modo
        (cls.carpeta / "averia").write_text(f"{cls.numero} {modo}")

    @classmethod
    def dice(cls):
        nuevos = [t for t in dict.fromkeys(r.textos(r.arbol())) if t not in cls.antes]
        if not r.sh(f"pidof {r.APP}").strip():
            cls.hallazgos.append(f"SE CERRÓ con {cls.modo}")
        elif feos := [t for t in nuevos if SE_LEE_FEO.search(t)]:
            cls.hallazgos.append(f"SE LEE FEO con {cls.modo}: {feos[0][:140]}")
        elif not any(SE_ENTIENDE.search(t) for t in nuevos):
            cls.hallazgos.append(f"NO AVISA con {cls.modo}: {[t[:60] for t in nuevos][:9]}")

    @classmethod
    def dobles(cls, desde):
        archivo = cls.carpeta / "envios.jsonl"
        envios = [json.loads(x) for x in archivo.read_text(encoding="utf-8").splitlines()[desde:]] if archivo.exists() else []
        hechos = Counter((e["metodo"], e["ruta"], e["huella"]) for e in envios if e["estado"] < 300 and not e["repetida"])
        return [f"SALIÓ {n} VECES: {m} {ruta}" for (m, ruta, _), n in hechos.items() if n > 1 and m == "POST"]

    @classmethod
    def enviado(cls, desde):
        """Lo último que mandó la app: dice si el toque salió y qué le contestaron."""
        archivo = cls.carpeta / "envios.jsonl"
        envios = [json.loads(x) for x in archivo.read_text(encoding="utf-8").splitlines()[desde:]] if archivo.exists() else []
        return "mandó: " + (" · ".join(f"{e['metodo']} {e['ruta']} {e['estado']} ({e['modo']})" for e in envios[-6:]) or "nada")

    @classmethod
    def cuantos(cls):
        archivo = cls.carpeta / "envios.jsonl"
        return len(archivo.read_text(encoding="utf-8").splitlines()) if archivo.exists() else 0


def hallar(patron, ultimo=False, vueltas=18):
    """Busca en lo que se ve y, si no está, baja. Con `ultimo`, el que quede más abajo en la pantalla."""
    antes, esperas = None, 1
    for _ in range(vueltas):
        raiz = r.arbol()
        hay = [n for n in raiz.iter("node") if r.letrero(n) and re.search(patron, r.letrero(n)) and r.caja(n)[3] > r.caja(n)[1]]
        if hay:
            return max(hay, key=lambda n: r.caja(n)[1]) if ultimo else r.buscar(raiz, patron)
        ahora = r.textos(raiz)
        if ahora == antes:
            if not esperas:
                break
            # Puede seguir cargando: una espera antes de darlo por perdido.
            esperas -= 1
            time.sleep(4)
            continue
        antes = ahora
        r.bajar()
    return None


def grabaciones():
    return set(r.sh(f"find /data/data/{r.APP}/cache /data/data/{r.APP}/files -name 'mensaje-de-video-*'").split())


def cierres():
    """Por qué se cerró la app, sin contar las veces que la cierra esta prueba."""
    salidas = re.split(r"\n\s*ApplicationExitInfo #", r.sh(f"dumpsys activity exit-info {r.APP}"))[1:]
    malas = [re.sub(r"\s+", " ", s)[:500] for s in salidas if not re.search(r"USER REQUESTED|PERMISSION CHANGE|PACKAGE UPDATED", s)]
    return ["", "Cierres de la app que no pidió la prueba:", *(malas or ["ninguno"]), *(["", r.adb("logcat", "-b", "crash", "-d")[:9000]] if malas else [])]


def hacer(paso):
    """Devuelve si el paso se pudo."""
    que, patron = paso[0], paso[1]
    if que == "averia":
        Averia.poner(patron)
        return True
    if que == "dice":
        Averia.dice()
        return True
    if que == "adb":
        r.sh(patron)
        return True
    if que == "abre":
        r.abrir()
        return True
    if que == "punto":
        x, y = (float(v) for v in patron.split(","))
        r.sh(f"input tap {int(r.AN * x / 100)} {int(r.AL * y / 100)}")
        time.sleep(3)
        return True
    if que == "mantiene":
        nodo = hallar(patron, ultimo=True)
        if nodo is None:
            return False
        x1, y1, x2, y2 = r.caja(nodo)
        x, y = (x1 + x2) // 2, (y1 + y2) // 2
        r.sh(f"input swipe {x} {y} {x} {y} 900")
        time.sleep(3)
        return True
    if que == "galeria":
        r.sh(f"mkdir -p /sdcard/Pictures; screencap -p /sdcard/Pictures/{patron}; content call --uri content://media --method scan_volume --arg external_primary")
        return True
    if que == "nomando":
        archivo = Averia.carpeta / "envios.jsonl"
        envios = archivo.read_text(encoding="utf-8").splitlines()[Averia.desde:] if archivo.exists() else []
        return not any(re.search(patron, json.loads(x)["ruta"]) for x in envios)
    if que == "limpio":
        time.sleep(3)
        quedan = grabaciones() - Averia.grabaciones
        if quedan:
            Averia.hallazgos.append(f"QUEDÓ EN EL TELÉFONO: {sorted(quedan)}")
        return not quedan
    if que == "mueve":
        uno = r.adb("exec-out", "screencap", "-p", binario=True)
        time.sleep(1)
        return uno != r.adb("exec-out", "screencap", "-p", binario=True)
    if que == "espera":
        time.sleep(int(patron))
        return True
    if que == "repuesta":
        quedan = [t for t in r.textos(r.arbol()) if SE_LEE_FEO.search(t) or re.search(r"no se pud|reintentar|volver a intentar", t, re.I)]
        if quedan:
            Averia.hallazgos.append(f"NO SE REPONE al volver el servidor: {quedan[0][:140]}")
        return True
    if que == "otra":
        return r.buscar(r.arbol(), patron) is None or hacer(paso[2:])
    if que == "si":
        arbol = r.arbol()
        nodo = r.buscar(arbol, patron)
        if nodo is not None and not (len(paso) > 2 and r.buscar(arbol, paso[2]) is not None):
            r.tocar(nodo, 3)
        return True
    if que == "ve":
        time.sleep(2)
        return hallar(patron) is not None
    if que == "no":
        for _ in range(4):
            time.sleep(2)
            if r.buscar(r.arbol(), patron) is None:
                return True
        return False
    doble = que == "doble"
    if doble:
        que, patron = paso[1], paso[2]
    nodo = hallar(patron, ultimo=que == "abajo")
    if nodo is None:
        return False
    if doble:
        x1, y1, x2, y2 = r.caja(nodo)
        toque = f"input tap {(x1 + x2) // 2} {(y1 + y2) // 2}"
        r.sh(f"{toque} & {toque}")
    else:
        # Un aviso de error dura poco: con una falla puesta se mira enseguida.
        r.tocar(nodo, 1.2 if Averia.modo in ("caido", "perdida", "corte") else 3)
    if que == "escribe":
        r.sh("input text '" + paso[2].replace(" ", "%s") + "'")
        time.sleep(1.5)
    return True


def se_ve():
    return " | ".join(dict.fromkeys(r.textos(r.arbol())))[:700]


def intentar(pasos):
    """El número del paso donde se atoró, o nada. En «verifica», si no se ve a la primera, vuelve a entrar a la pantalla."""
    for i, paso in enumerate(pasos, start=1):
        if paso[0] == "verifica":
            comprueba = pasos[i:]
            if all(hacer(p) for p in comprueba):
                return None
            veia = se_ve()
            llegar = [p for p in pasos if p[0] != "averia"][:int(paso[1])]
            r.abrir()
            for p in llegar:
                hacer(p)
            mal = next((n for n, p in enumerate(comprueba, start=i + 1) if not hacer(p)), None)
            if mal is None:
                Averia.hallazgos.append(f"solo se ve al volver a entrar; antes se veía: {veia}")
            return mal
        if not hacer(paso):
            return i
    return None


def tareas(cuenta):
    carpeta = r.SALIDA / cuenta
    carpeta.mkdir(parents=True, exist_ok=True)
    r.entrar(cuenta)
    renglones = []
    for n, (nombre, pasos) in enumerate(TAREAS.get(cuenta, []), start=1):
        r.abrir()
        Averia.hallazgos, desde = [], Averia.cuantos()
        Averia.desde, Averia.grabaciones = desde, grabaciones() if CON_FALLAS else set()
        atorado = intentar(pasos)
        if CON_FALLAS:
            Averia.poner("bien")
            Averia.hallazgos += Averia.dobles(desde)
            if atorado is not None:
                Averia.hallazgos += [Averia.enviado(desde), f"se veía: {se_ve()}"]
        limpio = re.sub(r"[^a-z0-9]+", "-", nombre.lower().translate(str.maketrans("áéíóúñ", "aeioun"))).strip("-")[:34]
        r.capturar(carpeta, f"{n:02d}-{limpio}")
        renglones.append(f"LISTA     {cuenta} · {nombre}" if atorado is None else f"ATORADA   {cuenta} · {nombre} · paso {atorado} de {len(pasos)}: {pasos[atorado - 1]}")
        renglones += [f"          · {h}" for h in Averia.hallazgos]
        print(*renglones[-1 - len(Averia.hallazgos):], sep="\n", flush=True)
    return renglones


def main():
    r.SALIDA.mkdir(parents=True, exist_ok=True)
    r.preparar()
    # Con teclado físico: el de pantalla no tapa los campos y no hay que cerrarlo entre uno y otro.
    r.sh("settings put secure show_ime_with_hard_keyboard 0")
    todos = []
    for cuenta in sys.argv[2:]:
        try:
            todos += tareas(cuenta)
        except Exception as e:  # noqa: BLE001
            todos.append(f"ATORADA   {cuenta} · la corrida se cortó ({type(e).__name__}: {e})")
    (r.SALIDA / f"avisos-{sys.argv[2]}.txt").write_text("\n".join(todos + r.avisos + (cierres() if CON_FALLAS else [])) + "\n", encoding="utf-8")


main()
