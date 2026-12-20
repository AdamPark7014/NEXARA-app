package mx.nexara.mobile.nativeapp.ui.console.activities

import java.time.LocalDate
import java.time.format.DateTimeParseException
import mx.nexara.mobile.nativeapp.data.api.MyActivitiesAnterioresDto
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto

/**
 * «Anteriores» de Actividades (tanda 2 de «funciones que faltan», 20-12-2026): lo que ya terminó, por rango de fechas y de 20 en 20.
 * Reglas puras; prueba: `AnterioresRulesTest`. Espejo iOS: `AnterioresRules.swift`.
 *
 * `GET me/activities?from=AAAA-MM-DD&to=AAAA-MM-DD&page&limit`: `to` y `from` son días de México; el día `to` entra completo. El servidor
 * rechaza `from > to`, rangos de más de 366 días y páginas o límites menores a 1; aquí nunca se piden así.
 */
object AnterioresRules {
    const val TITULO = "Anteriores"
    const val POR_PAGINA = 20
    const val DIAS_MAXIMOS = 366

    /** Atajos de rango. El de 30 días es el de siempre: lo mismo que el servidor pone cuando no se manda nada. */
    enum class Rango(val dias: Int, val etiqueta: String) {
        SEMANA(7, "7 días"),
        MES(30, "30 días"),
        TRIMESTRE(90, "90 días"),
    }

    val POR_OMISION = Rango.MES

    /** El día de hoy es el último del rango: 30 días = hoy y los 29 anteriores (igual que `from = to − 29` del servidor). */
    fun desde(hoy: LocalDate, rango: Rango): LocalDate = hoy.minusDays((rango.dias - 1).toLong())

    /** `(from, to)` en AAAA-MM-DD para pedirlo. */
    fun fechas(hoy: LocalDate, rango: Rango): Pair<String, String> = desde(hoy, rango).toString() to hoy.toString()

    /** Un rango propio es válido si `from ≤ to` y no pasa de [DIAS_MAXIMOS] días. */
    fun rangoValido(from: LocalDate, to: LocalDate): Boolean =
        !from.isAfter(to) && java.time.temporal.ChronoUnit.DAYS.between(from, to) + 1 <= DIAS_MAXIMOS

    /** «del 21 nov al 20 dic» (con año solo si cambia o no es el actual). */
    fun etiquetaRango(from: String?, to: String?, hoy: LocalDate): String? {
        val a = dia(from) ?: return null
        val b = dia(to) ?: return null
        val conAnio = a.year != b.year || b.year != hoy.year
        fun corto(d: LocalDate) = "${d.dayOfMonth} ${MESES[d.monthValue - 1]}" + if (conAnio) " ${d.year}" else ""
        return if (a == b) corto(a) else "del ${corto(a)} al ${corto(b)}"
    }

    private fun dia(texto: String?): LocalDate? = try {
        texto?.trim()?.takeIf { it.length >= 10 }?.take(10)?.let(LocalDate::parse)
    } catch (_: DateTimeParseException) {
        null
    }

    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")

    /** Lo que se ha traído hasta ahora de un rango. */
    data class Pagina(
        val items: List<MyActivityItemDto> = emptyList(),
        /** La última página que ya está en [items] (0 = ninguna). */
        val pagina: Int = 0,
        val totalPaginas: Int = 0,
        val total: Int = 0,
    ) {
        /** Hay más por traer. */
        val hayMas: Boolean get() = pagina in 1 until totalPaginas

        /** La que sigue (nunca 0 ni pasada de la última). */
        val siguiente: Int get() = if (pagina == 0) 1 else pagina + 1

        val vacia: Boolean get() = pagina > 0 && items.isEmpty()
    }

    /**
     * Suma una página recién llegada a lo que ya había, sin repetir (si algo se cerró mientras se paginaba, una fila puede caer en dos
     * páginas) y sin perder el orden del servidor: cierre descendente. La primera página reemplaza todo.
     */
    fun sumar(actual: Pagina, llegada: MyActivitiesAnterioresDto): Pagina {
        val nuevos = llegada.data.orEmpty()
        val numero = (llegada.page ?: actual.siguiente).coerceAtLeast(1)
        val base = if (numero <= 1) emptyList() else actual.items
        val vistos = base.mapTo(HashSet()) { it.id }
        val unidos = base + nuevos.filter { vistos.add(it.id) }
        val totalPaginas = (llegada.totalPages ?: numero).coerceAtLeast(0)
        return Pagina(
            items = unidos,
            pagina = numero,
            totalPaginas = totalPaginas,
            total = (llegada.total ?: unidos.size).coerceAtLeast(unidos.size),
        )
    }

    /** El día en que cerró: `fechaFinalizacion`, si no `fechaInicio`, si no `fechaAsignacion` (lo mismo que ordena el servidor). */
    fun fechaDeCierre(a: MyActivityItemDto): String? =
        listOf(a.fechaFinalizacion, a.fechaInicio, a.fechaAsignacion).firstOrNull { !it.isNullOrBlank() }

    /** «Anteriores · 37» cuando ya se sabe el total. */
    fun titulo(pagina: Pagina): String = if (pagina.pagina > 0) "$TITULO · ${pagina.total}" else TITULO

    fun textoVacio(rango: Rango): String = "Sin actividades terminadas en los últimos ${rango.dias} días."

    const val VER_MAS = "Ver más"
    const val ERROR_FALLBACK = "No se pudieron cargar las anteriores"
}
