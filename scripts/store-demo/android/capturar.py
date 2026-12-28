"""Recorre la app Android real en un emulador y guarda las capturas crudas para Google Play (1080x1920).

Necesita `servidor.py` corriendo en el puerto 4000 de esta máquina, la app debug instalada y un emulador con root
(imagen google_apis). Con cada captura deja la jerarquía de la pantalla (`.xml`) para revisar textos.
    python capturar.py <carpeta de datos> <salida>
"""
import json
import re
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

DATOS, SALIDA = Path(sys.argv[1]), Path(sys.argv[2])
SALIDA.mkdir(parents=True, exist_ok=True)
APP = "mx.nexara.mobile.nativeapp"
ACTIVIDAD = f"{APP}/.MainActivity"
# Una captura con un error dentro no se sube a la tienda.
MALO = re.compile(r"HTTP \d{3}|Sin permiso|Sesi[oó]n expirada|Error del servidor|Sin conexi[oó]n|No se pud|Reintentar|no existe|isn't responding", re.I)
problemas = []


def adb(*a, binario=False):
    r = subprocess.run(["adb", *a], capture_output=True, timeout=90)
    return r.stdout if binario else (r.stdout + r.stderr).decode("utf-8", "replace")


def sh(orden):
    return adb("shell", orden)


def reloj():
    """Siempre las 09:41 de México del día del volcado (15:41 UTC): la jornada ficticia cuenta desde ahí."""
    ahora = json.loads(next(DATOS.glob("*/indice.json")).read_text(encoding="utf-8"))["ahora"]
    a, m, d = ahora[:10].split("-")
    sh(f"date -u {m}{d}1541{a}.05")
    # La barra de estado no se entera del cambio de hora ni de zona si nadie le avisa.
    sh("am broadcast -a android.intent.action.TIME_SET")


def barra():
    """La barra de estado de verdad, limpia: batería llena y sin íconos de avisos."""
    for orden in ("dumpsys battery unplug", "dumpsys battery set level 100", "cmd statusbar send-disable-flag notification-icons",
                  "cmd notification set_dnd off"):
        sh(orden)


def pantalla():
    sh("uiautomator dump /sdcard/v.xml")
    return adb("exec-out", "cat", "/sdcard/v.xml")


def tocar(patron, espera=2.5):
    """Toca el elemento más chico cuyo texto o descripción cumple el patrón."""
    vistos = []
    for nodo in re.findall(r"<node [^>]*>", pantalla()):
        textos = re.findall(r'(?:text|content-desc)="([^"]*)"', nodo)
        caja = re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', nodo)
        if caja and any(t and re.search(patron, t) for t in textos):
            x1, y1, x2, y2 = map(int, caja.groups())
            if x2 > x1 and y2 > y1:
                vistos.append(((x2 - x1) * (y2 - y1), (x1 + x2) // 2, (y1 + y2) // 2))
    if not vistos:
        problemas.append(f"no encontré «{patron}»")
        return False
    _, x, y = min(vistos)
    sh(f"input tap {x} {y}")
    time.sleep(espera)
    return True


def tocar_bajando(patron, espera=2.5, veces=10):
    """Lo mismo, bajando hasta que el elemento quede libre de la barra de abajo (alto útil: 1500 de 1920)."""
    for _ in range(veces):
        for nodo in re.findall(r"<node [^>]*>", pantalla()):
            textos = re.findall(r'(?:text|content-desc)="([^"]*)"', nodo)
            caja = re.search(r'bounds="\[\d+,\d+\]\[\d+,(\d+)\]"', nodo)
            if caja and int(caja[1]) < 1500 and any(t and re.search(patron, t) for t in textos):
                return tocar(patron, espera)
        sh("input swipe 540 1300 540 800 600")
        time.sleep(2)
    problemas.append(f"no encontré «{patron}» ni bajando")
    return False


def ir(liga, espera=5):
    sh(f"am start -W -a android.intent.action.VIEW -d '{liga}' -n {ACTIVIDAD}")
    time.sleep(espera)


def capturar(nombre, exige=None):
    """Guarda la pantalla. Con `exige`, si nada en ella cumple el patrón queda como problema: es la foto de otra cosa."""
    reloj()
    barra()
    time.sleep(1.5)
    xml = pantalla()
    (SALIDA / f"{nombre}.xml").write_text(xml, encoding="utf-8")
    (SALIDA / f"{nombre}.png").write_bytes(adb("exec-out", "screencap", "-p", binario=True))
    malos = sorted({t for t in re.findall(r'(?:text|content-desc)="([^"]+)"', xml) if MALO.search(t)})
    if malos:
        problemas.append(f"{nombre}: {malos}")
    falta = bool(exige) and not any(re.search(exige, t) for t in re.findall(r'(?:text|content-desc)="([^"]+)"', xml))
    if falta:
        problemas.append(f"{nombre}: no se ve «{exige}»")
    print(nombre, "REVISAR " + str(malos) if malos else (f"FALTA {exige}" if falta else "ok"), flush=True)


def bajar(nombre, exige=None, veces=1):
    """La misma pantalla, un pliegue más abajo (`veces` pliegues)."""
    for _ in range(veces):
        sh("input swipe 540 1450 540 500 600")
        time.sleep(2)
    capturar(f"{nombre}-abajo", exige)


def entrar(rol, oscuro=False):
    urllib.request.urlopen(f"http://127.0.0.1:4000/__rol/{rol}").read()
    sh(f"pm clear {APP}")
    # Sin permiso de ubicación: el emulador dice estar en California y el mapa se alejaba hasta caber con Puebla.
    for p in ("CAMERA", "RECORD_AUDIO", "POST_NOTIFICATIONS"):
        sh(f"pm grant {APP} android.permission.{p}")
    sh(f"cmd uimode night {'yes' if oscuro else 'no'}")
    reloj()
    barra()
    ir("nexara://debug/screenshot-prep", 4)
    sh(f"am start -W -a android.intent.action.VIEW -d nexara://debug/auto-login -n {ACTIVIDAD} "
       "--es nexara_screenshot_email demo@aurora.example --es nexara_screenshot_password demo")
    time.sleep(14)
    # Desde cero, con la sesión ya guardada.
    sh(f"am force-stop {APP}")
    sh(f"am start -W -n {ACTIVIDAD}")
    time.sleep(12)


def abrir_modulo(cuadro):
    """Desde Módulos, recién abierta la app, busca el cuadro bajando hasta 4 veces."""
    sh(f"am force-stop {APP}")
    sh(f"am start -W -n {ACTIVIDAD}")
    time.sleep(8)
    if not tocar(r"^M[oó]dulos$", 4):
        return False
    for _ in range(4):
        if any(re.search(cuadro, t) for t in re.findall(r'(?:text|content-desc)="([^"]*)"', pantalla())):
            return tocar(cuadro, 7)
        sh("input swipe 540 1450 540 750 500")
        time.sleep(2)
    problemas.append(f"Módulos no trae «{cuadro}»")
    return False


def primera_actividad():
    indice = json.loads((DATOS / "tecnico/indice.json").read_text(encoding="utf-8"))
    for x in indice["respuestas"]:
        m = re.fullmatch(r"activities/(\d+)", x["ruta"])
        if m and x["metodo"] == "GET":
            return m[1]
    return None


def main():
    adb("root")
    adb("wait-for-device")
    for orden in ("wm size 1080x1920", "wm density 400", "settings put global auto_time 0", "settings put global auto_time_zone 0",
                  "cmd alarm set-timezone America/Mexico_City", "settings put secure icon_blacklist mobile", "svc wifi enable", "settings put global window_animation_scale 0",
                  "settings put global captive_portal_mode 0",
                  "settings put global transition_animation_scale 0", "settings put secure immersive_mode_confirmations confirmed",
                  "cmd overlay enable com.android.internal.systemui.navbar.gestural"):
        sh(orden)

    entrar("direccion")
    capturar("inicio-direccion")
    # El mapa del equipo: queda abajo del primer pliegue, se abre grande y al tocar a alguien sale su recorrido.
    sh("input swipe 540 1450 540 750 600")
    time.sleep(3)
    capturar("inicio-direccion-mapa")
    if tocar(r"Toca para abrir el mapa", 8):
        capturar("mapa-equipo")
        if tocar(r"^Luis Fernando|^Mariana|^Diego", 7):
            capturar("mapa-equipo-recorrido")
    sh(f"am force-stop {APP}")
    sh(f"am start -W -n {ACTIVIDAD}")
    time.sleep(10)
    abierta = tocar_bajando(r"^Asignar con IA", 5)
    if not abierta:
        # Hasta dónde bajó, para saber por qué; y la otra puerta: el botón «Asignar» de Actividades.
        capturar("asignar-ia-no-estaba")
        ir("nexara://erp/pizarra", 8)
        abierta = tocar(r"^Asignar actividad$", 3) and tocar(r"^Dilo y la IA la arma$", 5)
    if abierta:
        capturar("asignar-ia-entrada")
        if tocar(r"^Quién, qué", 2):
            # Sin acentos ni eñes: `input text` no los escribe.
            # Palabra por palabra: de un jalón el emulador soltaba el final de la frase.
            for palabra in "Diego y Javier van a instalar 24 equipos en el Plantel Norte del Colegio Montebello el lunes a las 10".split():
                sh(f"input text '{palabra}%s'")
                time.sleep(0.4)
            time.sleep(1)
            sh("input keyevent 111")
            time.sleep(2)
            capturar("asignar-ia")
            if tocar(r"^Pedir propuesta$", 6):
                capturar("asignar-ia-propuesta", exige=r"^Me falta|^Queda en")
                bajar("asignar-ia-propuesta", exige=r"^Queda en", veces=2)
        # Un cliente que no está registrado, pedido por quien no puede darlo de alta: «Solicitar a…».
        sh(f"am force-stop {APP}")
        sh(f"am start -W -n {ACTIVIDAD}")
        time.sleep(10)
        if tocar_bajando(r"^Asignar con IA", 5) and tocar(r"^Quién, qué", 2):
            for palabra in "Diego va a instalar 8 equipos en la Guarderia Los Pinos".split():
                sh(f"input text '{palabra}%s'")
                time.sleep(0.4)
            sh("input keyevent 111")
            time.sleep(2)
            if tocar(r"^Pedir propuesta$", 6):
                capturar("asignar-ia-solicitar", exige=r"^Me falta|^Queda en|^Solicitar")
                bajar("asignar-ia-solicitar", exige=r"^Queda en|^Solicitar", veces=2)
        sh(f"am force-stop {APP}")
        sh(f"am start -W -n {ACTIVIDAD}")
        time.sleep(8)
    for nombre, liga in (("equipo", "nexara://erp/pizarra"), ("asistencia-equipo", "nexara://erp/asistencias"), ("cotizaciones", "nexara://erp/cotizaciones"),
                         ("aprobaciones", "nexara://erp/aprobaciones"), ("vehiculos", "nexara://erp/vehiculos"), ("proyectos", "nexara://erp/proyectos"),
                         ("viaticos", "nexara://erp/viaticos"), ("herramientas", "nexara://erp/herramientas"), ("almacen", "nexara://erp/almacen"),
                         ("vacaciones-equipo", "nexara://erp/ausencias"), ("chat", "nexara://erp/chat")):
        ir(liga, 7)
        capturar(nombre)
        # «Corregir»: el permiso ya contestado, su ficha y la hoja.
        if nombre == "vacaciones-equipo":
            if tocar(r"^No aprobado", 4):
                capturar("permiso-contestado")
                if tocar(r"^Corregir$", 4):
                    capturar("corregir-permiso")
                ir(liga, 5)
        if nombre != "chat":
            bajar(nombre)
    canales = json.loads(next(r for r in [(DATOS / "direccion" / x["archivo"]).read_text(encoding="utf-8")
                                          for x in json.loads((DATOS / "direccion/indice.json").read_text(encoding="utf-8"))["respuestas"]
                                          if x["ruta"] == "chat/channels"]))
    lista = canales if isinstance(canales, list) else next(v for v in canales.values() if isinstance(v, list))
    canal = next((c for c in lista if "operaciones" in str(c.get("name") or c.get("nombre")).lower()), lista[0])
    ir(f"nexara://erp/chat/{canal['id']}", 7)
    capturar("chat-conversacion")
    entrar("direccion")
    if tocar(r"^M[oó]dulos$", 4):
        capturar("modulos")
    # Los módulos sin liga propia se abren tocando su cuadro; si no cabe en el primer pliegue, se baja.
    for nombre, cuadro in (("nomina", r"^N[oó]mina"), ("gastos", r"^Gastos"), ("desempeno", r"^Desempe[ñn]o"), ("reuniones", r"^Reuniones"),
                           ("ventas", r"^Ventas"), ("supervision", r"^Supervisi[oó]n"), ("documentos", r"^Documentos"), ("facturacion", r"^Facturaci[oó]n")):
        if abrir_modulo(cuadro):
            capturar(nombre)
            if nombre == "nomina" and tocar_bajando(r"^Luis Fernando", 5):
                capturar("nomina-persona")

    ir("nexara://erp/mi-perfil", 7)
    capturar("perfil-direccion")

    entrar("tecnico")
    capturar("inicio-tecnico")
    bajar("inicio-tecnico")
    for nombre, liga in (("tecnico-equipo-chat", "nexara://erp/chat"), ("tecnico-perfil", "nexara://erp/mi-perfil"), ("tecnico-vacaciones", "nexara://erp/ausencias"),
                         ("tecnico-recibos", "nexara://erp/recibos-nomina"), ("tecnico-herramientas", "nexara://erp/herramientas"),
                         ("tecnico-viaticos", "nexara://erp/viaticos"), ("tecnico-vehiculos", "nexara://erp/vehiculos")):
        ir(liga, 7)
        capturar(nombre)
        if nombre == "tecnico-perfil":
            bajar(nombre)
    actividad = primera_actividad()
    if actividad:
        ir(f"nexara://erp/mis-actividades?activityId={actividad}", 7)
        capturar("tecnico-actividad")
        bajar("tecnico-actividad")
    ir("nexara://erp/mis-actividades", 7)
    capturar("mis-actividades")
    # «Mi día» pide la ubicación: se le da, con el emulador parado en Puebla.
    for p in ("ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION"):
        sh(f"pm grant {APP} android.permission.{p}")
    adb("emu", "geo", "fix", "-98.2063", "19.0414")
    ir("nexara://erp/asistencias", 9)
    capturar("asistencia")
    bajar("asistencia")

    entrar("direccion", oscuro=True)
    capturar("inicio-direccion-oscuro")
    for nombre, liga in (("aprobaciones-oscuro", "nexara://erp/aprobaciones"), ("chat-oscuro", "nexara://erp/chat"), ("vehiculos-oscuro", "nexara://erp/vehiculos"),
                         ("cotizaciones-oscuro", "nexara://erp/cotizaciones"), ("equipo-oscuro", "nexara://erp/pizarra"),
                         ("asistencia-equipo-oscuro", "nexara://erp/asistencias"), ("proyectos-oscuro", "nexara://erp/proyectos"),
                         ("viaticos-oscuro", "nexara://erp/viaticos"), ("herramientas-oscuro", "nexara://erp/herramientas"),
                         ("almacen-oscuro", "nexara://erp/almacen"), ("perfil-oscuro", "nexara://erp/mi-perfil")):
        ir(liga, 7)
        capturar(nombre)

    (SALIDA / "problemas.txt").write_text("\n".join(problemas) + "\n", encoding="utf-8")
    print("\nProblemas:", *problemas or ["ninguno"], sep="\n- ")


main()
