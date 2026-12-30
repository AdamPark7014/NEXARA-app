package mx.nexara.mobile.nativeapp.ui.console.viaticos

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.roundToLong
import mx.nexara.mobile.nativeapp.data.api.ViaticoDto

/**
 * Lo que se lee de una lista de viáticos, sin Android (`ViaticosBandejaRulesTest`): en qué va su comprobación, la búsqueda y las
 * cifras del mes. Espejo de `apps/web/lib/viaticos-bandeja.ts`; el orden de los pasos vive en `PasosViaticosRules`.
 */
object ViaticosBandejaRules {
    private val MEXICO: ZoneId = ZoneId.of("America/Mexico_City")
    private val MESES = listOf("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre")

    /**
     * En qué va: lo dicen los tickets (`liquidacion.comprobacion`). La foto suelta solo cuenta con una API vieja: mirar solo
     * esa foto dejaba «Falta comprobar» con los tickets ya aprobados (22-12-2026).
     */
    fun comprobacion(v: ViaticoDto): String =
        v.liquidacion?.comprobacion ?: if (v.ticketEvidenciaUrl.isNullOrBlank()) "FALTA" else "COMPLETA"

    /** La API pone ahí la foto del primer ticket aprobado para las versiones de antes. */
    fun esFotoDeTicket(url: String): Boolean = url.contains("/viatico-tickets/")

    private fun dia(iso: String?): LocalDate? = iso?.let {
        runCatching { Instant.parse(it).atZone(MEXICO).toLocalDate() }.getOrNull()
            ?: runCatching { LocalDate.parse(it.take(10)) }.getOrNull()
    }

    /** Lo apunta solo el traslado: categoría TRANSPORTE y motivo «Pasaje de …». */
    fun esPasajeDeTraslado(v: ViaticoDto): Boolean =
        v.categoria == "TRANSPORTE" && v.motivo?.trimStart()?.startsWith("pasaje de ", ignoreCase = true) == true

    /**
     * Lo que se busca en cada viático (lo mismo que dice su tarjeta): quién lo pide, el motivo, la categoría con su nombre, el estado, el
     * proyecto, el vehículo o la actividad, y el monto («1200» encuentra $1,200.00).
     */
    fun camposBusqueda(v: ViaticoDto): List<String?> = listOf(
        v.usuario?.nombre,
        v.motivo,
        etiquetaCategoria(v.categoria),
        v.estatus,
        v.cargo?.nombre,
        v.project?.name,
        v.vehicle?.nombre,
        v.vehicle?.placas,
        v.actividad?.anNumber,
        v.montoVigente().takeIf { it > 0 }?.let { m -> "%.0f %.2f".format(java.util.Locale.US, m, m) },
    )

    /** La búsqueda se suma al filtro de pastillas; sin consulta, la misma lista. */
    fun buscar(lista: List<ViaticoDto>, consulta: String): List<ViaticoDto> =
        mx.nexara.mobile.nativeapp.ui.console.util.BuscarRules.filtrar(lista, consulta, ::camposBusqueda)

    data class Cifras(val comprobadoMes: Double, val mes: String, val pasajesHoy: Double, val trasladosHoy: Int)

    /** Lo comprobado en el mes y los pasajes de los traslados de hoy; lo demás lo dicen los pasos (`PasosViaticosRules`). */
    fun cifras(lista: List<ViaticoDto>, hoy: LocalDate): Cifras {
        // La API no manda cuándo se comprobó: el mes se lee de la solicitud, como en la web.
        val comprobadoMes = lista
            .filter { it.estatus != "Rechazado" && comprobacion(it) == "COMPLETA" && dia(it.fechaSolicitud)?.let { d -> d.year == hoy.year && d.month == hoy.month } == true }
            .sumOf { (it.montoComprobado?.takeIf { m -> m != 0.0 }) ?: it.montoSolicitado ?: 0.0 }
        val pasajes = lista.filter { esPasajeDeTraslado(it) && it.estatus != "Rechazado" && dia(it.fechaSolicitud) == hoy }
        return Cifras(
            comprobadoMes = comprobadoMes,
            mes = MESES[hoy.monthValue - 1],
            pasajesHoy = (pasajes.sumOf { it.montoSolicitado ?: 0.0 } * 100).roundToLong() / 100.0,
            trasladosHoy = pasajes.size,
        )
    }
}

/**
 * La cadena de un viático (maqueta, tanda 4; 21-12-2026): lo pidió → project manager → dirección → depósito →
 * comprobación. Con la primera firma ya va en dirección aunque el estatus siga en «Pendiente». Del estatus que ya manda la API y, si el rastro trae quién aprobó, su nombre. Espejo de
 * `apps/web/lib/viatico-cadena.ts`.
 */
object ViaticoCadenaRules {
    enum class EstadoPaso { HECHO, ACTUAL, PENDIENTE, RECHAZADO }

    data class Paso(val id: String, val etiqueta: String, val estado: EstadoPaso)

    private fun primerNombre(n: String?): String = n?.trim()?.split(Regex("\\s+"))?.firstOrNull().orEmpty()

    /** Los nombres de quien aprobó, en orden, desde la última vez que se regresó la decisión; tolera un rastro que no sea lista. */
    fun firmas(rastro: Any?): List<String?> = (rastro as? List<*>).orEmpty().takeLastWhile { (it as? Map<*, *>)?.get("action") != "revert" }.mapNotNull { e ->
        val m = e as? Map<*, *> ?: return@mapNotNull null
        val accion = m["action"]?.toString().orEmpty()
        if (Regex("aprob|approve", RegexOption.IGNORE_CASE).containsMatchIn(accion)) m["userName"]?.toString() ?: "" else null
    }

    /** El arquitecto al que se espera, por su nombre; vacío si le toca al project manager o a dirección. */
    private fun arquitectoQueFalta(v: ViaticoDto): String {
        val espera = v.puedeDecidir?.espera.orEmpty()
        return if (v.estatus == "Pendiente" && espera !in listOf("", "Project manager", "Dirección")) primerNombre(espera) else ""
    }

    /** Con quién está uno por autorizar: «Lo aprueba Proyectos», «Lo aprueba Dirección» o «Lo aprueba Paula». */
    fun conQuien(v: ViaticoDto): String =
        if (firmas(v.approvalTrail).isNotEmpty() || v.puedeDecidir?.espera == "Dirección") "Lo aprueba Dirección"
        else "Lo aprueba " + arquitectoQueFalta(v).ifEmpty { "Proyectos" }

    /** Quien lo pidió también ve con quién está; sin el dato del servidor no se adivina. */
    fun conQuienElMio(v: ViaticoDto): String =
        if (v.puedeDecidir?.espera.isNullOrBlank() && firmas(v.approvalTrail).isEmpty()) "Por aprobar" else conQuien(v)

    fun cadena(v: ViaticoDto): List<Paso> {
        val st = v.estatus ?: "Pendiente"
        val firmas = firmas(v.approvalTrail)
        val nivel = when (st) {
            "Pendiente" -> if (firmas.isEmpty()) 1 else 2
            "Aprobado_Coordinador" -> 2
            "Aprobado" -> 3
            "Pagado" -> 4
            else -> 0
        }
        val quien = primerNombre(v.usuario?.nombre)
        val base = listOf(
            "pidio" to (if (quien.isNotEmpty()) "Lo pidió $quien" else "Solicitud"),
            "coordinacion" to primerNombre(firmas.getOrNull(0)).ifEmpty { arquitectoQueFalta(v) }.ifEmpty { "Encargado de proyectos" },
            "direccion" to primerNombre(firmas.getOrNull(1)).ifEmpty { "Dirección" },
            "deposito" to "Depósito",
            "comprobacion" to "Tickets",
        )
        if (st == "Rechazado") {
            val donde = (v.approvalStep ?: 0).coerceIn(0, 1) + 1
            return base.mapIndexed { i, (id, e) ->
                Paso(id, e, if (i < donde) EstadoPaso.HECHO else if (i == donde) EstadoPaso.RECHAZADO else EstadoPaso.PENDIENTE)
            }
        }
        val actual = if (nivel == 4 && ViaticosBandejaRules.comprobacion(v) == "COMPLETA") 5 else nivel
        return base.mapIndexed { i, (id, e) ->
            Paso(id, e, if (i < actual) EstadoPaso.HECHO else if (i == actual) EstadoPaso.ACTUAL else EstadoPaso.PENDIENTE)
        }
    }
}
