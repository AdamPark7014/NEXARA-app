package mx.nexara.mobile.nativeapp.reuniones

import java.io.ByteArrayOutputStream
import java.io.File

/**
 * Convierte el chorro de audio AAC (ADTS) que sale del micrófono en las partes de ~20 s que se suben, sin tocar
 * Android (se prueba en la JVM: `CortadorPartesTest`).
 *
 *  - [alimentar] recibe los bytes nuevos tal como lleguen (de cualquier tamaño, a media frame incluso).
 *  - Cada [PARTE_MS] de audio se cierra una parte: un archivo `.aac` completo, escrito primero con nombre temporal y
 *    luego renombrado, para que quien sube nunca vea una parte a medias.
 *  - [cerrar] guarda lo que quede como última parte (al pausar, al terminar o al recuperar un archivo de una
 *    grabación que se cortó).
 *
 * Los números de parte siguen los del servidor (`baseParte`) y el inicio de cada una lleva `baseMs` + el audio ya
 * cortado: la grabación que se retoma no pisa lo que ya había (el servidor reemplaza una parte con el mismo número).
 */
class CortadorPartes(
    private val carpeta: File,
    baseParte: Int,
    private val baseMs: Long,
    private val alCerrarParte: (ColaPartes.Parte) -> Unit,
    private val parteMs: Long = PARTE_MS,
) {
    private var siguienteNumero = baseParte + 1
    private var audioCortadoMs = 0L
    private var sobrante = ByteArray(0)
    private var actual = ByteArrayOutputStream()
    private var framesActual = 0

    init {
        carpeta.mkdirs()
    }

    /** Audio ya entregado en partes o por entregar (en milisegundos de audio, sin contar la base). */
    val audioMs: Long get() = audioCortadoMs + AdtsPartidor.duracionDe(framesActual)

    /** Última parte cerrada (0 si no se ha cerrado ninguna): de aquí sigue una grabación retomada. */
    val ultimaParte: Int get() = siguienteNumero - 1

    fun alimentar(nuevos: ByteArray, largo: Int = nuevos.size) {
        if (largo <= 0) return
        val juntos = if (sobrante.isEmpty()) nuevos.copyOf(largo) else sobrante + nuevos.copyOf(largo)
        val e = AdtsPartidor.extraer(juntos)
        sobrante = if (e.usados < juntos.size) juntos.copyOfRange(e.usados, juntos.size) else ByteArray(0)
        // Una frase de basura sin encabezado nunca debe crecer sin tope.
        if (sobrante.size > TOPE_SOBRANTE) sobrante = ByteArray(0)
        if (e.frames == 0) return
        actual.write(e.audio)
        framesActual += e.frames
        if (AdtsPartidor.duracionDe(framesActual) >= parteMs) cerrarParte()
    }

    /** Cierra lo que haya como parte final y descarta el resto a medias: el siguiente archivo crudo empieza limpio. */
    fun cerrar() {
        cerrarParte()
        sobrante = ByteArray(0)
    }

    private fun cerrarParte() {
        if (framesActual == 0) return
        val duracion = AdtsPartidor.duracionDe(framesActual)
        val parte = ColaPartes.Parte(numero = siguienteNumero, inicioMs = baseMs + audioCortadoMs, duracionMs = duracion)
        val temporal = File(carpeta, ".${parte.nombreArchivo}.tmp")
        temporal.outputStream().use { it.write(actual.toByteArray()) }
        val destino = File(carpeta, parte.nombreArchivo)
        if (destino.exists()) destino.delete()
        check(temporal.renameTo(destino)) { "No se pudo guardar la parte ${parte.numero}" }
        siguienteNumero++
        audioCortadoMs += duracion
        actual = ByteArrayOutputStream()
        framesActual = 0
        alCerrarParte(parte)
    }

    companion object {
        /** Igual que la web (`PARTE_MS` de `useMotorGrabacion.ts`). */
        const val PARTE_MS = 20_000L

        private const val TOPE_SOBRANTE = 64 * 1024

        /** Prefijo del archivo crudo que escribe el grabador mientras graba. */
        const val PREFIJO_CRUDO = "crudo-"

        /** Los archivos crudos que quedaron en la carpeta (la app se cerró en medio de una grabación). */
        fun crudosEn(carpeta: File): List<File> =
            carpeta.listFiles { f -> f.isFile && f.name.startsWith(PREFIJO_CRUDO) && f.name.endsWith(".aac") }
                ?.sortedBy { it.name }.orEmpty()

        /**
         * Rescata el audio de los archivos crudos que dejó una grabación cortada (se acabó la batería, el sistema
         * cerró la app): los corta en partes y los borra. Devuelve las partes creadas.
         */
        fun recuperar(carpeta: File, baseParte: Int, baseMs: Long): List<ColaPartes.Parte> {
            val crudos = crudosEn(carpeta)
            if (crudos.isEmpty()) return emptyList()
            val creadas = mutableListOf<ColaPartes.Parte>()
            val cortador = CortadorPartes(carpeta, baseParte, baseMs, { creadas += it })
            for (crudo in crudos) {
                crudo.inputStream().use { entrada ->
                    val bufer = ByteArray(16 * 1024)
                    while (true) {
                        val n = entrada.read(bufer)
                        if (n <= 0) break
                        cortador.alimentar(bufer, n)
                    }
                }
                cortador.cerrar()
                crudo.delete()
            }
            return creadas
        }
    }
}
