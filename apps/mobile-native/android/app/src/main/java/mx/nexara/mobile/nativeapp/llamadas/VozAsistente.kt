package mx.nexara.mobile.nativeapp.llamadas

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale

/**
 * La voz del asistente que contesta al cliente: la del propio teléfono, como en la web la del navegador. Nada pasa por
 * servicios de voz de terceros. Si el teléfono no trae voz en español, el texto se queda en pantalla y la llamada sigue.
 */
internal class VozAsistente(app: Context) {
    private val principal = Handler(Looper.getMainLooper())
    private var lista = false
    /** El teléfono no trae voz en español: solo se lee. */
    private var muda = false
    val sinVoz: Boolean get() = muda
    private var alTerminar: (() -> Unit)? = null
    /** Lo que quedó por decir mientras el teléfono preparaba la voz. */
    private var pendiente: String? = null
    private val motor: TextToSpeech = TextToSpeech(app) { estado -> principal.post { preparar(estado == TextToSpeech.SUCCESS) } }

    private fun preparar(ok: Boolean) {
        val conVoz = ok && listOf("es-MX", "es-US", "es").map(Locale::forLanguageTag).any {
            motor.setLanguage(it) >= TextToSpeech.LANG_AVAILABLE
        }
        if (!conVoz) {
            muda = true
            pendiente = null
            return terminar()
        }
        motor.setSpeechRate(1.02f)
        motor.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String?) = Unit
            override fun onDone(id: String?) = avisar()
            @Deprecated("Android 21 la sustituyó, pero sigue siendo abstracta")
            override fun onError(id: String?) = avisar()
        })
        lista = true
        pendiente?.let { hablar(it) }
        pendiente = null
    }

    fun decir(texto: String, alTerminar: () -> Unit) {
        if (muda) return alTerminar()
        this.alTerminar = alTerminar
        if (lista) hablar(texto) else pendiente = texto
    }

    private fun hablar(texto: String) {
        if (motor.speak(texto, TextToSpeech.QUEUE_FLUSH, null, "asistente") != TextToSpeech.SUCCESS) terminar()
    }

    private fun avisar() { principal.post { terminar() } }

    private fun terminar() {
        alTerminar?.invoke()
        alTerminar = null
    }

    /** El cliente empezó a hablar o la llamada cambió: se calla. */
    fun callar() {
        pendiente = null
        runCatching { motor.stop() }
        terminar()
    }

    fun cerrar() {
        callar()
        runCatching { motor.shutdown() }
    }
}
