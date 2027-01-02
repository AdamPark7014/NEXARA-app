package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.EvidenciaSugeridaDto

/**
 * Evidencia a la medida con IA (Adam, 21-12-2026), igual que la web (`apps/web/lib/evidencia-ia.ts`): la descripción
 * es obligatoria al crear; la IA dice si alcanza y nombra cada foto («Inicio del curso», «Primeras 2 horas»…).
 */
object EvidenciaIARules {
    const val MIN_DESCRIPCION = 20
    /**
     * Espera sin teclear antes de preguntar a la IA. Con 1.2 s, en producción cada pausa al escribir en el teléfono era
     * una llamada (175 de 197 en dos días). Guardar no espera esto: pide la lectura en ese momento si falta.
     */
    const val ESPERA_MS = 3_500L

    /** Con título y descripción así ya vale la pena leerla. */
    fun seLee(titulo: String?, descripcion: String?): Boolean =
        titulo.orEmpty().trim().length >= 4 && !descripcionCorta(descripcion)

    /** El texto que se le manda a la IA, para saber si su respuesta es de lo que está escrito ahora. */
    fun clave(tipoClave: String?, titulo: String?, descripcion: String?): String =
        listOf(tipoClave.orEmpty().trim(), titulo.orEmpty().trim(), descripcion.orEmpty().trim()).joinToString("|")

    /** Al guardar: ¿lo escrito todavía no lo lee la IA? [leida] es la clave de su última respuesta. */
    fun faltaLeer(tipoClave: String?, titulo: String?, descripcion: String?, leida: String): Boolean =
        seLee(titulo, descripcion) && clave(tipoClave, titulo, descripcion) != leida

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
