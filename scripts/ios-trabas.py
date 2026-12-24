#!/usr/bin/env python3
"""Dice DÓNDE se traba la app en el recorrido de capturas de iOS.

    ios-trabas.py vigilar <proceso> <bitacora de xcodebuild> <carpeta>
    ios-trabas.py resumen <carpeta>

Si la app se queda dando vueltas (procesador al tope) o la prueba deja de avanzar, «vigilar» le saca un `sample` de macOS.
«resumen» publica la pila más pesada del hilo principal como anotación, que se lee desde la API sin bajar el artefacto.
"""
import glob
import os
import re
import subprocess
import sys
import time

CADA = 5  # segundos entre miradas
CPU_ALTO, VECES_ALTO = 85.0, 3
CALLADA = 25  # segundos sin que la bitácora avance
DESCANSO = 45
TOPE = 5  # por motivo
FRAME = re.compile(r"^([\s+!:|]*)(\d+) (.+?)  \(in ([^)]+)\)")
INTERESAN = re.compile(r"Lazy|ViewThatFits|SafeArea|ScrollView|Canvas|Accessib|GeometryReader|Flow|Toggle")


def correr(*orden):
    r = subprocess.run(orden, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    return r.stdout.strip()


def vigilar(proceso, bitacora, carpeta):
    os.makedirs(carpeta, exist_ok=True)
    altos, sacadas, ultima = 0, {"cpu": 0, "callada": 0}, 0.0
    while True:
        time.sleep(CADA)
        pid = correr("pgrep", "-x", proceso).split("\n")[0]
        if not pid:
            altos = 0
            continue
        cpu = correr("ps", "-o", "%cpu=", "-p", pid)
        altos = altos + 1 if cpu and float(cpu.replace(",", ".")) >= CPU_ALTO else 0
        callada = os.path.exists(bitacora) and time.time() - os.path.getmtime(bitacora) >= CALLADA
        motivo = "cpu" if altos >= VECES_ALTO else "callada" if callada else None
        if not motivo or sacadas[motivo] >= TOPE or time.time() - ultima < DESCANSO:
            continue
        sacadas[motivo] += 1
        ultima = time.time()
        archivo = os.path.join(carpeta, "%s-%s.txt" % (time.strftime("%H%M%S"), motivo))
        correr("sample", pid, "2", "-file", archivo)


def camino_pesado(texto):
    """Los cuadros (símbolo, binario) del camino más pesado del hilo principal, de afuera hacia adentro."""
    camino, fondo, dentro = [], -1, False
    for linea in texto.splitlines():
        if "com.apple.main-thread" in linea:
            dentro = True
            continue
        if not dentro:
            continue
        m = FRAME.match(linea)
        hondo = len(m.group(1)) if m else -1
        # `sample` pone primero al hijo con más muestras: mientras se hunde, es el camino pesado.
        if not m or hondo <= fondo:
            break
        fondo = hondo
        camino.append((m.group(3), m.group(4)))
    return camino


def lineas(camino, proceso="NexaraApp"):
    """Lo de la app y lo que explica el acomodo, sin repetir, y cómo termina la pila."""
    salida = []
    for simbolo, binario in camino:
        if (binario.startswith(proceso) or INTERESAN.search(simbolo)) and (not salida or salida[-1] != simbolo[:150]):
            salida.append(simbolo[:150])
    return salida[-18:] + ["— al final —"] + ["%s (%s)" % (s[:110], b) for s, b in camino[-8:]]


def resumen(carpeta):
    vistas = set()
    for archivo in sorted(glob.glob(os.path.join(carpeta, "*.txt"))):
        with open(archivo, encoding="utf-8", errors="replace") as f:
            que = lineas(camino_pesado(f.read()))
        firma = tuple(que[:6])
        if firma in vistas or len(vistas) >= 6:
            continue
        vistas.add(firma)
        texto = "\n".join(que)[:3600].replace("%", "%25").replace("\r", "").replace("\n", "%0A")
        print("::notice title=La app se trabó (%s)::%s" % (os.path.basename(archivo)[:-4], texto))
    print("Trabas distintas: %d" % len(vistas))


if __name__ == "__main__":
    if len(sys.argv) == 5 and sys.argv[1] == "vigilar":
        vigilar(*sys.argv[2:])
    elif len(sys.argv) == 3 and sys.argv[1] == "resumen":
        resumen(sys.argv[2])
    else:
        sys.exit(__doc__)
