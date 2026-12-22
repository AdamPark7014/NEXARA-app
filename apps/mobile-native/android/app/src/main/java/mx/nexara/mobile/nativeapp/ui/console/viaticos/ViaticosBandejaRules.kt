package mx.nexara.mobile.nativeapp.ui.console.viaticos

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.roundToLong
import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric

/**
 * La bandeja de quien aprueba viáticos (maqueta aprobada, tanda 4), sin Android (`ViaticosBandejaRulesTest`):
 * las cuatro cifras y los chips «Te tocan · Falta comprobar · Comprobadas». Espejo de `apps/web/lib/viaticos-bandeja.ts`.
 * «Te toca» es lo que esta pantalla ya deja autorizar: «Pendiente» para quien puede aprobar.
 */
object ViaticosBandejaRules {
    private val MEXICO: ZoneId = ZoneId.of("America/Mexico_City")
    private val MESES = listOf("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre")
    private const val AVISO = 0xFFB45309

    enum class Filtro(val etiqueta: String) {
        TODAS("Todas"),
        TE_TOCAN("Te tocan"),
        POR_REVISAR("Por revisar"),
        FALTA_COMPROBAR("Falta comprobar"),
        COMPROBADAS("Comprobadas"),
    }

    /**
     * En qué va: lo dicen los tickets (`liquidacion.comprobacion`). La foto suelta solo cuenta con una API vieja: mirar solo
     * esa foto dejaba «Falta comprobar» con los tickets ya aprobados (22-12-2026).
     */
    fun comprobacion(v: ViaticoDto): String =
        v.liquidacion?.comprobacion ?: if (v.ticketEvidenciaUrl.isNullOrBlank()) "FALTA" else "COMPLETA"

    /** La API pone ahí la foto del primer ticket aprobado para las versiones de antes. */
    fun esFotoDeTicket(url: String): Boolean = url.contains("/viatico-tickets/")

    private fun entregado(v: ViaticoDto) = v.estatus == "Aprobado" || v.estatus == "Pagado"

    /** Algo espera que administración lo apruebe o lo rechace: tickets, repetidos o la foto de antes. */
    fun porRevisar(v: ViaticoDto): Boolean = entregado(v) && v.liquidacion?.let {
        (it.ticketsEnRevision ?: 0) + (it.ticketsSinConfirmar ?: 0) > 0 || it.comprobacion == "EN_REVISION"
    } == true

    private fun dia(iso: String?): LocalDate? = iso?.let {
        runCatching { Instant.parse(it).atZone(MEXICO).toLocalDate() }.getOrNull()
            ?: runCatching { LocalDate.parse(it.take(10)) }.getOrNull()
    }

    /** Lo apunta solo el traslado: categoría TRANSPORTE y motivo «Pasaje de …». */
    fun esPasajeDeTraslado(v: ViaticoDto): Boolean =
        v.categoria == "TRANSPORTE" && v.motivo?.trimStart()?.startsWith("pasaje de ", ignoreCase = true) == true

    fun pasa(v: ViaticoDto, f: Filtro, puedeAprobar: Boolean): Boolean = when (f) {
        // La API dice por viático si te toca (39e719eab); sin ese dato, el permiso general y «Pendiente».
        Filtro.TE_TOCAN -> v.puedeDecidir?.aprobar ?: (puedeAprobar && v.estatus == "Pendiente")
        Filtro.FALTA_COMPROBAR -> entregado(v) && comprobacion(v) == "FALTA"
        Filtro.POR_REVISAR -> porRevisar(v)
        Filtro.COMPROBADAS -> v.estatus != "Rechazado" && comprobacion(v) == "COMPLETA"
        Filtro.TODAS -> true
    }

    fun filtrar(lista: List<ViaticoDto>, f: Filtro, puedeAprobar: Boolean): List<ViaticoDto> = lista.filter { pasa(it, f, puedeAprobar) }

    fun cuantos(lista: List<ViaticoDto>, f: Filtro, puedeAprobar: Boolean): Int = lista.count { pasa(it, f, puedeAprobar) }

    /**
     * Lo que se busca en cada viático (lo mismo que dice su tarjeta): quién lo pide, el motivo, la categoría con su nombre, el estado, el
     * proyecto, el vehículo o la actividad, y el monto («1200» encuentra $1,200.00).
     */
    fun camposBusqueda(v: ViaticoDto): List<String?> = listOf(
        v.usuario?.nombre,
        v.motivo,
        etiquetaCategoria(v.categoria),
        v.estatus,
        v.project?.name,
        v.vehicle?.nombre,
        v.vehicle?.placas,
        v.actividad?.anNumber,
        v.montoVigente().takeIf { it > 0 }?.let { m -> "%.0f %.2f".format(java.util.Locale.US, m, m) },
    )

    /** La búsqueda se suma al filtro de pastillas; sin consulta, la misma lista. */
    fun buscar(lista: List<ViaticoDto>, consulta: String): List<ViaticoDto> =
        mx.nexara.mobile.nativeapp.ui.console.util.BuscarRules.filtrar(lista, consulta, ::camposBusqueda)

    data class Cifras(
        val esperan: Int,
        val porComprobar: Double,
        val comprobadoMes: Double,
        val mes: String,
        val pasajesHoy: Double,
        val trasladosHoy: Int,
    )

    fun cifras(lista: List<ViaticoDto>, puedeAprobar: Boolean, hoy: LocalDate): Cifras {
        val esperan = cuantos(lista, Filtro.TE_TOCAN, puedeAprobar)
        val porComprobar = lista.filter { pasa(it, Filtro.FALTA_COMPROBAR, puedeAprobar) }.sumOf { it.liquidacion?.faltaComprobar ?: it.montoSolicitado ?: 0.0 }
        // La API no manda cuándo se comprobó: el mes se lee de la solicitud, como en la web.
        val comprobadoMes = lista
            .filter { pasa(it, Filtro.COMPROBADAS, puedeAprobar) && dia(it.fechaSolicitud)?.let { d -> d.year == hoy.year && d.month == hoy.month } == true }
            .sumOf { (it.montoComprobado?.takeIf { m -> m != 0.0 }) ?: it.montoSolicitado ?: 0.0 }
        val pasajes = lista.filter { esPasajeDeTraslado(it) && it.estatus != "Rechazado" && dia(it.fechaSolicitud) == hoy }
        return Cifras(
            esperan = esperan,
            porComprobar = porComprobar,
            comprobadoMes = comprobadoMes,
            mes = MESES[hoy.monthValue - 1],
            pasajesHoy = (pasajes.sumOf { it.montoSolicitado ?: 0.0 } * 100).roundToLong() / 100.0,
            trasladosHoy = pasajes.size,
        )
    }

    private fun pesos(v: Double) = Dinero.pesos((v * 100).roundToLong())

    /** Las cuatro celdas; tocar una aplica su chip (la de pasajes no filtra). */
    fun metricas(c: Cifras): List<NxMetric> = listOf(
        NxMetric(
            clave = Filtro.TE_TOCAN.name,
            etiqueta = "Te toca aprobar",
            valor = c.esperan.toString(),
            pista = if (c.esperan == 0) "Nada esperando" else "Esperan tu visto bueno",
            color = if (c.esperan > 0) AVISO else null,
        ),
        NxMetric(clave = Filtro.FALTA_COMPROBAR.name, etiqueta = "Falta comprobar", valor = pesos(c.porComprobar), pista = "Sin tickets que lo cubran"),
        NxMetric(clave = Filtro.COMPROBADAS.name, etiqueta = "Comprobado en ${c.mes}", valor = pesos(c.comprobadoMes), pista = "Tickets aprobados"),
        NxMetric(
            clave = "pasajes",
            etiqueta = "Pasajes de hoy",
            valor = pesos(c.pasajesHoy),
            pista = when (c.trasladosHoy) {
                0 -> "Sin traslados hoy"
                1 -> "1 traslado"
                else -> "${c.trasladosHoy} traslados"
            },
        ),
    )

    fun vacio(f: Filtro): String = when (f) {
        Filtro.TODAS -> "Tu equipo no tiene viáticos."
        Filtro.TE_TOCAN -> "Nada espera tu aprobación."
        Filtro.POR_REVISAR -> "No hay tickets por revisar."
        Filtro.FALTA_COMPROBAR -> "Todo lo aprobado ya trae su ticket."
        Filtro.COMPROBADAS -> "Todavía no hay viáticos comprobados."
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
            "coordinacion" to primerNombre(firmas.getOrNull(0)).ifEmpty { "Project manager" },
            "direccion" to primerNombre(firmas.getOrNull(1)).ifEmpty { "Dirección" },
            "deposito" to "Depósito",
            "comprobacion" to "Comprobación",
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
