package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import mx.nexara.mobile.nativeapp.data.api.AprobacionPendienteDto

/**
 * «Tus aprobaciones»: el registro de lo que aprobaste o rechazaste DESDE ESTE TELÉFONO esta semana (y en los últimos 7 días).
 *
 * **Por qué es local.** La API no cuenta lo decidido por persona y semana (`workflow` guarda `decidedById`/`decidedAt`, pero no hay un
 * endpoint que lo sume; `GET workflow/my-pending` solo trae lo que sigue esperando). Hasta que exista, la app anota lo que ella misma
 * hizo y el perfil lo rotula «desde este teléfono»: lo decidido en la computadora no entra a la cuenta, y la pantalla lo dice.
 * Cuando la API tenga el resumen, [FirmaLocalReglas.resumen] se cambia por esa fuente y este registro se retira.
 *
 * Cada decisión guarda: cuándo (ms), si fue aprobar o rechazar, a quién se la pidió (id de quien inició el flujo) y cuánto esperó
 * (minutos desde que se le pidió, con la `createdAt` que traía `my-pending`). Nada de importes: el flujo no los manda hoy.
 */
class FirmaLocalStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("nexara_firma_local", Context.MODE_PRIVATE)

    /** Se anota una decisión que el servidor ya confirmó. Sin cuenta no hay a dónde: se guarda por usuario. */
    fun registrar(usuarioId: Long, decision: FirmaLocalReglas.Decision) {
        val previas = leerLineas(usuarioId)
        val nuevas = (previas + FirmaLocalReglas.aLinea(decision)).takeLast(FirmaLocalReglas.MAX_REGISTROS)
        prefs.edit().putString(clave(usuarioId), nuevas.joinToString("\n")).apply()
    }

    fun decisiones(usuarioId: Long): List<FirmaLocalReglas.Decision> =
        leerLineas(usuarioId).mapNotNull(FirmaLocalReglas::deLinea)

    private fun leerLineas(usuarioId: Long): List<String> =
        prefs.getString(clave(usuarioId), null)?.split("\n")?.filter { it.isNotBlank() }.orEmpty()

    private fun clave(usuarioId: Long) = "u$usuarioId"

    /** Se guardan en memoria los datos de la bandeja para saber, al decidir, a quién se destrababa y cuánto llevaba esperando. */
    companion object {
        private val pendientes = java.util.concurrent.ConcurrentHashMap<Long, FirmaLocalReglas.DePendiente>()

        fun recordarPendientes(lista: List<AprobacionPendienteDto>) {
            lista.forEach { a ->
                if (a.id > 0L) pendientes[a.id] = FirmaLocalReglas.dePendiente(a)
            }
        }

        fun dePendiente(aprobacionId: Long): FirmaLocalReglas.DePendiente? = pendientes[aprobacionId]
    }
}

object FirmaLocalReglas {
    const val MAX_REGISTROS = 400
    const val DIAS = 7

    /** [aprobada] false = rechazó. [personaId] = quien inició la solicitud (la persona a la que se destrabó). */
    data class Decision(val ms: Long, val aprobada: Boolean, val personaId: Long?, val minutosEspera: Long?)

    data class DePendiente(val personaId: Long?, val creadaMs: Long?)

    fun dePendiente(a: AprobacionPendienteDto): DePendiente = DePendiente(
        personaId = a.instance?.startedBy?.id,
        creadaMs = runCatching { Instant.parse(a.createdAt).toEpochMilli() }.getOrNull(),
    )

    /** La decisión de ahora: la espera sale de cuándo se le pidió (si se conoce), nunca negativa. */
    fun decision(aprobada: Boolean, ahoraMs: Long, pendiente: DePendiente?): Decision = Decision(
        ms = ahoraMs,
        aprobada = aprobada,
        personaId = pendiente?.personaId,
        minutosEspera = pendiente?.creadaMs?.let { ((ahoraMs - it) / 60_000L).coerceAtLeast(0L) },
    )

    fun aLinea(d: Decision): String = listOf(d.ms, if (d.aprobada) "A" else "R", d.personaId ?: "", d.minutosEspera ?: "").joinToString("|")

    fun deLinea(linea: String): Decision? {
        val p = linea.split("|")
        if (p.size < 2) return null
        val ms = p[0].toLongOrNull() ?: return null
        val aprobada = when (p[1]) { "A" -> true; "R" -> false; else -> return null }
        return Decision(ms, aprobada, p.getOrNull(2)?.toLongOrNull(), p.getOrNull(3)?.toLongOrNull())
    }

    /** Lo que se pinta en «Tus aprobaciones» (perfil de dirección). */
    data class Resumen(
        val aprobadas: Int,
        val rechazadas: Int,
        /** Personas distintas a las que se les aprobó algo. */
        val personas: Int,
        /** Lo más que alguien esperó tu firma, en horas (redondeado hacia arriba); null si no se supo. */
        val maxEsperaHoras: Int?,
        /** Promedio de minutos entre que se te pidió y decidiste; null si no se supo. */
        val minutosPromedio: Int?,
    ) {
        val total: Int get() = aprobadas + rechazadas
    }

    /** Las decisiones de los últimos [DIAS] días (contando hoy) en hora de México; null si no hay ninguna. */
    fun resumen(todas: List<Decision>, ahoraMs: Long, zona: ZoneId = ZoneId.of("America/Mexico_City")): Resumen? {
        val hoy = Instant.ofEpochMilli(ahoraMs).atZone(zona).toLocalDate()
        val desde: LocalDate = hoy.minusDays((DIAS - 1).toLong())
        return resumirDe(todas.filter { d ->
            val dia = Instant.ofEpochMilli(d.ms).atZone(zona).toLocalDate()
            !dia.isBefore(desde) && !dia.isAfter(hoy)
        })
    }

    /** Lunes de la semana de [hoy]. */
    private fun lunesDe(hoy: LocalDate): LocalDate = hoy.minusDays((hoy.dayOfWeek.value - 1).toLong())

    /**
     * Las decisiones de la semana de trabajo en curso (de lunes a viernes, hasta hoy) en hora de México; null si no hay ninguna.
     * Es la ventana de las barras L–V del perfil: el titular y las barras cuentan lo mismo.
     */
    fun resumenSemana(todas: List<Decision>, ahoraMs: Long, zona: ZoneId = ZoneId.of("America/Mexico_City")): Resumen? {
        val hoy = Instant.ofEpochMilli(ahoraMs).atZone(zona).toLocalDate()
        val lunes = lunesDe(hoy)
        return resumirDe(todas.filter { d ->
            val dia = Instant.ofEpochMilli(d.ms).atZone(zona).toLocalDate()
            !dia.isBefore(lunes) && !dia.isAfter(lunes.plusDays(4)) && !dia.isAfter(hoy)
        })
    }

    /** Cuántas decisiones tomó cada día de la semana de [ahoraMs]: cinco números, de lunes a viernes. */
    fun porDiaDeSemana(todas: List<Decision>, ahoraMs: Long, zona: ZoneId = ZoneId.of("America/Mexico_City")): List<Int> {
        val hoy = Instant.ofEpochMilli(ahoraMs).atZone(zona).toLocalDate()
        val lunes = lunesDe(hoy)
        val porFecha = todas.groupingBy { Instant.ofEpochMilli(it.ms).atZone(zona).toLocalDate() }.eachCount()
        return (0L..4L).map { porFecha[lunes.plusDays(it)] ?: 0 }
    }

    private fun resumirDe(decisiones: List<Decision>): Resumen? {
        if (decisiones.isEmpty()) return null
        val esperas = decisiones.mapNotNull { it.minutosEspera }
        return Resumen(
            aprobadas = decisiones.count { it.aprobada },
            rechazadas = decisiones.count { !it.aprobada },
            personas = decisiones.filter { it.aprobada }.mapNotNull { it.personaId }.toSet().size,
            maxEsperaHoras = esperas.maxOrNull()?.let { Math.ceil(it / 60.0).toInt().coerceAtLeast(1) },
            minutosPromedio = if (esperas.isEmpty()) null else Math.round(esperas.average()).toInt(),
        )
    }
}
