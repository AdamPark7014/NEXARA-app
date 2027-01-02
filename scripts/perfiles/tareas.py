"""Las tareas del día de cada perfil, escritas una sola vez: las hacen igual la app de Android (`tareas_android.py`) y la de iPhone
(`TareasUITests.swift`, que las lee como JSON). Si una se completa en un teléfono y en el otro no, es una diferencia entre las apps.
    python tareas.py > tareas.json
"""
import json
import os
import re

# Un paso es ("toca", patrón) · ("abajo", patrón): el que esté más abajo, para el botón que repite el título de su hoja
# · ("escribe", patrón del campo, texto sin acentos) · ("si", patrón[, lo que ya se ve]): lo toca solo si está y no se ve lo otro · ("ve", patrón) · ("no", patrón).
MODULO = lambda nombre: [("toca", r"^M[oó]dulos$"), ("toca", rf"^{nombre}$")]
# Centro de control: el resumen, las reglas y los parámetros de la empresa, cada uno en su pestaña.
CONTROL = lambda pestana: MODULO("Centro de control") + [("toca", rf"^{pestana}$")]
INICIAR = [("toca", r"^Actividades(,|$)"), ("toca", r"{}"), ("toca", r"^Iniciar( actividad)?$"), ("si", r"^(Iniciar|Sí, iniciar|Continuar)$"), ("ve", r"En curso|Pausar|[Ff]oto de inicio|[Ff]oto de entrada")]


def iniciar(titulo):
    return [(k, p.format(titulo)) for k, p in INICIAR]


# Todo viático y todo vehículo va ligado a una actividad que ya existe (Adam, 28-12-2026).
LIGAR = [("toca", r"^Elige la actividad"), ("toca", r"^Configurar el grabador")]
# Al pedir, la que trae corriendo ya viene puesta; si no trae ninguna, se busca.
LIGAR_AL_PEDIR = [("espera", "3"), ("si", r"^Elige la actividad"), ("espera", "3"), ("otra", r"^¿A qué actividad\?$", "toca", r"^(Configurar el grabador|Revisar el enlace|Lámina de accesos|Levantamiento del Plantel|Conciliar gastos)")]
VIATICO = lambda motivo: MODULO("Viáticos") + [
    ("abajo", r"^Pedir viático$"), ("escribe", r"^¿Cuánto\?$", "120"),
    # En el orden de la hoja: «Motivo» va arriba y el robot solo baja, no regresa.
    ("escribe", r"^Motivo$", motivo), *LIGAR_AL_PEDIR, ("toca", r"^Comidas$"), ("abajo", r"^Pedir viático$"), ("no", r"^¿Cuánto\?$"), ("ve", motivo)]
# Asignar sin que lo pidan: el «+» abre el menú o, con una sola opción, directo el formulario.
ASIGNAR_VEHICULO = MODULO("Vehículos") + [
    ("toca", r"^(Agregar|Asignar vehículo)$"), ("si", r"^Asignar vehículo$", r"^Elige a la persona"), ("toca", r"^Elige a la persona"), ("toca", r"^Marco Ruiz"), ("no", r"^¿A quién\?$"),
    ("toca", r"^Elige el vehículo"), ("toca", r"^Toyota"), ("no", r"^¿Qué vehículo\?$"), *LIGAR, ("abajo", r"^Asignar$"), ("no", r"^A quién$"), ("ve", r"Marco Ruiz · (sale|regresa)")]
ASIGNAR_HERRAMIENTA = MODULO("Herramientas") + [
    ("toca", r"^Asignar herramienta$"), ("toca", r"^Elige a la persona"), ("toca", r"^Marco Ruiz"), ("no", r"^¿A quién\?$"),
    ("toca", r"^Elige la herramienta"), ("escribe", r"^Nombre, modelo o serie$", "Taladro"), ("toca", r"^Taladro"), ("toca", r"^Listo$"),
    ("toca", r"^Operativo$"), ("abajo", r"^Asignar$"), ("no", r"^Qué vas a hacer con ella$"), ("ve", r"^Marco Ruiz · DCD771")]
ASIGNAR_VIATICO = MODULO("Viáticos") + [
    ("abajo", r"^Asignar viático$"), ("toca", r"^Marco Ruiz"), ("toca", r"^Seguir con 1 persona$"), *LIGAR,
    ("escribe", r"^¿Cuánto\?$", "150"), ("abajo", r"^Asignar$"), ("no", r"^Cancelar$")]
# El aviso se va a los segundos: aquí y en el viático cuenta que la hoja se cerró. En el tablero se entra a la persona y de ahí a su actividad. La persona y el trabajo ya vienen puestos, así que solo se dice qué y cuánto.
ASIGNAR_EN_ACTIVIDAD = lambda titulo: [
    ("toca", r"^Actividades(,|$)"), ("si", r"^Ver \d+ más$"), ("toca", titulo), ("toca", r"^Abrir actividad$"), ("toca", r"^Asignar material$"), ("toca", r"^Elige el material"),
    ("escribe", r"^Nombre o código$", "Cable"), ("toca", r"^Cable UTP"), ("toca", r"^Listo$"), ("escribe", r"^Cantidad", "15"),
    ("abajo", r"^Asignar$"), ("no", r"^Cancelar$"), ("ve", titulo)]
MATERIAL_DE = lambda persona: MODULO("Almacén") + [("toca", r"^Material para el personal"), ("ve", persona)]
# Usuarios: el perfil se pide con una frase y el formulario queda lleno.
PERFIL = MODULO("Usuarios") + [
    ("toca", r"^Dar de alta$"), ("escribe", r"^Qué perfil necesitas$", "Un arquitecto sin camaras"), ("toca", r"^Llenar formulario$"), ("ve", r"^¿Le cambiamos algo")]
REUNION = lambda titulo: MODULO("Reuniones") + [
    ("toca", r"^Nueva reunión$"), ("toca", r"^Extraordinaria$"), ("escribe", r"^Título", titulo),
    ("toca", r"^Elegir personas"), ("toca", r"^Marco Ruiz"), ("toca", r"^Listo \(1\)$"), ("abajo", r"^Convocar$"), ("ve", titulo)]
# Quien compra trae sus pedidos, las órdenes y los proveedores juntos en «Compras»; quien solo pide, «Pedir compra» a la vista.
COMPRA = lambda que: MODULO("Almacén") + [
    ("si", r"^Compras(,|$)", r"^Pedir compra$"), ("toca", r"^Pedir compra$"), ("escribe", r"^¿Para qué es\?$", f"{que} de obra"), ("escribe", r"^Material$", que), ("abajo", r"^Mandar pedido$"), ("no", r"^Mandar pedido$"), ("ve", r"enviado|Mis pedidos")]

# La cámara del teléfono (la de Android, no de la app): dispara y acepta. Con `boton`, primero la abre.
FOTO = lambda boton: ([("toca", boton)] if boton else []) + [("no", r"^Abriendo cámara"), ("toca", r"^(Obturador|Shutter|Tomar foto|Capturar)$"), ("si", r"^(Listo|Done|Aceptar|OK|Usar esta foto|Enviar esta foto)$")]

# Sigue a una tarea que usó la cámara: en el simulador de iPhone, que no tiene, no se puede llegar.
CON_CAMARA = ("si", r"^Obturador$")

TAREAS = {
    "qa.campo": [
        ("Iniciar una actividad", iniciar("Configurar el grabador")),
        ("Pedir un viático", VIATICO("Agua para la cuadrilla")),
        ("Pedir una herramienta", MODULO("Herramientas") + [
            ("toca", r"^Pedir herramienta$"), ("toca", r"^Elige la herramienta"), ("escribe", r"^Nombre, modelo o serie$", "Taladro"), ("toca", r"^Taladro"), ("si", r"^Operativo$"),
            ("escribe", r"^(Qué vas a hacer con ella|Nota \(opcional\))$", "Fijar canaleta"), ("abajo", r"^Enviar solicitud$"), ("no", r"^(Qué vas a hacer con ella|Nota \(opcional\))$"), ("ve", r"Taladro")]),
        ("Cancelar un vehículo pedido", MODULO("Vehículos") + [("toca", r"^Cancelar solicitud$"), ("si", r"^(Sí, cancelar|Cancelar la solicitud|Cancelar solicitud)$"), ("no", r"^En espera de la gestora")]),
        ("Pedir un permiso", [("toca", r"^Asistencia$"), ("toca", r"^Pedir permiso o vacaciones$"), ("toca", r"^Pedir días o permiso$"), ("ve", r"^Motivo")]),
        ("Subir la evidencia de una actividad", [("toca", r"^Actividades(,|$)"), ("toca", r"^En curso|Configurar el grabador"), ("toca", r"^Evidencias$"), *FOTO(r"^Tomar foto de entrada$"), ("ve", r"^Tomar foto · 0 de 2$"), *FOTO(r"^Tomar foto · 0 de 2$"),
            # La cámara sigue abierta hasta completar las dos; con la última la app avanza sola (`tomarEnRafaga`), sin tocar «Siguiente paso».
            *FOTO(None), ("si", r"^Siguiente paso"), ("ve", r"^Qué se configuró")]),
        ("Mandar la actividad a revisión", [CON_CAMARA, ("toca", r"^Actividades(,|$)"), ("toca", r"^En curso|Configurar el grabador"), ("toca", r"^Evidencias$"), ("escribe", r"^Qué se configuró", "Grabador listo con ocho canales"),
            *FOTO(r"^Tomar foto de salida$"), ("ve", r"enviadas? a revisión"), ("no", r"^En curso$")]),
        ("Cerrar la jornada y reabrirla", [("toca", r"^Inicio$"), ("toca", r"^Terminar jornada$"), ("toca", r"^(Tomar foto|Salir sin terminarla)$"), *FOTO(None), ("si", r"^(Usar esta foto|Enviar|Registrar salida)"), ("toca", r"Deshacer"), ("si", r"^(Sí, )?[Dd]eshacer"), ("ve", r"En jornada")]),
        # Su Inicio dice lo que pidió y nadie ha decidido; de la lista, cada cosa abre su módulo en la pestaña donde se ve.
        ("Ver lo que falta que le autoricen", [("toca", r"^Inicio$"), ("toca", r"^Falta que te autoricen"), ("toca", r"^Material de almacén"), ("ve", r"Para el acceso")]),
    ],
    "qa.soporte": [
        ("Pedir un viático", VIATICO("Pasaje a la bodega")),
        ("Llegar a comprobar un viático", MODULO("Viáticos") + [("toca", r"^Taxi con equipo"), ("toca", r"^(Comprobar|Subir ticket)"), ("ve", r"^Escanear ticket")]),
        ("Asignarse una actividad", [("toca", r"^Actividades(,|$)"), ("toca", r"^Asignarme una actividad$"), ("toca", r"^Operativo$"), ("ve", r"Crear mi actividad|¿Q[Uu]")]),
    ],
    "qa.diseno": [
        ("Iniciar una actividad", iniciar("Lámina de accesos")),
        ("Pedir un viático", VIATICO("Impresion de planos")),
    ],
    "operaciones": [
        ("Iniciar una actividad", iniciar("Revisar material")),
        ("Aprobar un viático", MODULO("Aprobaciones") + [("toca", r"^Aprobar Gasolina"), ("no", r"^(Aprobar|Deshacer) Gasolina")]),
        ("Aprobar una evidencia", MODULO("Aprobaciones") + [("toca", r"^(AN-0001 · )?Instalar 4 cámaras"), ("toca", r"^Aprobar"), ("abajo", r"^Aprobar$"), ("no", r"^Nota \(opcional\)"), ("ve", r"^Terminada$|todo aprobado"), ("no", r"^En revisión$")]),
        ("Agregar al plan de mañana", MODULO("Supervisión") + [("toca", r"^Agregar al plan$|^Agregar$"), ("toca", r"^¿Quién lo hace\?$"), ("toca", r"^Marco Ruiz"), ("escribe", r"^¿Qué va a hacer\?$", "Probar enlaces"), ("toca", r"^Interna$"), ("abajo", r"^Agregar$"), ("no", r"^¿Qué va a hacer"), ("ve", r"Probar enlaces")]),
        ("Dar de alta un cliente final", MODULO("Comercial") + [("toca", r"^Nuevo cliente final$"), ("escribe", r"^Nombre o razón social$", "Taller Roble"), ("abajo", r"^Guardar$"), ("no", r"^Nombre o razón social$"), ("ve", r"Taller Roble")]),
        ("Pedir una compra", COMPRA("Canaleta")),
        ("Abrir un proyecto", MODULO("Proyectos") + [("toca", r"^Nuevo proyecto$|^Nuevo$"), ("toca", r"^Elige el cliente$"), ("toca", r"^Colegio Montebello"), ("toca", r"^Tipo de proyecto: "), ("toca", r"^Redes y WiFi$"), ("escribe", r"^Nombre del proyecto$", "Red del auditorio"),
            ("toca", r"^Empieza"), ("toca", r"^Aceptar$"), ("toca", r"^Termina"), ("toca", r"^Aceptar$"), ("abajo", r"^Quién lo lleva"), ("toca", r"^Marco Ruiz"), ("abajo", r"^Crear proyecto$"), ("no", r"^Crear proyecto$"), ("ve", r"Red del auditorio")]),
        ("Convocar una reunión", REUNION("Cierre de obra")),
        ("Dar de alta un cliente de servicio", MODULO("Servicios") + [("toca", r"^Clientes$"), ("toca", r"^Nuevo cliente$"), ("escribe", r"^Nombre del cliente$", "Hotel Mirador"), ("abajo", r"^(Guardar|Crear|Dar de alta)"), ("no", r"^Nombre del cliente"), ("ve", r"Hotel Mirador")]),
        ("Levantar un ticket", MODULO("Servicios") + [("toca", r"^Clientes$"), ("toca", r"^Hotel Mirador"), ("toca", r"^Tickets"), ("toca", r"^Nuevo ticket$"), ("escribe", r"^Qué pasa$", "No graba la camara 3"), ("abajo", r"^Levantar ticket$"), ("no", r"^Levantar ticket$"), ("ve", r"No graba la camara 3")]),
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
        ("Asignar un vehículo", ASIGNAR_VEHICULO),
        ("Aprobar un vehículo", MODULO("Aprobaciones") + [("toca", r"^Aprobar Chevrolet"), ("no", r"^(Aprobar|Deshacer) Chevrolet")]),
        ("Dar de alta una unidad", MODULO("Vehículos") + [("toca", r"^Agregar$"), ("toca", r"^Dar de alta unidad$"), ("escribe", r"^Nombre", "Ford Ranger gris"), ("escribe", r"^Placas", "TRX-10-22"), ("abajo", r"^(Guardar|Dar de alta)"), ("no", r"^Placas"), ("ve", r"Ford Ranger")]),
    ],
    "tere.garcia": [
        ("Aprobar un permiso", MODULO("Aprobaciones") + [("toca", r"^Aprobar Permiso"), ("no", r"^(Aprobar|Deshacer) Permiso")]),
        ("Rechazar vacaciones con motivo", MODULO("Aprobaciones") + [("toca", r"^Vacaciones"), ("toca", r"^Rechazar Vacaciones"), ("escribe", r"[Mm]otivo|[Pp]or qué", "Se cruza con la obra"), ("abajo", r"^Rechazar"), ("no", r"^Vacaciones")]),
        ("Convocar una reunión", REUNION("Induccion")),
        ("Registrar una incidencia", MODULO("Usuarios") + [("toca", r"^Incidencias$"), ("toca", r"^Registrar$"), ("toca", r"^Persona[:,] "), ("toca", r"^Pablo Nieto"), ("escribe", r"^Concepto$", "Llego tarde al sitio"), ("abajo", r"^Registrar$"), ("no", r"^Concepto$"), ("ve", r"Llego tarde al sitio")]),
        # Sin acentos: el teclado de pruebas no los escribe. Sin llave de IA contesta la regla de respaldo.
        ("Pedir un perfil a la IA", PERFIL),
        ("Dar de alta a una persona", PERFIL + [
            # El correo primero: con el teclado arriba, el campo de abajo queda tapado.
            ("escribe", r"^Correo$", "raul.peralta@example.test"), ("escribe", r"^Nombre completo$", "Raul Peralta"), ("ve", r"No verá: Diseños de cámaras"), ("abajo", r"^Crear cuenta$"), ("no", r"^Correo$"), ("ve", r"raul.peralta@example.test")]),
        # Al final, para no cambiarle a las demás la falla que les toca en `fallas.py` (va por su lugar en la lista). Desde Inicio: la
        # cifra abre la lista del equipo en Asistencia, que además dice cuántos comen o ya salieron (Inicio no).
        ("Ver quién llegó hoy", [("toca", r"^Inicio(,|$)"), ("toca", r"^Con entrada, \d+"), ("ve", r"^(En comida|Ya salieron), \d+")]),
    ],
    "administracion.ventas": [
        ("Aprobar una herramienta", MODULO("Aprobaciones") + [("toca", r"^Aprobar Escalera"), ("no", r"^(Aprobar|Deshacer) Escalera")]),
        ("Llegar a registrar una salida sin leer etiqueta", MODULO("Almacén") + [("toca", r"^Salida$"), ("ve", r"^¿Qué sale\?$"), ("toca", r"^Conector RJ45"), ("ve", r"^Registrar movimiento$")]),
    ],
    "daniela.hernandez": [
        ("Iniciar una cotización asignada", iniciar("Cotizar accesos")),
        ("Dar de alta un cliente final", MODULO("Comercial") + [("toca", r"^Nuevo cliente final$"), ("escribe", r"^Nombre o razón social$", "Papeleria Sol"), ("abajo", r"^Guardar$"), ("no", r"^Nombre o razón social$"), ("ve", r"Papeleria Sol")]),
        ("Pedir una compra", COMPRA("Patch cord")),
        # Pedía elegir el cliente aunque la cotización ya lo trajera, con «Enviar» apagado. Solo llega: no manda el correo. En Android el cliente se ve en la ficha y el botón dice «Elegir…» si falta; en iPhone va en la hoja.
        ("Llegar a enviar una cotización", MODULO("Cotizaciones") + [("toca", r"^Colegio Montebello"), ("toca", r"^Enviar por correo$"), ("no", r"^Elegir|, Elegir"), ("ve", r"^Enviar$")]),
        ("Empezar una cotización", MODULO("Cotizaciones") + [("toca", r"^Nueva cotización$|^Nueva$"), ("escribe", r"^Qué y para quién$", "Camaras para bodega"), ("abajo", r"^Empezar a cotizar$"), ("ve", r"Partidas|Cliente|Concepto")]),
        ("Guardar una factura en borrador", MODULO("Facturación") + [("toca", r"^Nueva factura$|^Nueva$"), ("escribe", r"^Razón social del cliente$", "Taller Roble"), ("toca", r"^Agregar concepto$"), ("ve", r"Descripción|Concepto")]),
    ],
    "gerencia": [
        # Ventas es de quien vende: dirección, el puesto de ventas o quien tenga «También vende».
        ("Registrar un prospecto", MODULO("Ventas") + [("toca", r"^Nuevo prospecto$"), ("escribe", r"^Nombre de la persona$", "Laura Campos"), ("escribe", r"^Empresa$", "Clinica Alba"), ("escribe", r"^Teléfono$", "2225550101"), ("abajo", r"^(Guardar|Registrar|Crear|Agregar)"), ("no", r"^Empresa$"), ("ve", r"Laura Campos|Clinica Alba")]),
        ("Asignar un vehículo", ASIGNAR_VEHICULO + [("ve", r"Apartada para Marco Ruiz")]),
        ("Asignar una herramienta", ASIGNAR_HERRAMIENTA),
        ("Asignar un viático", ASIGNAR_VIATICO),
        ("Asignar material desde la actividad", ASIGNAR_EN_ACTIVIDAD(r"(^|· )Levantamiento del Plantel")),
        ("Ver en Almacén el material asignado", MATERIAL_DE(r"^Jorge Luna")),
        ("Rechazar una compra con motivo", MODULO("Aprobaciones") + [("toca", r"^REQ-"), ("toca", r"^Rechazar REQ-"), ("escribe", r"[Mm]otivo|[Pp]or qué", "Ya hay en bodega"), ("abajo", r"^Rechazar"), ("no", r"^REQ-")]),
        ("Aprobar un gasto", MODULO("Aprobaciones") + [("toca", r"^Aprobar Papelería"), ("no", r"^(Aprobar|Deshacer) Papelería")]),
        ("Rechazar un viático con motivo", MODULO("Aprobaciones") + [("toca", r"^Comida"), ("toca", r"^Rechazar Comida"), ("escribe", r"[Mm]otivo|[Pp]or qué", "Falta el ticket"), ("abajo", r"^Rechazar"), ("no", r"^Comida")]),
        ("Convocar una reunión", REUNION("Revision de cartera")),
        ("Ver las reglas de la empresa", CONTROL("Reglas") + [("ve", r"^Activas$")]),
        ("Apagar una regla", CONTROL("Reglas") + [("toca", r"^Mirar las evidencias"), ("toca", r"^Apagada$"), ("ve", r"^Qué cambia$"), ("abajo", r"^Apagar$"), ("no", r"^Posición$"), ("ve", r"^Mirar las evidencias")]),
        ("Llegar a cambiar un parámetro", CONTROL("Empresa") + [("toca", r"^Tolerancia de entrada"), ("ve", r"^Sigue igual que antes$")]),
        ("Prender las llamadas", CONTROL("Empresa") + [("toca", r"^Llamar desde Nexara"), ("toca", r"^Apagado$"), ("abajo", r"^Guardar$"), ("no", r"^Cancelar$"), ("ve", r"^Llamar desde Nexara")]),
        ("Llegar a cambiar a quién le suena un área", CONTROL("Empresa") + [("ve", r"^Segundos que suena"), ("abajo", r"^Clientes y cotizaciones"), ("ve", r"^Suenan primero$"), ("ve", r"^Sigue igual que antes$")]),
        ("Llegar a cambiar quién firma", CONTROL("Empresa") + [("toca", r"^Vehículos"), ("ve", r"^Paso 1$")]),
        ("Llegar a corregir la asistencia de alguien", [("toca", r"^Asistencia$"), ("ve", r"[Cc]on entrada"), ("si", r"^Ver los \d+"), ("toca", r"^Pablo Nieto"), ("toca", r"^Corregir"), ("ve", r"^Corregir asistencia$|^Motivo")]),
        ("Abrir la lista para dar entrada", MODULO("Almacén") + [("toca", r"^Entrada$"), ("ve", r"^¿Qué entra\?$"), ("ve", r"^Conector RJ45")]),
    ],
    "finanzas": [
        ("Iniciar una actividad", iniciar("Conciliar gastos")),
        ("Pedir un viático", VIATICO("Mensajeria")),
    ],
}


def repetidas(lista, cual, veces):
    """Solo las tareas cuyo nombre casa con `cual`, `veces` seguidas y con un nombre distinto cada una: para dar con lo que falla de vez en cuando."""
    salida = []
    for n in range(veces):
        for nombre, pasos in lista:
            if not re.search(cual, nombre):
                continue
            texto = next((p[2] for p in pasos if p[0] == "escribe"), None)
            # Lo que se escribe para buscar algo que ya existe («Cable») no se cambia: no lo encontraría.
            if texto and any(p[0] == "toca" and texto in p[1] for p in pasos):
                texto = None
            otro = f"{texto} {chr(65 + n // 26)} {chr(65 + n % 26)}"
            salida.append((f"{nombre} {n + 1}", [tuple(x.replace(texto, otro) if texto else x for x in p) for p in pasos]))
    return salida


if __name__ == "__main__":
    cual, veces = os.environ.get("TAREA", ""), int(os.environ.get("VECES") or 1)
    print(json.dumps({cuenta: [{"nombre": n, "pasos": [list(p) for p in pasos]} for n, pasos in (repetidas(lista, cual, veces) if cual else lista)]
                      for cuenta, lista in TAREAS.items()}, ensure_ascii=False))
