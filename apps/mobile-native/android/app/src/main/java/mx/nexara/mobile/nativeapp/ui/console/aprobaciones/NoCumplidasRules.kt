package mx.nexara.mobile.nativeapp.ui.console.aprobaciones

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.NoCumplidasPorReprogramarDto
import mx.nexara.mobile.nativeapp.data.api.ReprogramarLoteRespuestaDto

/**
 * «No cumplidas por reprogramar» en la bandeja (plan a 10, ola 2, 20-12-2026): hoy solo 1 de cada 84 actividades no cumplidas se
 * reprogramaba porque el jefe tenía que abrirlas una por una. Aquí el jefe elige varias y les da un motivo: cada una pasa al
 * siguiente día laborable a la hora que tenía (la API decide la fecha y quién puede). Espejo de
 * `apps/web/components/ops/NoCumplidasPorReprogramar.tsx`.
 *
 * Sin Android ni Compose: se prueba en la JVM (`NoCumplidasRulesTest`).
 */
object NoCumplidasRules {

    const val TITULO = "No cumplidas por reprogramar"
    const val SUBTITULO = "Elige cuáles reabrir: pasan al siguiente día laborable a la misma hora."
    const val MINIMO_MOTIVO = 10
    const val SIN_CONEXION = "Sin conexión. Reprogramar se hace solo con señal."

    private val ZONA: ZoneId = ZoneId.of("America/Mexico_City")
    private val FORMATO: DateTimeFormatter = DateTimeFormatter.ofPattern("EEE d MMM, HH:mm", Locale.forLanguageTag("es-MX"))

    data class Item(
        val id: Long,
        val titulo: String,
        val responsable: String?,
        val avatarUrl: String?,
        /** Para abrir su ficha desde la cara. */
        val responsableId: Long? = null,
        val causa: String?,
        val era: String,
        val pasaA: String,
    )

    fun items(dto: NoCumplidasPorReprogramarDto?): List<Item> =
        dto?.items.orEmpty().mapNotNull { i ->
            val id = i.id ?: return@mapNotNull null
            Item(
                id = id,
                titulo = i.titulo?.trim().takeUnless { it.isNullOrEmpty() } ?: "Actividad $id",
                responsable = i.responsable?.nombre?.trim()?.takeIf { it.isNotEmpty() },
                avatarUrl = i.responsable?.avatarUrl,
                responsableId = i.responsable?.id,
                causa = i.causaEtiqueta?.trim()?.takeIf { it.isNotEmpty() },
                era = cuando(i.fecha),
                pasaA = cuando(i.fechaSugerida),
            )
        }

    /** «lun 21 dic, 10:30 a. m.» en la hora de la empresa; «sin fecha» si no se entiende. */
    fun cuando(iso: String?): String {
        if (iso.isNullOrBlank()) return "sin fecha"
        return runCatching { FORMATO.format(Instant.parse(iso).atZone(ZONA)).replace(".,", ",") }.getOrDefault("sin fecha")
    }

    /** Lo que dice la fila bajo el título: persona y causa. */
    fun linea(item: Item): String = listOfNotNull(item.responsable, item.causa).joinToString(" · ")

    fun fechas(item: Item): String = "Era ${item.era} → ${item.pasaA}"

    fun motivoValido(motivo: String?): Boolean = (motivo?.trim()?.length ?: 0) >= MINIMO_MOTIVO

    fun textoBoton(elegidas: Int): String = if (elegidas > 0) "Reprogramar ($elegidas)" else "Reprogramar"

    fun tituloHoja(elegidas: Int): String =
        if (elegidas == 1) "Reprogramar 1 actividad" else "Reprogramar $elegidas actividades"

    /** Lo que dice el aviso al volver el lote: cuántas se movieron y, si alguna no, cuál y por qué. */
    fun mensajeResultado(r: ReprogramarLoteRespuestaDto, items: List<Item>): String {
        val hechas = r.reprogramadas ?: r.resultados.orEmpty().count { it.ok == true }
        val fallas = r.resultados.orEmpty().filter { it.ok != true }
        val base = if (hechas == 1) "Se reprogramó 1 actividad." else "Se reprogramaron $hechas actividades."
        if (fallas.isEmpty()) return base
        val detalle = fallas.joinToString("; ") { f ->
            val nombre = items.firstOrNull { it.id == f.id }?.titulo ?: "Actividad ${f.id}"
            "$nombre (${f.error ?: "sin detalle"})"
        }
        return "$base No se pudieron ${fallas.size}: $detalle"
    }

    /** Las que fallaron se quedan elegidas para reintentar. */
    fun fallidas(r: ReprogramarLoteRespuestaDto): Set<Long> =
        r.resultados.orEmpty().filter { it.ok != true }.mapNotNull { it.id }.toSet()
}
