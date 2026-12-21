package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.EvidenciaSugeridaDto

/**
 * Evidencia a la medida con IA (Adam, 21-12-2026), igual que la web (`apps/web/lib/evidencia-ia.ts`): la descripción
 * es obligatoria al crear; la IA dice si alcanza y nombra cada foto («Inicio del curso», «Primeras 2 horas»…).
 */
object EvidenciaIARules {
    const val MIN_DESCRIPCION = 20
    const val ESPERA_MS = 1_200L

    /** Menos de 20 letras o de 4 palabras no describe nada (misma regla que la API). */
    fun descripcionCorta(descripcion: String?): Boolean {
        val d = descripcion.orEmpty().trim()
        return d.length < MIN_DESCRIPCION || d.split(Regex("\\s+")).size < 4
    }

    /** Lo que frena el guardado, o null. Sin respuesta todavía solo cuenta el largo. */
    fun motivoDeBloqueo(descripcion: String?, sugerida: EvidenciaSugeridaDto?): String? = when {
        descripcionCorta(descripcion) -> "Describe la actividad: qué vas a hacer, dónde y cuánto (piezas, horas o entregable)."
        sugerida != null && !sugerida.suficiente && sugerida.faltan.isNotEmpty() ->
            "Falta detalle en la descripción: ${sugerida.faltan.joinToString(" ")}"
        else -> null
    }

    fun etiquetaMomento(m: String): String = when (m) {
        "ANTES" -> "Antes"
        "EN_PROGRESO" -> "En progreso"
        "DESPUES" -> "Después"
        else -> m
    }
}
