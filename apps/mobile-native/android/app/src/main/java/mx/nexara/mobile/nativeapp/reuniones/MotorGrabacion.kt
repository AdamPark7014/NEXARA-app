package mx.nexara.mobile.nativeapp.reuniones

import android.content.Context
import android.media.MediaRecorder
import android.os.Build
import android.os.SystemClock
import java.io.File
import java.io.RandomAccessFile

/**
 * El micrófono de la junta. UN solo `MediaRecorder` graba AAC «ADTS» (16 kHz, mono, 48 kbps: voz) a un archivo
 * crudo; [tic] va leyendo lo que se agrega y se lo da al [CortadorPartes], que lo corta en partes de ~20 s sin huecos.
 * Esa forma de grabar se eligió sobre abrir un grabador por parte (se perdían palabras en cada corte) y sobre MP4
 * (no se puede leer ni cortar mientras se escribe).
 *
 * Pausar = cerrar el segmento (lo grabado sale como parte) y abrir otro al reanudar; no depende de
 * `MediaRecorder.pause()`, que en ADTS no es confiable. Si el sistema corta el micrófono (una llamada, otra app)
 * [huboError] avisa y el servicio abre un segmento nuevo.
 *
 * Solo toca el micrófono y el disco. Los hilos y los reintentos los lleva `GrabacionServicio`.
 */
class MotorGrabacion(
    private val contexto: Context,
    private val carpeta: File,
    baseParte: Int,
    private val baseMs: Long,
    alCerrarParte: (ColaPartes.Parte) -> Unit,
) {
    private val cortador = CortadorPartes(carpeta, baseParte, baseMs, alCerrarParte)
    private var grabador: MediaRecorder? = null
    private var crudo: File? = null
    private var leidos = 0L
    private var msSegmentosCerrados = 0L
    private var inicioSegmento = 0L

    @Volatile
    var huboError: Boolean = false
        private set

    val grabando: Boolean get() = grabador != null

    /** Última parte cerrada: con esto se sabe desde dónde seguir. */
    val ultimaParte: Int get() = cortador.ultimaParte

    /** Lo que lleva la junta contando lo que ya estaba en el servidor. */
    fun transcurridoMs(): Long {
        val enCurso = if (grabador != null) SystemClock.elapsedRealtime() - inicioSegmento else 0L
        return baseMs + msSegmentosCerrados + enCurso
    }

    /** Amplitud actual (0…32767); 0 si no graba o si el micrófono no entrega nada. */
    fun amplitud(): Int = runCatching { grabador?.maxAmplitude ?: 0 }.getOrDefault(0)

    /** Abre un segmento nuevo. `false` si el micrófono no se pudo abrir (otra app lo usa, una llamada…). */
    fun iniciarSegmento(): Boolean {
        if (grabador != null) return true
        carpeta.mkdirs()
        val destino = File(carpeta, "${CortadorPartes.PREFIJO_CRUDO}${System.currentTimeMillis()}.aac")
        val mr = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(contexto) else @Suppress("DEPRECATION") MediaRecorder()
        return try {
            mr.setAudioSource(MediaRecorder.AudioSource.MIC)
            mr.setOutputFormat(MediaRecorder.OutputFormat.AAC_ADTS)
            mr.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            mr.setAudioChannels(1)
            mr.setAudioSamplingRate(AdtsPartidor.MUESTREO_HZ)
            mr.setAudioEncodingBitRate(48_000)
            mr.setOutputFile(destino.absolutePath)
            mr.setOnErrorListener { _, _, _ -> huboError = true }
            mr.setOnInfoListener { _, _, _ -> }
            mr.prepare()
            mr.start()
            grabador = mr
            crudo = destino
            leidos = 0L
            huboError = false
            inicioSegmento = SystemClock.elapsedRealtime()
            true
        } catch (e: Exception) {
            runCatching { mr.release() }
            runCatching { destino.delete() }
            false
        }
    }

    /** Lee lo que el grabador escribió desde la última vez y corta partes. Se llama unas 5 veces por segundo. */
    fun tic() {
        val archivo = crudo ?: return
        val disponible = archivo.length() - leidos
        if (disponible <= 0) return
        val bufer = ByteArray(disponible.coerceAtMost(MAX_LECTURA).toInt())
        val leido = runCatching {
            RandomAccessFile(archivo, "r").use { f ->
                f.seek(leidos)
                f.read(bufer)
            }
        }.getOrDefault(-1)
        if (leido <= 0) return
        leidos += leido
        cortador.alimentar(bufer, leido)
    }

    /**
     * Cierra el segmento: detiene el grabador, lee lo último que escribió y deja todo como partes. Seguro de llamar
     * sin segmento abierto.
     */
    fun detenerSegmento() {
        val mr = grabador
        val archivo = crudo
        if (mr != null) {
            msSegmentosCerrados += SystemClock.elapsedRealtime() - inicioSegmento
            grabador = null
            runCatching { mr.stop() } // «stop failed» si no llegó audio: lo ya escrito se rescata igual
            runCatching { mr.release() }
        }
        if (archivo != null) {
            // El grabador termina de escribir al parar: se lee hasta el final antes de cortar.
            while (archivo.length() > leidos) {
                val antes = leidos
                tic()
                if (leidos == antes) break
            }
            cortador.cerrar()
            runCatching { archivo.delete() }
            crudo = null
            leidos = 0L
        } else {
            cortador.cerrar()
        }
    }

    private companion object {
        const val MAX_LECTURA = 256 * 1024L
    }
}
