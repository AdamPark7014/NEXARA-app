package mx.nexara.mobile.nativeapp.ui.console.asistente

import android.content.Context
import android.media.MediaRecorder
import android.os.Build
import java.io.File

/**
 * Graba el dictado con `MediaRecorder` (AAC en MP4, mono, 16 kHz: voz, no música) y entrega un archivo
 * que se sube a `POST ai/voz/transcribir`. El archivo vive en la caché y se borra al subirlo o al cancelar:
 * el audio no se guarda en el teléfono ni en el servidor.
 *
 * Elegido sobre `SpeechRecognizer`: el transcriptor propio conoce los nombres de la empresa (clientes,
 * sucursales, personas) y no depende de los servicios de Google del teléfono.
 */
class GrabadorVoz(private val context: Context) {
    private var grabador: MediaRecorder? = null
    private var archivo: File? = null
    private var inicioMs = 0L
    private var cortePorTiempo: (() -> Unit)? = null

    val grabando: Boolean get() = grabador != null

    /** Milisegundos desde que empezó; 0 si no graba. */
    fun transcurridoMs(): Long = if (grabador == null) 0L else System.currentTimeMillis() - inicioMs

    /** Amplitud actual (0…32767) para las ondas; 0 si no graba. */
    fun amplitud(): Int = runCatching { grabador?.maxAmplitude ?: 0 }.getOrDefault(0)

    /** @param alLlegarAlTope se llama si se alcanzó [AsistenteIaRules.MAX_GRABACION_MS] (la grabación ya se detuvo sola). */
    fun iniciar(alLlegarAlTope: () -> Unit): Boolean {
        if (grabador != null) return false
        val destino = File(context.cacheDir, "dictado-${System.currentTimeMillis()}.m4a")
        val mr = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else @Suppress("DEPRECATION") MediaRecorder()
        return try {
            mr.setAudioSource(MediaRecorder.AudioSource.MIC)
            mr.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            mr.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            mr.setAudioChannels(1)
            mr.setAudioSamplingRate(16_000)
            mr.setAudioEncodingBitRate(48_000)
            mr.setMaxDuration(AsistenteIaRules.MAX_GRABACION_MS.toInt())
            mr.setOutputFile(destino.absolutePath)
            mr.setOnInfoListener { _, what, _ ->
                if (what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED) cortePorTiempo?.invoke()
            }
            mr.prepare()
            mr.start()
            grabador = mr
            archivo = destino
            inicioMs = System.currentTimeMillis()
            cortePorTiempo = alLlegarAlTope
            true
        } catch (e: Exception) {
            runCatching { mr.release() }
            runCatching { destino.delete() }
            false
        }
    }

    /** Termina y entrega el archivo; `null` si no había nada o falló al cerrar (grabación demasiado corta). */
    fun detener(): File? {
        val mr = grabador ?: return null
        val f = archivo
        grabador = null
        archivo = null
        cortePorTiempo = null
        return try {
            mr.stop()
            f
        } catch (e: Exception) {
            runCatching { f?.delete() }
            null
        } finally {
            runCatching { mr.release() }
        }
    }

    /** Tira la grabación sin subir nada. */
    fun cancelar() {
        detener()?.delete()
    }
}
