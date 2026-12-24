package mx.nexara.mobile.nativeapp.llamadas

import android.util.Log
import io.livekit.android.room.Room
import io.livekit.android.room.track.AudioTrack
import io.livekit.android.room.track.Track
import java.nio.ByteBuffer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import livekit.org.webrtc.AudioTrackSink

/** Un tramo del audio de la llamada, listo para subirse. */
class ParteLlamada(val numero: Int, val inicioMs: Long, val duracionMs: Long, val audio: ByteArray)

/**
 * Graba la llamada para su minuta, igual que la web: mezcla tu voz y la de los demás y sube una parte por minuto; al
 * colgar, el servidor escribe la minuta. Solo la usa el aparato al que le toca ([LlamadaMinuta.meTocaGrabar]).
 *
 * Con el micrófono en silencio tu voz no entra: LiveKit deja de mandarla, pero el teléfono la sigue captando.
 */
internal class GrabadoraLlamada(
    private val sala: Room,
    private val contestadaMs: Long,
    private val conMicrofono: () -> Boolean,
    private val subir: suspend (ParteLlamada) -> Unit,
) {
    private var inicioParteMs = System.currentTimeMillis()
    private val mezcla = MezcladorLlamada(inicioParteMs)
    private val oidos = HashMap<AudioTrack, AudioTrackSink>()
    private var trabajo: Job? = null

    fun iniciar(alcance: CoroutineScope) {
        trabajo = alcance.launch {
            while (isActive) {
                oirATodos()
                if (System.currentTimeMillis() - inicioParteMs >= PARTE_MS) entregar(cortar())
                delay(1_000)
            }
        }
    }

    /** Suelta los micrófonos y entrega lo que faltaba. Se llama antes de cerrar la sala; sube aunque ya se haya colgado. */
    fun terminar(alcance: CoroutineScope) {
        trabajo?.cancel()
        oidos.forEach { (voz, oido) -> runCatching { voz.removeSink(oido) } }
        oidos.clear()
        val ultima = cortar()
        alcance.launch { entregar(ultima) }
    }

    /** Quien entra a media llamada también se graba; quien sale, se suelta. */
    private fun oirATodos() {
        val mia = sala.localParticipant.getTrackPublication(Track.Source.MICROPHONE)?.track as? AudioTrack
        val voces = buildMap<AudioTrack, String> {
            mia?.let { put(it, "yo") }
            sala.remoteParticipants.values.forEach { p ->
                p.audioTrackPublications.forEach { (publicacion, pista) ->
                    (pista as? AudioTrack)?.let { put(it, publicacion.sid) }
                }
            }
        }
        (oidos.keys - voces.keys).forEach { voz -> oidos.remove(voz)?.let { runCatching { voz.removeSink(it) } } }
        voces.forEach { (voz, clave) ->
            if (voz in oidos) return@forEach
            val oido = oido(clave, propia = voz === mia)
            runCatching { voz.addSink(oido) }.onSuccess { oidos[voz] = oido }
        }
    }

    private fun oido(clave: String, propia: Boolean) = object : AudioTrackSink {
        override fun onData(datos: ByteBuffer, bits: Int, hz: Int, canales: Int, cuadros: Int, momento: Long) {
            if (bits != 16 || (propia && !conMicrofono())) return
            mezcla.agregar(clave, MezcladorLlamada.aUnaPista(datos, canales), hz, System.currentTimeMillis())
        }
    }

    private class Tramo(val inicioMs: Long, val finMs: Long, val pcm: ShortArray)

    private fun cortar(): Tramo {
        val ahora = System.currentTimeMillis()
        return Tramo(inicioParteMs, ahora, mezcla.cortar(ahora)).also { inicioParteMs = ahora }
    }

    /** Con mala señal insiste tres veces; si no pasa, esa parte se pierde y la llamada sigue. */
    private suspend fun entregar(t: Tramo) = withContext(Dispatchers.Default) {
        if (t.finMs - t.inicioMs < MINIMO_MS) return@withContext
        val audio = CodificadorAac.codificar(t.pcm) ?: return@withContext
        val parte = ParteLlamada(
            numero = LlamadaMinuta.numeroDeParte(t.inicioMs, contestadaMs),
            inicioMs = (t.inicioMs - contestadaMs).coerceAtLeast(0),
            duracionMs = t.finMs - t.inicioMs,
            audio = audio,
        )
        repeat(INTENTOS) { i ->
            val fallo = runCatching { subir(parte) }.exceptionOrNull() ?: return@withContext
            Log.w(TAG, "Parte ${parte.numero}, intento ${i + 1}: ${fallo.message}")
            delay(2_000L * (i + 1))
        }
    }

    private companion object {
        const val TAG = "GrabadoraLlamada"
        const val PARTE_MS = 60_000L
        const val MINIMO_MS = 1_000L
        const val INTENTOS = 3
    }
}
