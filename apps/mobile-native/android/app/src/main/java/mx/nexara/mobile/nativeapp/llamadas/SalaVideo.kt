package mx.nexara.mobile.nativeapp.llamadas

import android.content.Context
import io.livekit.android.LiveKit
import io.livekit.android.events.RoomEvent
import io.livekit.android.room.Room
import io.livekit.android.room.participant.Participant
import io.livekit.android.room.track.LocalVideoTrack
import io.livekit.android.room.track.Track
import io.livekit.android.room.track.VideoTrack
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.PaseDto

/** Un cuadro del mosaico: una persona, con su video si lo tiene prendido. */
data class Cuadro(
    val clave: String,
    val nombre: String,
    val video: VideoTrack?,
    val local: Boolean,
    val hablando: Boolean,
    val foto: String? = null,
)

data class EstadoSala(
    val conectado: Boolean = false,
    val reconectando: Boolean = false,
    val microfono: Boolean = true,
    val camara: Boolean = false,
    val mosaico: List<Cuadro> = emptyList(),
)

/**
 * La sala de audio y video de una llamada: conectar, micrófono, cámara y a quién se ve. La usan por igual la llamada
 * del equipo ([LlamadaEnCurso]) y la del cliente en su portal ([LlamadaClienteEnCurso]). Se usa desde el hilo principal.
 */
internal class SalaVideo(
    private val alcance: CoroutineScope,
    /** La foto de quien está en la sala, por como lo identifica el servidor («u:12» el personal). */
    private val foto: (String) -> String? = { null },
    private val alCambiar: (EstadoSala) -> Unit,
) {
    var room: Room? = null
        private set
    private var estado = EstadoSala()
    private var oyente: Job? = null

    private fun poner(cambio: (EstadoSala) -> EstadoSala) {
        estado = cambio(estado)
        alCambiar(estado)
    }

    /** Conecta y prende el micrófono (y la cámara si es videollamada). Si no se puede, lanza la excepción de LiveKit. */
    suspend fun conectar(app: Context, pase: PaseDto, microfono: Boolean, camara: Boolean) {
        poner { it.copy(microfono = microfono, camara = camara) }
        val r = LiveKit.create(app)
        room = r
        oyente = alcance.launch { escuchar(r) }
        r.connect(pase.url.orEmpty(), pase.token.orEmpty())
        if (microfono) r.localParticipant.setMicrophoneEnabled(true)
        if (camara) runCatching { r.localParticipant.setCameraEnabled(true) }
        poner { it.copy(conectado = true) }
        refrescar()
    }

    private suspend fun escuchar(r: Room) {
        r.events.events.collect { e ->
            when (e) {
                is RoomEvent.Reconnecting -> poner { it.copy(reconectando = true) }
                is RoomEvent.Reconnected -> poner { it.copy(reconectando = false) }
                is RoomEvent.Disconnected -> poner { it.copy(conectado = false) }
                else -> Unit
            }
            refrescar()
        }
    }

    fun refrescar() {
        val r = room ?: return
        val hablan = r.activeSpeakers.mapNotNull { it.identity?.value }.toSet()
        val cuadros = listOf(cuadro(r.localParticipant, "Tú", true, hablan)) +
            r.remoteParticipants.values.map { p -> cuadro(p, p.name ?: "Invitado", false, hablan) }
        poner { it.copy(mosaico = cuadros) }
    }

    private fun cuadro(p: Participant, nombre: String, local: Boolean, hablan: Set<String>): Cuadro {
        val pub = p.getTrackPublication(Track.Source.CAMERA)
        val track = pub?.takeIf { !it.muted }?.track as? VideoTrack
        val identidad = p.identity?.value
        return Cuadro(identidad ?: nombre, nombre, track, local, identidad in hablan, identidad?.let(foto))
    }

    fun alternarMicrofono() {
        val r = room ?: return
        val nuevo = !estado.microfono
        poner { it.copy(microfono = nuevo) }
        alcance.launch { runCatching { r.localParticipant.setMicrophoneEnabled(nuevo) } }
    }

    fun alternarCamara() {
        val r = room ?: return
        val nuevo = !estado.camara
        poner { it.copy(camara = nuevo) }
        alcance.launch {
            // Otra app la tiene ocupada o falta el permiso: el botón no se queda diciendo que está prendida.
            runCatching { r.localParticipant.setCameraEnabled(nuevo) }.onFailure { poner { it.copy(camara = !nuevo) } }
            refrescar()
        }
    }

    fun voltearCamara() {
        val t = room?.localParticipant?.getTrackPublication(Track.Source.CAMERA)?.track as? LocalVideoTrack ?: return
        runCatching { t.switchCamera() }
    }

    fun cerrar() {
        oyente?.cancel()
        oyente = null
        room?.let { r ->
            runCatching { r.disconnect() }
            runCatching { r.release() }
        }
        room = null
    }
}
