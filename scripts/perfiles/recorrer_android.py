"""Recorre la app Android real, entrando con cada perfil contra una API de verdad con la empresa ficticia de `sembrar.cjs`.

Por perfil: Inicio, Módulos, cada módulo que la app le ofrece (arriba y un pliegue abajo) y la hoja de su botón principal.
    PERFILES_CLAVE=… python recorrer_android.py <salida> <cuenta> [<cuenta> …]
Deja PNG, los textos de cada pantalla y `avisos.txt` con lo que se vio mal.
"""
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

SALIDA = Path(sys.argv[1])
CLAVE = os.environ["PERFILES_CLAVE"]
APP = "mx.nexara.mobile.nativeapp"
ACTIVIDAD = f"{APP}/.MainActivity"
MALO = re.compile(r"HTTP \d{3}|Sin permiso|No tienes permiso|no puede acceder|Sesi[oó]n expirada|Error del servidor|Sin conexi[oó]n|No se pud|Reintentar"
                  r"|isn't responding|keeps stopping|se detuvo|\bnull\b|undefined|\bNaN\b|Parámetros de la petici[oó]n", re.I)
PRINCIPAL = re.compile(r"^(Nuev[oa]|Solicitar|Pedir|Registrar|Asignar|Crear|Agregar|Cotizar|Programar|Subir|Alta)\b", re.I)
avisos = []


def adb(*a, binario=False):
    r = subprocess.run(["adb", *a], capture_output=True, timeout=90)
    return r.stdout if binario else (r.stdout + r.stderr).decode("utf-8", "replace")


def sh(orden):
    return adb("shell", orden)


def arbol():
    for _ in range(3):
        sh("rm -f /sdcard/v.xml; uiautomator dump /sdcard/v.xml")
        try:
            return ET.fromstring(adb("exec-out", "cat", "/sdcard/v.xml", binario=True))
        except ET.ParseError:
            time.sleep(2)
    return ET.Element("vacio")


def letrero(nodo):
    return (nodo.get("text") or nodo.get("content-desc") or "").strip()


def caja(nodo):
    m = re.fullmatch(r"\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]", nodo.get("bounds", ""))
    return tuple(map(int, m.groups())) if m else (0, 0, 0, 0)


def textos(raiz):
    return [t for t in (letrero(n) for n in raiz.iter("node")) if t]


def capturar(carpeta, nombre):
    time.sleep(1)
    raiz = arbol()
    lista = textos(raiz)
    (carpeta / f"{nombre}.txt").write_text("\n".join(lista) + "\n", encoding="utf-8")
    (carpeta / f"{nombre}.png").write_bytes(adb("exec-out", "screencap", "-p", binario=True))
    malos = sorted({t[:160] for t in lista if MALO.search(t)})
    if malos:
        avisos.append(f"{carpeta.name}/{nombre}: {malos}")
    print(carpeta.name, nombre, "REVISAR " + str(malos) if malos else "ok", flush=True)
    return raiz


def tocar(nodo, espera=4):
    x1, y1, x2, y2 = caja(nodo)
    sh(f"input tap {(x1 + x2) // 2} {(y1 + y2) // 2}")
    time.sleep(espera)


def buscar(raiz, patron):
    hallados = [n for n in raiz.iter("node") if letrero(n) and re.search(patron, letrero(n)) and caja(n)[3] > caja(n)[1]]
    return min(hallados, key=lambda n: (caja(n)[2] - caja(n)[0]) * (caja(n)[3] - caja(n)[1]), default=None)


def bajar():
    sh("input swipe 540 1750 540 650 500")
    time.sleep(1.5)


def abrir():
    sh(f"am force-stop {APP}")
    sh(f"am start -W -n {ACTIVIDAD}")
    time.sleep(7)


def entrar(cuenta):
    sh(f"pm clear {APP}")
    for p in ("CAMERA", "RECORD_AUDIO", "POST_NOTIFICATIONS", "ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION"):
        sh(f"pm grant {APP} android.permission.{p}")
    adb("emu", "geo", "fix", "-98.2063", "19.0414")
    sh(f"am start -W -a android.intent.action.VIEW -d nexara://debug/screenshot-prep -n {ACTIVIDAD}")
    time.sleep(4)
    abrir()
    # Como lo hace la persona: escribe su correo y su contraseña y toca «Entrar».
    for campo, valor in ((r"^Correo de empresa$", f"{cuenta}@nexara.com.mx"), (r"^Contraseña$", CLAVE)):
        nodo = buscar(arbol(), campo)
        if nodo is None:
            avisos.append(f"{cuenta}: la pantalla de entrada no trae {campo}")
            return
        tocar(nodo, 2)
        sh(f"input text '{valor}'")
        time.sleep(1.5)
        sh("input keyevent 111")
        time.sleep(1.5)
    boton = buscar(arbol(), r"^Entrar$")
    if boton is not None:
        tocar(boton, 10)
    # Lo que salga antes de la casa: huella, avisos, bienvenida.
    for _ in range(6):
        raiz = arbol()
        if buscar(raiz, r"^M[oó]dulos$") is not None:
            return
        paso = buscar(raiz, r"^(Ahora no|Omitir|Saltar|M[aá]s tarde|No, gracias|Entendido|Permitir|Mientras se usa la app)$")
        if paso is not None:
            tocar(paso, 3)
        else:
            time.sleep(4)
    print("logcat:", adb("logcat", "-d", "-t", "60", "ScreenshotAutomation:V", "AndroidRuntime:E", "OkHttp:W", "*:S")[-2500:].replace(CLAVE, "***"), flush=True)


def modulos():
    """Abre Módulos y devuelve el árbol, o nada si la app no trae esa pestaña."""
    boton = buscar(arbol(), r"^M[oó]dulos$")
    if boton is None:
        return None
    tocar(boton, 3)
    return arbol()


def cuadros(raiz):
    """Los cuadros que se pueden tocar: el primer letrero de cada nodo, sin la barra de arriba ni la de abajo."""
    salida = []
    for n in raiz.iter("node"):
        x1, y1, x2, y2 = caja(n)
        if n.get("clickable") != "true" or y1 < 230 or y2 > 2180 or y2 - y1 < 60:
            continue
        lista = textos(n)
        if lista and lista[0] not in salida:
            salida.append(lista[0])
    return salida


def recorrer(cuenta):
    carpeta = SALIDA / cuenta
    carpeta.mkdir(parents=True, exist_ok=True)
    entrar(cuenta)
    raiz = capturar(carpeta, "00-inicio")
    if any("Contraseña" in t for t in textos(raiz)):
        avisos.append(f"{cuenta}: no pudo entrar")
        return
    for n in (1, 2):
        bajar()
        capturar(carpeta, f"00-inicio-{n}")
    abrir()
    raiz = modulos()
    if raiz is None:
        avisos.append(f"{cuenta}: no trae la pestaña Módulos")
        return
    capturar(carpeta, "01-modulos")
    vistos = cuadros(raiz)
    for _ in range(3):
        antes = textos(raiz)
        bajar()
        raiz = arbol()
        if textos(raiz) == antes:
            break
        vistos += [c for c in cuadros(raiz) if c not in vistos]
        capturar(carpeta, f"01-modulos-{len(vistos)}")
    print(cuenta, vistos, flush=True)

    for i, cuadro in enumerate(vistos, start=2):
        abrir()
        raiz = modulos()
        nodo = None
        for _ in range(5):
            nodo = buscar(raiz, f"^{re.escape(cuadro)}$") if raiz is not None else None
            if nodo is not None and caja(nodo)[3] < 2180:
                break
            bajar()
            raiz = arbol()
        if nodo is None:
            avisos.append(f"{cuenta}: no volví a encontrar «{cuadro}»")
            continue
        tocar(nodo, 5)
        limpio = re.sub(r"[^a-z0-9]+", "-", cuadro.lower().translate(str.maketrans("áéíóúñ", "aeioun"))).strip("-")[:30]
        nombre = f"{i:02d}-{limpio}"
        raiz = capturar(carpeta, nombre)
        accion = buscar(raiz, PRINCIPAL)
        if accion is not None:
            tocar(accion, 4)
            capturar(carpeta, f"{nombre}-accion")
            sh("input keyevent 4")
            time.sleep(2)
        bajar()
        capturar(carpeta, f"{nombre}-abajo")


def preparar():
    adb("root")
    adb("wait-for-device")
    for orden in ("cmd alarm set-timezone America/Mexico_City", "settings put global window_animation_scale 0", "settings put global transition_animation_scale 0",
                  "settings put secure immersive_mode_confirmations confirmed", "settings put global captive_portal_mode 0", "cmd uimode night no",
                  "cmd overlay enable com.android.internal.systemui.navbar.gestural"):
        sh(orden)


def main():
    SALIDA.mkdir(parents=True, exist_ok=True)
    preparar()
    try:
        for cuenta in sys.argv[2:]:
            try:
                recorrer(cuenta)
            except Exception as e:  # noqa: BLE001 — un perfil que truena no debe tapar a los demás
                avisos.append(f"{cuenta}: el recorrido se cortó ({type(e).__name__}: {e})")
    finally:
        (SALIDA / f"avisos-{sys.argv[2]}.txt").write_text("\n".join(avisos) + "\n", encoding="utf-8")
        print("\nAvisos:", *(avisos or ["ninguno"]), sep="\n- ")


if __name__ == "__main__":
    main()
