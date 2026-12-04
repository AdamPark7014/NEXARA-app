package mx.nexara.mobile.nativeapp.ui.console.historial

import mx.nexara.mobile.nativeapp.data.api.ExpedienteCampoDto
import mx.nexara.mobile.nativeapp.data.api.ExpedienteEntradaDto
import mx.nexara.mobile.nativeapp.data.api.ExpedienteHistorialDto
import java.time.Instant
import java.time.OffsetDateTime

/** Qué entradas se ven. En el teléfono son tres: «Comentarios» y «Sistema» de la web se juntan en «Cambios» y «Notas». */
enum class FiltroHistorial(val etiqueta: String) {
    TODOS("Todo"),
    CAMBIOS("Cambios"),
    NOTAS("Notas"),
}

/** `clase` del contrato. Una clase que la app no conoce (API más nueva) cuenta como cambio. */
enum class ClaseEntrada { CAMBIO, ALTA, COMENTARIO, SISTEMA, OTRA }

/** `origen` del contrato. Uno que la app no conoce (API más nueva) no pinta línea de origen. */
enum class OrigenEntrada { WEB, APP, REGLA, IA, SISTEMA, OTRO }

/** Un dato que cambió, con los textos tal como los manda la API. */
data class CampoHistorial(
    val etiqueta: String,
    val antes: String?,
    val despues: String?,
)

data class EntradaHistorial(
    val id: Long,
    /** `null` si la API mandó una fecha que no se pudo leer: la entrada se conserva, sin día. */
    val instante: Instant?,
    val clase: ClaseEntrada,
    val origen: OrigenEntrada,
    val autorId: Long?,
    /** `null` = lo hizo el sistema («Nexara»). */
    val autorNombre: String?,
    val hayAutor: Boolean,
    /** La frase sin el nombre: «cambió la entrega». */
    val titulo: String,
    val campos: List<CampoHistorial>,
    val nota: String?,
    val motor: String?,
    /** En la entrada que deshace otra: el id de la que deshizo. */
    val deshaceId: Long? = null,
    /** En la entrada deshecha: el id de la que la deshizo. `null` = sigue en pie. */
    val deshechaPorId: Long? = null,
)

data class Historial(
    val tipo: String?,
    val registroId: Long?,
    val puedeComentar: Boolean,
    val entradas: List<EntradaHistorial>,
)

/**
 * Del JSON de la API al modelo de la pantalla.
 *
 * Tolerante a propósito: un campo que no viene, viene nulo o es nuevo no tumba nada. Lo que
 * sí se conserva siempre es la entrada (es un registro de auditoría): si le falta algo, se
 * pinta con lo que haya.
 */
object HistorialContrato {

    fun leer(dto: ExpedienteHistorialDto): Historial = Historial(
        tipo = dto.tipo?.trim()?.takeIf { it.isNotEmpty() },
        registroId = dto.registroId,
        puedeComentar = dto.puedeComentar == true,
        entradas = dto.entradas.orEmpty().mapIndexed { i, e -> entrada(e, i) },
    )

    /**
     * @param indice posición en la respuesta; sirve para darle un id propio (negativo, nunca
     *   choca con los de la API) a una entrada que llegue sin `id`.
     */
    fun entrada(dto: ExpedienteEntradaDto, indice: Int = 0): EntradaHistorial {
        val clase = clase(dto.clase)
        val nombre = dto.autor?.nombre?.trim()?.takeIf { it.isNotEmpty() }
        return EntradaHistorial(
            id = dto.id ?: -(indice + 1L),
            instante = instante(dto.at),
            clase = clase,
            origen = origen(dto.origen),
            autorId = dto.autor?.id,
            autorNombre = nombre,
            hayAutor = dto.autor != null,
            titulo = dto.titulo?.trim()?.takeIf { it.isNotEmpty() }?.let { HistorialRules.presentar(it) }
                ?: tituloDeRespaldo(clase),
            campos = dto.campos.orEmpty().mapNotNull(::campo),
            nota = texto(dto.nota)?.let { HistorialRules.presentar(it) },
            motor = texto(dto.motor),
            deshaceId = dto.deshaceId?.takeIf { it > 0 },
            deshechaPorId = dto.deshechaPorId?.takeIf { it > 0 },
        )
    }

    fun clase(raw: String?): ClaseEntrada = when (raw?.trim()?.lowercase()) {
        "cambio" -> ClaseEntrada.CAMBIO
        "alta" -> ClaseEntrada.ALTA
        "comentario" -> ClaseEntrada.COMENTARIO
        "sistema" -> ClaseEntrada.SISTEMA
        else -> ClaseEntrada.OTRA
    }

    fun origen(raw: String?): OrigenEntrada = when (raw?.trim()?.lowercase()) {
        "web" -> OrigenEntrada.WEB
        "app" -> OrigenEntrada.APP
        "regla" -> OrigenEntrada.REGLA
        "ia" -> OrigenEntrada.IA
        "sistema" -> OrigenEntrada.SISTEMA
        else -> OrigenEntrada.OTRO
    }

    /** ISO 8601, con `Z` o con desfase; lo que no se entienda da `null`. */
    fun instante(raw: String?): Instant? {
        val s = raw?.trim().orEmpty()
        if (s.isEmpty()) return null
        return runCatching { Instant.parse(s) }.getOrNull()
            ?: runCatching { OffsetDateTime.parse(s).toInstant() }.getOrNull()
    }

    private fun campo(dto: ExpedienteCampoDto): CampoHistorial? {
        // Horas en 24 h y «En curso», no «6:00 p.m.» ni «En Proceso» (la API los escribe así).
        val antes = texto(dto.antes)?.let { HistorialRules.presentar(it) }
        val despues = texto(dto.despues)?.let { HistorialRules.presentar(it) }
        val etiqueta = texto(dto.etiqueta) ?: texto(dto.campo)
        // Sin nombre ni valores no hay nada que enseñar.
        if (etiqueta == null && antes == null && despues == null) return null
        return CampoHistorial(etiqueta = etiqueta ?: "Dato", antes = antes, despues = despues)
    }

    /** Vacío o solo espacios cuenta como «sin dato». */
    private fun texto(raw: String?): String? = raw?.trim()?.takeIf { it.isNotEmpty() }

    /** Por si una versión futura de la API deja el título en blanco. */
    private fun tituloDeRespaldo(clase: ClaseEntrada): String = when (clase) {
        ClaseEntrada.COMENTARIO -> "comentó"
        ClaseEntrada.ALTA -> "creó el registro"
        ClaseEntrada.SISTEMA -> "dejó un aviso"
        else -> "hizo un cambio"
    }
}
