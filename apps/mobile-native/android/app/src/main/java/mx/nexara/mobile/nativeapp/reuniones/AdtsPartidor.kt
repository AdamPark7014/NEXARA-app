package mx.nexara.mobile.nativeapp.reuniones

/**
 * Parte en trozos la grabación de la junta SIN cortar el audio.
 *
 * El teléfono graba UN solo archivo con `MediaRecorder` en AAC «ADTS» (`OutputFormat.AAC_ADTS`): una cadena de
 * frames de ~64 ms donde CADA frame lleva su propio encabezado. Eso permite lo que el MP4 no deja: leer el archivo
 * mientras se escribe y cortarlo en cualquier frame; cada trozo es un archivo `.aac` completo y válido que el
 * servidor ya sabe transcribir (`audio/aac`). Sin huecos entre partes (abrir un grabador nuevo cada 20 s perdía
 * palabras justo en el corte) y la pausa o la llamada que se mete no rompen nada.
 *
 * Todo aquí es puro (bytes adentro, bytes afuera) para probarlo en la JVM: `AdtsPartidorTest`.
 */
object AdtsPartidor {
    /** Frecuencia con la que graba el motor: voz, no música (la misma del dictado). */
    const val MUESTREO_HZ = 16_000

    /** Muestras que trae cada frame AAC-LC. */
    const val MUESTRAS_POR_FRAME = 1024

    /** Un frame dura 64 ms a 16 kHz. */
    const val MS_POR_FRAME = MUESTRAS_POR_FRAME * 1000 / MUESTREO_HZ

    private const val ENCABEZADO_MINIMO = 7

    /** [frames] completos encontrados, [usados] bytes que se consumieron del origen y el [audio] resultante. */
    class Extraccion(val frames: Int, val usados: Int, val audio: ByteArray) {
        val duracionMs: Long get() = duracionDe(frames)
    }

    /** Lo que dura un tramo de [frames] frames. */
    fun duracionDe(frames: Int): Long = frames.toLong() * MS_POR_FRAME

    /**
     * Longitud del frame que empieza en [pos], o `null` si ahí no hay un encabezado ADTS válido o no alcanza a leerse.
     * Sincronía = 12 bits en uno (0xFFF); longitud = 13 bits repartidos entre los bytes 3, 4 y 5 (incluye el encabezado).
     */
    private fun longitudEn(datos: ByteArray, pos: Int, hasta: Int): Int? {
        if (hasta - pos < ENCABEZADO_MINIMO) return null
        val b0 = datos[pos].toInt() and 0xFF
        val b1 = datos[pos + 1].toInt() and 0xFF
        if (b0 != 0xFF || (b1 and 0xF0) != 0xF0) return null
        val largo = ((datos[pos + 3].toInt() and 0x03) shl 11) or
            ((datos[pos + 4].toInt() and 0xFF) shl 3) or
            ((datos[pos + 5].toInt() and 0xE0) shr 5)
        val encabezado = if ((b1 and 0x01) == 0) 9 else 7 // sin «protection_absent» el encabezado trae CRC
        return if (largo < encabezado) null else largo
    }

    /**
     * Los frames COMPLETOS de `datos[desde, hasta)`. Un frame a medio escribir (el grabador sigue trabajando) se queda
     * sin consumir: [Extraccion.usados] dice hasta dónde se llegó y el resto se lee en el siguiente corte. Si hay
     * basura entre frames (no debería) se salta hasta el siguiente encabezado y no entra al resultado.
     */
    fun extraer(datos: ByteArray, desde: Int = 0, hasta: Int = datos.size): Extraccion {
        val fin = hasta.coerceAtMost(datos.size)
        var pos = desde.coerceAtLeast(0)
        var frames = 0
        val salida = java.io.ByteArrayOutputStream(((fin - pos).coerceAtLeast(0)))
        var usados = pos
        while (pos < fin) {
            val largo = longitudEn(datos, pos, fin)
            if (largo == null) {
                // ¿Es un frame que todavía no termina de escribirse (o un encabezado cortado)? Se espera.
                if (fin - pos < ENCABEZADO_MINIMO && (datos[pos].toInt() and 0xFF) == 0xFF) break
                pos++ // basura: se salta
                usados = pos
                continue
            }
            if (pos + largo > fin) break // el frame sigue escribiéndose
            salida.write(datos, pos, largo)
            frames++
            pos += largo
            usados = pos
        }
        return Extraccion(frames = frames, usados = usados - desde.coerceAtLeast(0), audio = salida.toByteArray())
    }
}
