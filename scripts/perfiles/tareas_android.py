"""Hace tareas del día de cada perfil tocando la app Android real, y dice cuáles se completan y en qué paso se atoran.

El recorrido (`recorrer_android.py`) dice si una pantalla abre; esto dice si el trabajo se termina.
    PERFILES_CLAVE=… python tareas_android.py <salida> <cuenta> [<cuenta> …]
Deja una lámina por tarea y `tareas-<cuenta>.txt`. Una tarea atorada es un hallazgo, no una falla de la corrida.
"""
import re
import sys
import time

import recorrer_android as r

# Un paso es ("toca", patrón) · ("abajo", patrón): el que esté más abajo, para el botón que repite el título de su hoja
# · ("escribe", patrón del campo, texto sin acentos) · ("si", patrón): lo toca solo si está · ("ve", patrón) · ("no", patrón).
MODULO = lambda nombre: [("toca", r"^M[oó]dulos$"), ("toca", rf"^{nombre}$")]
INICIAR = [("toca", r"^Actividades$"), ("toca", r"{}"), ("toca", r"^Iniciar( actividad)?$"), ("si", r"^(Iniciar|Sí, iniciar|Continuar)$"), ("ve", r"En curso|Pausar|Foto de inicio|Foto de entrada")]


def iniciar(titulo):
    return [(k, p.format(titulo)) for k, p in INICIAR]


VIATICO = lambda motivo: MODULO("Viáticos") + [
    ("abajo", r"^Pedir viático$"), ("escribe", r"^¿Cuánto\?$", "120"), ("toca", r"^Operativo$"), ("toca", r"^Comidas$"),
    ("escribe", r"^¿Para qué es\?$", motivo), ("abajo", r"^Pedir viático$"), ("ve", motivo)]
REUNION = lambda titulo: MODULO("Reuniones") + [
    ("toca", r"^Nueva reunión$"), ("toca", r"^Extraordinaria$"), ("escribe", r"^Título", titulo), ("abajo", r"^Convocar$"), ("ve", titulo)]
COMPRA = lambda que: MODULO("Almacén") + [
    ("toca", r"^Pedir compra$"), ("escribe", r"^¿Para qué es\?$", f"{que} de obra"), ("escribe", r"^Material$", que), ("abajo", r"^Mandar pedido$"), ("ve", r"enviado|Mis pedidos")]

# La cámara del teléfono (la de Android, no de la app): dispara y acepta. Con `boton`, primero la abre.
FOTO = lambda boton: ([("toca", boton)] if boton else []) + [("toca", r"^(Obturador|Shutter|Tomar foto|Capturar)$"), ("si", r"^(Listo|Done|Aceptar|OK|Usar esta foto|Enviar esta foto)$")]

TAREAS = {
    "qa.campo": [
        ("Iniciar una actividad", iniciar("Configurar el grabador")),
        ("Pedir un viático", VIATICO("Agua para la cuadrilla")),
        ("Pedir una herramienta", MODULO("Herramientas") + [
            ("toca", r"^Pedir( préstamo| herramienta)?$"), ("escribe", r"^Buscar herramienta$", "Taladro"), ("toca", r"^Taladro"), ("toca", r"^Operativo$"),
            ("escribe", r"^¿Por qué la necesitas\?$", "Fijar canaleta"), ("toca", r"^¿Cuándo la regresas\?$"), ("si", r"^(Aceptar|Listo|OK)$"),
            ("abajo", r"^Pedir préstamo$"), ("ve", r"Taladro")]),
        ("Cancelar un vehículo pedido", MODULO("Vehículos") + [("toca", r"^Cancelar solicitud$"), ("si", r"^(Sí, cancelar|Cancelar la solicitud|Cancelar solicitud)$"), ("no", r"^Espera a la gestora")]),
        ("Pedir un permiso", [("toca", r"^Asistencia$"), ("toca", r"^Pedir permiso o vacaciones$"), ("toca", r"^Pedir días o permiso$"), ("ve", r"^Motivo")]),
        ("Subir la evidencia de una actividad", [("toca", r"^Actividades$"), ("toca", r"^En curso|Configurar el grabador"), ("toca", r"^Evidencias$"), ("toca", r"^Empezar$"), *FOTO(r"^Tomar foto"), ("ve", r"^Siguiente paso|Ya está tu evidencia")]),
        ("Mandar la actividad a revisión", [("toca", r"^Actividades$"), ("toca", r"^En curso|Configurar el grabador"), ("toca", r"^Evidencias$"), ("si", r"^Siguiente paso"), ("ve", r"^Formulario"), ("escribe", r"^(Qué|Resultado|Descripción|Observaciones)", "Grabador listo con ocho canales"), ("abajo", r"^(Guardar|Enviar|Siguiente)"), ("toca", r"^Terminar$"), ("ve", r"revisión")]),
        ("Cerrar la jornada y reabrirla", [("toca", r"^Inicio$"), ("toca", r"^Terminar jornada$"), ("toca", r"^Sí, terminar mi jornada$"), *FOTO(None), ("si", r"^(Usar esta foto|Enviar|Registrar salida)"), ("toca", r"Deshacer"), ("si", r"^(Sí, )?[Dd]eshacer"), ("ve", r"En jornada")]),
    ],
    "qa.soporte": [
        ("Pedir un viático", VIATICO("Pasaje a la bodega")),
        ("Llegar a comprobar un viático", MODULO("Viáticos") + [("toca", r"^Taxi con equipo"), ("toca", r"^(Comprobar|Subir ticket)"), ("ve", r"^Escanear ticket")]),
        ("Asignarse una actividad", [("toca", r"^Actividades$"), ("toca", r"^Asignarme una actividad$"), ("toca", r"^Operativo$"), ("ve", r"Crear mi actividad|¿Qué")]),
    ],
    "qa.diseno": [
        ("Iniciar una actividad", iniciar("Lámina de accesos")),
        ("Pedir un viático", VIATICO("Impresion de planos")),
    ],
    "operaciones": [
        ("Iniciar una actividad", iniciar("Revisar material")),
        ("Autorizar un viático", MODULO("Aprobaciones") + [("toca", r"^Autorizar Gasolina"), ("no", r"^Autorizar Gasolina")]),
        ("Aprobar una evidencia", MODULO("Aprobaciones") + [("toca", r"^AN-0001"), ("toca", r"^Aprobar"), ("no", r"^AN-0001 · Instalar")]),
        ("Agregar al plan de mañana", MODULO("Supervisión") + [("toca", r"^Agregar al plan$|^Agregar$"), ("toca", r"^¿Quién lo hace\?$"), ("toca", r"^Marco Ruiz"), ("escribe", r"^¿Qué va a hacer\?$", "Probar enlaces"), ("toca", r"^Interna$"), ("abajo", r"^Agregar$"), ("ve", r"Probar enlaces")]),
        ("Dar de alta un cliente final", MODULO("Comercial") + [("toca", r"^Nuevo cliente final$"), ("escribe", r"^Nombre o razón social$", "Taller Roble"), ("abajo", r"^Guardar$"), ("ve", r"Taller Roble")]),
        ("Pedir una compra", COMPRA("Canaleta")),
        ("Abrir un proyecto", MODULO("Proyectos") + [("toca", r"^Nuevo proyecto$|^Nuevo$"), ("toca", r"^Elige el cliente$"), ("toca", r"^Colegio Montebello"), ("escribe", r"^Nombre del proyecto$", "Red del auditorio"), ("abajo", r"^Crear proyecto$"), ("ve", r"Red del auditorio")]),
        ("Convocar una reunión", REUNION("Cierre de obra")),
        ("Dar de alta un cliente de servicio", MODULO("Servicios") + [("toca", r"^Nuevo cliente$"), ("escribe", r"^Nombre del cliente$", "Hotel Mirador"), ("abajo", r"^(Guardar|Crear|Dar de alta)"), ("ve", r"Hotel Mirador")]),
        ("Levantar un ticket", MODULO("Servicios") + [("toca", r"^Hotel Mirador"), ("toca", r"^Tickets"), ("toca", r"^Nuevo ticket$"), ("escribe", r"^Qué pasa$", "No graba la camara 3"), ("abajo", r"^Levantar ticket$"), ("ve", r"No graba la camara 3")]),
    ],
    "direccion.operaciones": [
        ("Iniciar una actividad", iniciar("Plan de trabajo")),
        ("Pedir una compra", COMPRA("Conectores")),
        ("Convocar una reunión", REUNION("Avance semanal")),
    ],
    "qa.arquitecto": [
        ("Iniciar una actividad", iniciar("Levantamiento del Plantel")),
        ("Pedir un viático", VIATICO("Copias de planos")),
    ],
    "lizeth.antonio": [
        ("Aprobar un vehículo", MODULO("Aprobaciones") + [("toca", r"^Aprobar Chevrolet"), ("no", r"^Aprobar Chevrolet")]),
        ("Rechazar una compra con motivo", MODULO("Aprobaciones") + [("toca", r"^Rechazar REQ-"), ("escribe", r"[Mm]otivo|[Pp]or qué", "Ya hay en bodega"), ("abajo", r"^Rechazar"), ("no", r"^Rechazar REQ-")]),
        ("Dar de alta una unidad", MODULO("Vehículos") + [("toca", r"^Agregar$"), ("toca", r"^Dar de alta unidad$"), ("escribe", r"^Nombre", "Ford Ranger gris"), ("escribe", r"^Placas", "TRX-10-22"), ("abajo", r"^(Guardar|Dar de alta)"), ("ve", r"Ford Ranger")]),
    ],
    "tere.garcia": [
        ("Aprobar un permiso", MODULO("Aprobaciones") + [("toca", r"^Aprobar Permiso"), ("no", r"^Aprobar Permiso")]),
        ("Rechazar vacaciones con motivo", MODULO("Aprobaciones") + [("toca", r"^Rechazar Vacaciones"), ("escribe", r"[Mm]otivo|[Pp]or qué", "Se cruza con la obra"), ("abajo", r"^Rechazar"), ("no", r"^Rechazar Vacaciones")]),
        ("Convocar una reunión", REUNION("Induccion")),
        ("Registrar una incidencia", MODULO("Usuarios") + [("toca", r"^Incidencias$"), ("toca", r"^Registrar$"), ("toca", r"^Elige a la persona$"), ("toca", r"^Pablo Nieto"), ("escribe", r"^Concepto$", "Llego tarde al sitio"), ("abajo", r"^Registrar$"), ("ve", r"Llego tarde al sitio")]),
        ("Dar de alta a una persona", MODULO("Usuarios") + [("toca", r"^Dar de alta$"), ("ve", r"^Nombre")]),
    ],
    "administracion.ventas": [
        ("Iniciar una cotización asignada", iniciar("Cotizar accesos")),
        ("Aprobar una herramienta", MODULO("Aprobaciones") + [("toca", r"^Aprobar Escalera"), ("no", r"^Aprobar Escalera")]),
        ("Dar de alta un cliente final", MODULO("Comercial") + [("toca", r"^Nuevo cliente final$"), ("escribe", r"^Nombre o razón social$", "Papeleria Sol"), ("abajo", r"^Guardar$"), ("ve", r"Papeleria Sol")]),
        ("Pedir una compra", COMPRA("Patch cord")),
        ("Registrar un prospecto", MODULO("Comercial") + [("si", r"^Prospectos"), ("toca", r"^Nuevo prospecto$"), ("escribe", r"^Nombre de la persona$", "Laura Campos"), ("escribe", r"^Empresa$", "Clinica Alba"), ("escribe", r"^Teléfono$", "2225550101"), ("abajo", r"^(Guardar|Registrar|Crear|Agregar)"), ("ve", r"Laura Campos|Clinica Alba")]),
        ("Empezar una cotización", MODULO("Cotizaciones") + [("toca", r"^Nueva cotización$|^Nueva$"), ("escribe", r"^Qué y para quién$", "Camaras para bodega"), ("abajo", r"^Empezar a cotizar$"), ("ve", r"Partidas|Cliente|Concepto")]),
        ("Guardar una factura en borrador", MODULO("Facturación") + [("toca", r"^Nueva factura$|^Nueva$"), ("escribe", r"^Razón social del cliente$", "Taller Roble"), ("toca", r"^Agregar concepto$"), ("ve", r"Descripción|Concepto")]),
    ],
    "gerencia": [
        ("Autorizar un gasto", MODULO("Aprobaciones") + [("toca", r"^Autorizar Papelería"), ("no", r"^Autorizar Papelería")]),
        ("Rechazar un viático con motivo", MODULO("Aprobaciones") + [("toca", r"^Rechazar Comida"), ("escribe", r"[Mm]otivo|[Pp]or qué", "Falta el ticket"), ("abajo", r"^Rechazar"), ("no", r"^Rechazar Comida")]),
        ("Convocar una reunión", REUNION("Revision de cartera")),
        ("Llegar a corregir la asistencia de alguien", [("toca", r"^Asistencia$"), ("toca", r"^Pablo Nieto"), ("toca", r"^Corregir"), ("ve", r"^Corregir asistencia$|^Motivo")]),
    ],
    "finanzas": [
        ("Iniciar una actividad", iniciar("Conciliar gastos")),
        ("Pedir un viático", VIATICO("Mensajeria")),
    ],
}


def hallar(patron, ultimo=False, vueltas=9):
    """Busca en lo que se ve y, si no está, baja. Con `ultimo`, el que quede más abajo en la pantalla."""
    antes = None
    for _ in range(vueltas):
        raiz = r.arbol()
        hay = [n for n in raiz.iter("node") if r.letrero(n) and re.search(patron, r.letrero(n)) and r.caja(n)[3] > r.caja(n)[1]]
        if hay:
            return max(hay, key=lambda n: r.caja(n)[1]) if ultimo else r.buscar(raiz, patron)
        ahora = r.textos(raiz)
        if ahora == antes:
            break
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
