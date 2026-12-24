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
            if (rol.direccion) "Revisa, aprueba y abre el PDF" else "Folio, PDF y envío"
        CoreExtraModule.PROYECTOS -> "Fechas, avance y equipo"
        CoreExtraModule.KPIS_EQUIPO -> "Contra lo planeado, por semana o mes"
        CoreExtraModule.APROBACIONES -> "Esperan tu aprobación"
        CoreExtraModule.SUPERVISION -> "Plan de mañana y cierre del día"
        CoreExtraModule.REUNIONES -> "Actas y acuerdos que te tocan"
        CoreExtraModule.ALMACEN -> when {
            rol.direccion -> "Existencias y bajo mínimo"
            rol.operaAlmacen -> "Escanea y registra movimientos"
            else -> "Qué hay y qué se está acabando"
        }
        CoreExtraModule.HERRAMIENTAS -> when {
            rol.direccion -> "Préstamos e inventario"
            rol.administraHerramientas -> "Aprueba, entrega y recibe"
            else -> "Pide, revisa tu kit y reporta"
        }
        CoreExtraModule.VEHICULOS -> when {
            rol.direccion -> "Flotilla, costos y solicitudes"
            rol.daDeAltaUnidades -> "Saca, regresa y da de alta"
            else -> "Saca, regresa y carga gasolina"
        }
        CoreExtraModule.GASTOS ->
            if (rol.direccion) "Por aprobar y por pagar" else "Captura y aprobación"
        CoreExtraModule.PAGOS_EMPLEADOS -> "Pagos al personal"
        CoreExtraModule.FACTURAS -> "Timbra, cobra y manda el PDF"
        CoreExtraModule.VIATICOS ->
            if (rol.direccion) "Aprueba y asigna viáticos" else "Pide y comprueba tus viáticos"
        CoreExtraModule.CONTROL -> "Lo que espera tu aprobación"
        CoreExtraModule.USUARIOS -> "Cuentas, puestos y último acceso"
        CoreExtraModule.SERVICIOS -> "Tus tickets: entrada, salida y fotos"
        CoreExtraModule.OPERATIVO -> "Tareas de oficina y clientes finales"
        CoreExtraModule.VENTAS -> "Tus prospectos y tu embudo"
        CoreExtraModule.DOCUMENTOS -> "Cartas, oficios e informes"
    }

    /** Los módulos agrupados en el orden del hub; los grupos sin módulos no salen. */
    fun agrupar(modulos: List<CoreExtraModule>): List<Pair<Seccion, List<CoreExtraModule>>> {
        val porSeccion = modulos.groupBy(::seccionDe)
        return Seccion.entries.mapNotNull { s -> porSeccion[s]?.takeIf { it.isNotEmpty() }?.let { s to it } }
    }
}
