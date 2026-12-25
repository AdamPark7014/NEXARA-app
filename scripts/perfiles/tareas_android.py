"""Hace tareas del día de cada perfil tocando la app Android real, y dice cuáles se completan y en qué paso se atoran.

El recorrido (`recorrer_android.py`) dice si una pantalla abre; esto dice si el trabajo se termina.
    PERFILES_CLAVE=… python tareas_android.py <salida> <cuenta> [<cuenta> …]
Deja una lámina por tarea y `tareas-<cuenta>.txt`. Una tarea atorada es un hallazgo, no una falla de la corrida.
"""
import re
import sys
import time

import recorrer_android as r
from tareas import TAREAS


def hallar(patron, ultimo=False, vueltas=9):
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


def hacer(paso):
    """Devuelve si el paso se pudo."""
    que, patron = paso[0], paso[1]
    if que == "si":
        nodo = r.buscar(r.arbol(), patron)
        if nodo is not None:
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
    nodo = hallar(patron, ultimo=que == "abajo")
    if nodo is None:
        return False
    r.tocar(nodo, 3)
    if que == "escribe":
        r.sh("input text '" + paso[2].replace(" ", "%s") + "'")
        time.sleep(1.5)
    return True


def tareas(cuenta):
    carpeta = r.SALIDA / cuenta
    carpeta.mkdir(parents=True, exist_ok=True)
    r.entrar(cuenta)
    renglones = []
    for n, (nombre, pasos) in enumerate(TAREAS.get(cuenta, []), start=1):
        r.abrir()
        atorado = next((i for i, p in enumerate(pasos, start=1) if not hacer(p)), None)
        limpio = re.sub(r"[^a-z0-9]+", "-", nombre.lower().translate(str.maketrans("áéíóúñ", "aeioun"))).strip("-")[:34]
        r.capturar(carpeta, f"{n:02d}-{limpio}")
        renglones.append(f"LISTA     {cuenta} · {nombre}" if atorado is None else f"ATORADA   {cuenta} · {nombre} · paso {atorado} de {len(pasos)}: {pasos[atorado - 1]}")
        print(renglones[-1], flush=True)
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
    (r.SALIDA / f"avisos-{sys.argv[2]}.txt").write_text("\n".join(todos + r.avisos) + "\n", encoding="utf-8")


main()
