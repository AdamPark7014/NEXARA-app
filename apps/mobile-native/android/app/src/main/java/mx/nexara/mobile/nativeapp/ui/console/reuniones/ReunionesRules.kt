package mx.nexara.mobile.nativeapp.ui.console.reuniones

import mx.nexara.mobile.nativeapp.data.api.DeQueEsDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDto

/**
 * Cómo se llama una reunión y de qué es, sin Android (se prueba en la JVM: `ReunionesRulesTest`). Lo mismo que la web
 * (`lib/meetings-api.ts`). La agenda y sus días están en [ReunionesTablero].
 */
object ReunionesRules {
    val TIPO = mapOf(
        "DIARIA" to "Reunión diaria",
        "PLANEACION_SEMANAL" to "Planeación semanal",
        "REVISION_AVANCES" to "Revisión de avances",
        "CIERRE_SEMANAL" to "Junta de cierre",
        "EXTRAORDINARIA" to "Extraordinaria",
    )

    fun titulo(r: ReunionDto): String = r.titulo?.trim()?.ifEmpty { null } ?: TIPO[r.tipo] ?: "Reunión"

    /**
     * De qué es (la etiqueta que arma la API: «Proyecto · IPADE Santa Fe», «Cliente de servicio · TASK US»).
     * Una interna o una de un API anterior no dice nada en la lista: así se leen todas las viejas.
     */
    fun deQueEs(d: DeQueEsDto?): String? =
        d?.takeIf { it.destino != null && it.destino != "INTERNA" }?.etiqueta?.trim()?.ifEmpty { null }

    /** En el detalle sí se dice siempre, también «Interna». */
    fun deQueEsDetalle(d: DeQueEsDto?): String = deQueEs(d) ?: "Interna"
}
