package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule

/**
 * Lo que dice el hub «Más» (capataz, 03-12-2026): los grupos por lo que la persona viene a hacer
 * y un subtítulo de UNA línea por módulo, sin siglas ni nombres propios.
 *
 * Los grupos de [CoreExtraModule.Group] (Hoy, Recursos, Finanzas, Gobierno) vienen de la web y
 * mezclaban Cotizaciones, Proyectos, Desempeño y Aprobaciones bajo «Hoy». Aquí se reagrupa sin tocar
 * el enum compartido. Sin Android: se prueba en la JVM (`MoreHubRulesTest`).
 */
object MoreHubRules {

    /** Los grupos del hub, en el orden en que se pintan. */
    enum class Seccion(val titulo: String) {
        CLIENTES_OBRA("Clientes y obra"),
        EQUIPO("Trabajo del equipo"),
        RECURSOS("Recursos"),
        DINERO("Dinero"),
        DIRECCION("Dirección"),
    }

    fun seccionDe(modulo: CoreExtraModule): Seccion = when (modulo) {
        CoreExtraModule.COTIZACIONES, CoreExtraModule.PROYECTOS, CoreExtraModule.SERVICIOS, CoreExtraModule.OPERATIVO, CoreExtraModule.VENTAS, CoreExtraModule.DOCUMENTOS -> Seccion.CLIENTES_OBRA
        CoreExtraModule.APROBACIONES, CoreExtraModule.SUPERVISION, CoreExtraModule.KPIS_EQUIPO -> Seccion.EQUIPO
        CoreExtraModule.ALMACEN, CoreExtraModule.HERRAMIENTAS, CoreExtraModule.VEHICULOS, CoreExtraModule.REUNIONES -> Seccion.RECURSOS
        CoreExtraModule.FACTURAS, CoreExtraModule.GASTOS, CoreExtraModule.PAGOS_EMPLEADOS, CoreExtraModule.VIATICOS -> Seccion.DINERO
        CoreExtraModule.CONTROL, CoreExtraModule.USUARIOS -> Seccion.DIRECCION
    }

    /** El renglón de Clientes, que no es un [CoreExtraModule]: abre el padrón. */
    const val RESUMEN_CLIENTES = "Fichas y sucursales"

    /** Qué hace la persona en cada módulo, en una línea (≈ 38 caracteres como máximo). */
    const val MAX_CARACTERES = 38

    /** Lo que cambia el resumen según lo que la persona puede hacer ahí (las reglas viven en `PorRol`). */
    data class Rol(
        val direccion: Boolean = false,
        val operaAlmacen: Boolean = false,
        val administraHerramientas: Boolean = false,
        val daDeAltaUnidades: Boolean = false,
    )

    fun resumen(modulo: CoreExtraModule, rol: Rol = Rol()): String = when (modulo) {
        CoreExtraModule.COTIZACIONES ->
            if (rol.direccion) "Propuestas y su aprobación" else "Propuestas y seguimiento"
        CoreExtraModule.PROYECTOS -> "Fechas, equipo y presupuesto"
        CoreExtraModule.KPIS_EQUIPO -> "Cumplimiento y horas del equipo"
        CoreExtraModule.APROBACIONES -> "Lo que espera tu aprobación"
        CoreExtraModule.SUPERVISION -> "Plan del día y cierre"
        CoreExtraModule.REUNIONES -> "Agenda, minutas y llamadas"
        CoreExtraModule.ALMACEN -> when {
            rol.direccion -> "Existencias y movimientos"
            rol.operaAlmacen -> "Entradas, salidas y altas"
            else -> "Qué hay en existencia"
        }
        CoreExtraModule.HERRAMIENTAS -> when {
            rol.direccion -> "Préstamos e inventario"
            rol.administraHerramientas -> "Préstamos, entregas y altas"
            else -> "Tu kit y tus préstamos"
        }
        CoreExtraModule.VEHICULOS -> when {
            rol.direccion -> "Flotilla, costos y pendientes"
            rol.daDeAltaUnidades -> "Salidas, regresos y altas"
            else -> "Saca, regresa y carga gasolina"
        }
        CoreExtraModule.GASTOS ->
            if (rol.direccion) "Por aprobar o pagar" else "Captura y aprobación"
        CoreExtraModule.PAGOS_EMPLEADOS -> if (rol.direccion) "Pagos al personal" else "Horas y faltas de la semana"
        CoreExtraModule.FACTURAS -> "Timbra, cobra y manda el PDF"
        CoreExtraModule.VIATICOS ->
            when {
                rol.direccion -> "Aprueba y asigna viáticos"
                // La gestora deposita y revisa los de todos; su tarjeta le hablaba como a quien pide.
                rol.daDeAltaUnidades -> "Deposita y revisa tickets"
                else -> "Pide y comprueba con tu ticket"
            }
        CoreExtraModule.CONTROL -> "Estado y avisos del sistema"
        CoreExtraModule.USUARIOS -> "Cuentas, puestos y último acceso"
        CoreExtraModule.SERVICIOS -> "Tus tickets: entrada, salida y fotos"
        CoreExtraModule.OPERATIVO -> "Tareas de la oficina"
        CoreExtraModule.VENTAS -> "Tus prospectos y tu embudo"
        CoreExtraModule.DOCUMENTOS -> "Cartas, oficios e informes"
    }

    /** Los módulos agrupados en el orden del hub; los grupos sin módulos no salen. */
    fun agrupar(modulos: List<CoreExtraModule>): List<Pair<Seccion, List<CoreExtraModule>>> {
        val porSeccion = modulos.groupBy(::seccionDe)
        return Seccion.entries.mapNotNull { s -> porSeccion[s]?.takeIf { it.isNotEmpty() }?.let { s to it } }
    }
}
