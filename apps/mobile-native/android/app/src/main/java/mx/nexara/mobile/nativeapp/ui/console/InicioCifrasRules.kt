package mx.nexara.mobile.nativeapp.ui.console

import mx.nexara.mobile.nativeapp.data.api.OperativoResumenDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoResumenDto
import mx.nexara.mobile.nativeapp.data.api.ServiciosPanelDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardOpenActivityDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardResponseDto
import mx.nexara.mobile.nativeapp.ui.console.activities.EquipoEstado
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules

/**
 * Cifras del Inicio de cuadros, igual que la web (`apps/web/lib/inicio-cifras.ts`, fila 1.3 de la maqueta aprobada el
 * 16-12-2026): cada cuadro grande trae tres números, contados de las mismas llamadas que ya usa cada módulo. Sin datos
 * no hay número (`null`): nunca un cero falso.
 */
object InicioCifrasRules {

    data class Proyectos(val enObra: Int, val porCerrar: Int, val enRiesgo: Int, val programados: Int, val sinFecha: Int = 0)
    /** `trasladosInternos`: traslados sin proyecto ni cliente (Adam, 18-12-2026: el de un proyecto va en Proyectos). */
    data class Operativo(val actividades: Int, val vanTarde: Int, val porTipo: Map<String, Int>, val trasladosInternos: Int = 0)
    data class Servicios(val clientes: Int, val ticketsAbiertos: Int, val anteriores: Int)
    data class Asistencia(val presentes: Int, val total: Int, val tarde: Int = 0) {
        /** «con entrada» · «con entrada · 8 tarde». */
        val etiqueta: String get() = if (tarde > 0) "con entrada · $tarde tarde" else "con entrada"
    }

    /** El resumen del módulo Operativo (`operativo/resumen`): tareas abiertas y lo de Comercial. */
    data class Resumen(val tareasAbiertas: Int?, val clientesFinales: Int, val ventasAbiertas: Int, val prospectos: Int)

    fun deResumen(r: OperativoResumenDto?): Resumen? = r?.let {
        Resumen(it.tareasAbiertas, it.clientesFinales ?: 0, it.comercialAbiertas ?: 0, it.prospectos ?: 0)
    }

    enum class Tono { NORMAL, ALERTA, PELIGRO }
    data class Cifra(val valor: Int, val etiqueta: String, val tono: Tono = Tono.NORMAL)

    fun deProyectos(filas: List<ProyectoResumenDto>?): Proyectos? {
        if (filas == null) return null
        val activos = filas.filter { it.status == "ACTIVE" }
        return Proyectos(
            enObra = activos.size,
            porCerrar = activos.count { (it.resumen?.avance?.porcentaje ?: 0) >= 90 },
            enRiesgo = activos.count { it.resumen?.enRiesgo == true || it.resumen?.salud == "RETRASADO" || it.resumen?.salud == "EN_RIESGO" },
            programados = filas.count { it.status == "PLANNED" },
            // A quien ve la ficha completa le llega INCOMPLETO en vez de SIN_PLAN: es la misma obra sin fecha.
            sinFecha = activos.count { it.resumen?.salud == "SIN_PLAN" || (it.resumen?.salud == "INCOMPLETO" && it.endDate.isNullOrBlank()) },
        )
    }

    private val INTERNAS = setOf("TAREA", "TRASLADO")

    fun deOperativo(pizarra: TeamBoardResponseDto?): Operativo? {
        if (pizarra == null) return null
        val unicas = LinkedHashMap<Long, TeamBoardOpenActivityDto>()
        pizarra.users.orEmpty().forEach { u ->
            u.openActivities.orEmpty().forEach { a -> if (a.id !in unicas) unicas[a.id] = a }
        }
        val porTipo = linkedMapOf("PROYECTO" to 0, "SERVICIO" to 0, "TRASLADO" to 0, "TAREA" to 0)
        var trasladosInternos = 0
        var tarde = 0
        unicas.values.forEach { a ->
            val tipo = EquipoEstado.deQueEs(a)?.takeIf { it in porTipo } ?: "TAREA"
            porTipo[tipo] = porTipo.getValue(tipo) + 1
            val interna = (a.vertiente ?: "OPERATIVO") == "OPERATIVO" && tipo in INTERNAS
            if (tipo == "TRASLADO" && interna) trasladosInternos += 1
            // Lo atrasado de un proyecto, un servicio o una venta se ve en su área: aquí mandaba a una lista donde no estaba.
            if (interna && EquipoEstado.deQueEs(a) != "COMERCIAL" && a.atrasada == true) tarde += 1
        }
        return Operativo(unicas.size, tarde, porTipo, trasladosInternos)
    }

    fun deServicios(panel: ServiciosPanelDto?): Servicios? {
        if (panel == null) return null
        val clientes = panel.clientes.orEmpty()
        return Servicios(clientes.size, clientes.sumOf { it.abiertos ?: 0 }, panel.archivados ?: 0)
    }

    /** Las entradas de hoy del equipo, las mismas personas que Asistencia (sin contarse uno mismo); sin equipo no hay dato. */
    fun deAsistencia(entradas: List<String?>, tarde: Int = 0): Asistencia? =
        if (entradas.isEmpty()) null else Asistencia(entradas.count { !it.isNullOrBlank() }, entradas.size, tarde)

    /** Lo propio en el saludo: «Registrar tu entrada», «05:25 tu entrada» o «05:25 a 14:00 tu jornada». Las horas ya vienen cortas. */
    fun deMiJornada(entrada: String?, salida: String?, abierta: Boolean): Pair<String, String> = when {
        // Abierta y sin entrada de hoy: es la de otro día.
        abierta && entrada == null -> "Cerrar" to "tu jornada de otro día"
        entrada == null -> "Registrar" to "tu entrada"
        abierta || salida == null -> entrada to "tu entrada"
        else -> "$entrada a $salida" to "tu jornada"
    }

    /** Las tres cifras de un cuadro grande, con las mismas etiquetas y tonos que la web; `null` sin datos. */
    fun cifrasDe(v: ModulosRules.Vertiente, p: Proyectos?, s: Servicios?, o: Operativo?, r: Resumen? = null): List<Cifra>? = when (v) {
        ModulosRules.Vertiente.PROYECTOS -> p?.let {
            listOf(
                Cifra(it.enObra, "en obra"),
                Cifra(it.porCerrar, "por cerrar"),
                // Sin fechas no se sabe si va en riesgo: «0 en riesgo» sonaba a que todo iba bien.
                if (it.enRiesgo == 0 && it.sinFecha > 0) Cifra(it.sinFecha, "sin fecha", Tono.ALERTA)
                else Cifra(it.enRiesgo, "en riesgo", if (it.enRiesgo > 0) Tono.PELIGRO else Tono.NORMAL),
            )
        }
        ModulosRules.Vertiente.SERVICIOS -> s?.let {
            listOf(Cifra(it.clientes, "clientes"), Cifra(it.ticketsAbiertos, "tickets abiertos"), Cifra(it.anteriores, "anteriores"))
        }
        // Como la web desde el 18-12: lo interno cuenta tareas y traslados, no todas las actividades del equipo.
        // Sin el conteo del módulo no hay número: el de la pizarra es otro y decía «9 tareas» sobre una lista vacía.
        ModulosRules.Vertiente.OPERATIVO -> o?.takeIf { r != null }?.let {
            val tareas = r?.tareasAbiertas ?: it.porTipo["TAREA"] ?: 0
            listOf(
                Cifra(tareas, if (tareas == 1) "tarea" else "tareas"),
                Cifra(it.trasladosInternos, if (it.trasladosInternos == 1) "traslado" else "traslados"),
                Cifra(it.vanTarde, if (it.vanTarde == 1) "va tarde" else "van tarde", if (it.vanTarde > 0) Tono.PELIGRO else Tono.NORMAL),
            )
        }
        ModulosRules.Vertiente.COMERCIAL -> r?.let {
            listOf(Cifra(it.clientesFinales, "clientes finales"), Cifra(it.ventasAbiertas, "ventas abiertas"), Cifra(it.prospectos, "prospectos"))
        }
    }

    /** La cifra grande de una tarjeta de área en Módulos (maqueta v4, igual que iOS): la primera que no vale cero. */
    fun principal(cifras: List<Cifra>?): Cifra? = cifras?.firstOrNull { it.valor > 0 }

    /** La frase bajo el saludo; vacía mientras no se sabe. Solo habla de decisiones: «Todo va en orden» salía con trabajo sin empezar. */
    fun fraseDelDia(decidir: Int?): String = when (decidir) {
        null -> ""
        0 -> "Nada por aprobar."
        1 -> "Una decisión te espera."
        else -> "$decidir decisiones te esperan."
    }
}
