package mx.nexara.mobile.nativeapp.ui.console.recibos

import kotlin.math.hypot

/** Un punto del trazo, en píxeles del lienzo. */
data class PuntoFirma(val x: Float, val y: Float)

/**
 * La firma del recibo (`POST me/recibos-nomina/:id/firmar`): un PNG del trazo, ≤ 1 MB, que el API revisa por sus bytes
 * (`validarFirma` de `recibo-reglas.ts`: PNG de verdad y de más de 600 bytes). Sin Android: se prueba solo.
 */
object FirmaReglas {

    /** El PNG sale a 900 × 300 (3:1): por encima del mínimo de 600 × 200 que pide el contrato. */
    const val ANCHO_PNG = 900
    const val ALTO_PNG = 300
    const val MIN_ANCHO_PNG = 600
    const val MIN_ALTO_PNG = 200

    /** Proporción del lienzo en pantalla: la misma del PNG, para que el trazo no se deforme al pasarlo. */
    const val PROPORCION = ANCHO_PNG.toFloat() / ALTO_PNG

    const val MAX_BYTES = 1024 * 1024

    /** Menos que esto el API contesta «La firma está vacía»; un lienzo vacío o un puntito pesan menos. */
    const val MIN_BYTES = 600

    /** El trazo mínimo para dar por buena una firma, medido en el PNG (900 de ancho): un garabato real mide cientos. */
    const val MIN_LARGO_TRAZO = 120f

    /** Cuántos puntos tiene que haber en total: un toque suelto o una raya de un solo movimiento no es una firma. */
    const val MIN_PUNTOS = 8

    private val PNG_MAGIC = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)

    /** Largo recorrido por todos los trazos. */
    fun largo(trazos: List<List<PuntoFirma>>): Float {
        var total = 0f
        for (t in trazos) {
            for (i in 1 until t.size) total += hypot(t[i].x - t[i - 1].x, t[i].y - t[i - 1].y)
        }
        return total
    }

    /**
     * ¿Hay una firma o solo un toque? [escala] pasa los píxeles del lienzo a los del PNG ([escalaA] la calcula), para que la
     * regla valga igual en un teléfono pequeño y en una tableta.
     */
    fun trazoSuficiente(trazos: List<List<PuntoFirma>>, escala: Float = 1f): Boolean =
        trazos.sumOf { it.size } >= MIN_PUNTOS && largo(trazos) * escala >= MIN_LARGO_TRAZO

    /** Cuánto se agranda (o se achica) el lienzo de [anchoLienzo] px para llenar el PNG de [ANCHO_PNG]. */
    fun escalaA(anchoLienzo: Float): Float = if (anchoLienzo > 0f) ANCHO_PNG / anchoLienzo else 1f

    /** Revisión del PNG ya hecho, antes de mandarlo. `null` = va bien. */
    fun faltaDelPng(png: ByteArray?): String? = when {
        png == null || png.isEmpty() -> "Falta tu firma"
        png.size > MAX_BYTES -> "La firma pesa más de 1 MB"
        png.size < PNG_MAGIC.size || !png.copyOfRange(0, PNG_MAGIC.size).contentEquals(PNG_MAGIC) -> "La firma debe ser una imagen PNG"
        png.size < MIN_BYTES -> "La firma está vacía; traza tu firma"
        else -> null
    }
}
