package mx.nexara.mobile.nativeapp.reuniones

/**
 * La cola de partes de audio por subir, sin Android (se prueba en la JVM: `ColaPartesTest`). Misma política que la web
 * (`useMotorGrabacion.ts`): las partes se suben EN ORDEN; si falla la red se reintenta sola (3 s, 6 s… hasta 30 s) y
 * lo que el servidor rechaza de plano (p. ej. «ya concluyó») no se reintenta.
 *
 * Cada parte vive como un archivo en el teléfono hasta que el servidor la recibe, y su nombre lleva todo lo que hace
 * falta para subirla: así lo que quedó sin subir sobrevive a que la app se cierre o a que se acabe la señal.
 */
object ColaPartes {
    private const val PREFIJO = "parte-"
    const val EXTENSION = "aac"

    /** Tipo de contenido que ya acepta el servidor (`extensionAudio('audio/aac')`). */
    const val MIME = "audio/aac"

    /** Una parte lista para subir: su número en la grabación, dónde empieza y cuánto dura. */
    data class Parte(val numero: Int, val inicioMs: Long, val duracionMs: Long) {
        init {
            require(numero >= 1) { "El número de parte empieza en 1" }
        }

        /** `parte-0007-i00123456-d20000.aac` */
        val nombreArchivo: String get() = "%s%04d-i%d-d%d.%s".format(PREFIJO, numero, inicioMs, duracionMs, EXTENSION)

        /** Con este nombre llega a la API (`parte-7.aac`), como en la web. */
        val nombreSubida: String get() = "parte-$numero.$EXTENSION"
    }

    private val PATRON = Regex("""^parte-(\d{4,5})-i(\d+)-d(\d+)\.aac$""")

    /** Lo contrario de [Parte.nombreArchivo]; `null` si el archivo no es una parte nuestra. */
    fun leer(nombre: String): Parte? {
        val m = PATRON.matchEntire(nombre) ?: return null
        val numero = m.groupValues[1].toIntOrNull() ?: return null
        val inicio = m.groupValues[2].toLongOrNull() ?: return null
        val duracion = m.groupValues[3].toLongOrNull() ?: return null
        return if (numero >= 1) Parte(numero, inicio, duracion) else null
    }

    /** Las partes que hay en una carpeta, en el orden en que se suben. */
    fun ordenar(nombres: List<String>): List<Parte> = nombres.mapNotNull(::leer).sortedBy { it.numero }

    /** Qué hacer con una parte según lo que contestó el servidor. */
    enum class Veredicto { REINTENTAR, DESCARTAR }

    /**
     * [status] = código HTTP, o `null` si no hubo respuesta (sin señal, se cortó). La web reintenta todo menos los 4xx,
     * y de esos sí 408 y 429. Aquí además NO se tira la parte con un 401: la sesión se renueva sola y lo grabado es
     * irrepetible, así que mejor esperar que perderlo.
     */
    fun veredicto(status: Int?): Veredicto = when {
        status == null -> Veredicto.REINTENTAR
        status == 401 || status == 408 || status == 429 -> Veredicto.REINTENTAR
        status in 400..499 -> Veredicto.DESCARTAR
        else -> Veredicto.REINTENTAR
    }

    private const val ESPERA_INICIAL_MS = 3_000L
    private const val ESPERA_MAXIMA_MS = 30_000L

    /** Espera antes del reintento número [fallos] (1 = el primero): 3 s, 6 s, 12 s, 24 s, 30 s… */
    fun esperaTrasFallo(fallos: Int): Long {
        var espera = ESPERA_INICIAL_MS
        repeat((fallos - 1).coerceAtLeast(0)) { espera = (espera * 2).coerceAtMost(ESPERA_MAXIMA_MS) }
        return espera
    }

    /**
     * Desde dónde seguir al retomar una grabación: lo que ya tiene el servidor [servidorUltima] y [servidorMs] y lo
     * que quedó sin subir en el teléfono [enDisco]. Se sigue después de lo más lejano de los dos, para no repetir un
     * número de parte (el servidor reemplazaría la anterior).
     */
    data class Base(val parte: Int, val ms: Long)

    fun base(servidorUltima: Int, servidorMs: Long, enDisco: List<Parte>): Base {
        val ultimaDisco = enDisco.maxOfOrNull { it.numero } ?: 0
        val msDisco = enDisco.maxOfOrNull { it.inicioMs + it.duracionMs } ?: 0L
        return Base(parte = maxOf(servidorUltima, ultimaDisco).coerceAtLeast(0), ms = maxOf(servidorMs, msDisco).coerceAtLeast(0L))
    }

    /** «3 partes por subir» / «1 parte por subir». */
    fun textoPendientes(n: Int): String = if (n == 1) "1 parte por subir" else "$n partes por subir"
}
