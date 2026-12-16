package mx.nexara.mobile.nativeapp.llamadas

import android.content.Context
import android.util.Log
import io.livekit.android.LiveKit
import io.livekit.android.events.RoomEvent
import io.livekit.android.room.Room
import io.livekit.android.room.participant.Participant
import io.livekit.android.room.track.LocalVideoTrack
import io.livekit.android.room.track.Track
import io.livekit.android.room.track.VideoTrack
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.LlamadaDto

/** Un cuadro del mosaico: una persona, con su video si lo tiene prendido. */
data class Cuadro(
    val clave: String,
    val nombre: String,
    val video: VideoTrack?,
    val local: Boolean,
    val hablando: Boolean,
)

data class SesionLlamada(
    val llamadaId: Long = 0,
    val llamada: LlamadaDto? = null,
    val conectando: Boolean = false,
    val conectado: Boolean = false,
    val reconectando: Boolean = false,
    val error: String? = null,
    val microfono: Boolean = true,
    val camara: Boolean = false,
    val mosaico: List<Cuadro> = emptyList(),
    val contestadaMs: Long? = null,
    val terminada: Boolean = false,
)

/**
 * La llamada en curso vive aquí, no en la pantalla: si el usuario sale a otra app, el audio sigue (con el servicio
 * en primer plano [LlamadaServicio]) y al volver la pantalla retoma el mismo estado. Una llamada a la vez.
 */
object LlamadaEnCurso {
    private const val TAG = "LlamadaEnCurso"
    private val alcance = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val _estado = MutableStateFlow(SesionLlamada())
    val estado: StateFlow<SesionLlamada> = _estado

    private var room: Room? = null
    private var trabajos = mutableListOf<Job>()

    fun activa(): Boolean = _estado.value.llamadaId > 0 && !_estado.value.terminada

    /** Entra a la sala con la llamada que devolvió el servidor (contestar, llamar o entrar a la reunión). */
    fun entrar(context: Context, llamada: LlamadaDto) {
        val id = llamada.id ?: return
        if (_estado.value.llamadaId == id && (_estado.value.conectado || _estado.value.conectando)) {
            _estado.update { it.copy(llamada = llamada) }
            return
        }
        if (activa()) terminar(context)
        val app = context.applicationContext
        val video = llamada.video == true
        _estado.value = SesionLlamada(llamadaId = id, llamada = llamada, conectando = true, camara = video, contestadaMs = contestadaMs(llamada))
        LlamadaServicio.iniciar(app, id, LlamadaTextos.titulo(llamada, LlamadasRepository(app).yoId()), video)
        trabajos += alcance.launch { conectar(app, llamada, video) }
        trabajos += alcance.launch { seguir(app, id) }
    }

    private suspend fun conectar(app: Context, llamada: LlamadaDto, video: Boolean) {
        val repo = LlamadasRepository(app)
        try {
            val pase = llamada.pase?.takeIf { !it.url.isNullOrBlank() && !it.token.isNullOrBlank() } ?: repo.pase(llamada.id ?: 0)
            val r = LiveKit.create(app)
            room = r
            trabajos += alcance.launch { escuchar(r) }
            r.connect(pase.url.orEmpty(), pase.token.orEmpty())
            r.localParticipant.setMicrophoneEnabled(true)
            if (video) runCatching { r.localParticipant.setCameraEnabled(true) }
            _estado.update { it.copy(conectando = false, conectado = true, error = null) }
            refrescarMosaico()
        } catch (e: Exception) {
            Log.w(TAG, "No se pudo conectar: ${e.message}")
            _estado.update {
                it.copy(
                    conectando = false,
                    error = if (e.message?.contains("503") == true) "El servidor de video aún no está listo." else "No se pudo conectar el audio. Revisa tu señal.",
                )
            }
        }
    }

    private suspend fun escuchar(r: Room) {
        r.events.events.collect { e ->
            when (e) {
                is RoomEvent.Reconnecting -> _estado.update { it.copy(reconectando = true) }
                is RoomEvent.Reconnected -> _estado.update { it.copy(reconectando = false) }
                is RoomEvent.Disconnected -> _estado.update { it.copy(conectado = false) }
                else -> Unit
            }
            refrescarMosaico()
        }
    }

    /** El servidor manda: quién está, si ya contestaron, si terminó. Cada 3 s (sin socket en la app). */
    private suspend fun seguir(app: Context, id: Long) {
        val repo = LlamadasRepository(app)
        var fallos = 0
        while (alcance.isActive && _estado.value.llamadaId == id && !_estado.value.terminada) {
            delay(3_000)
            try {
                val l = repo.activas().firstOrNull { it.id == id }
                fallos = 0
                if (l == null || l.estado == "TERMINADA" || l.estado == "PERDIDA" || l.yo?.estado == "SALIO") {
                    cerrarLocal(app)
                    return
                }
                _estado.update { it.copy(llamada = l, contestadaMs = contestadaMs(l) ?: it.contestadaMs) }
            } catch (e: Exception) {
                fallos++
                if (fallos == 3) Log.w(TAG, "Sin respuesta del servidor: ${e.message}")
            }
        }
    }

    private fun refrescarMosaico() {
        val r = room ?: return
        val hablan = r.activeSpeakers.mapNotNull { it.identity?.value }.toSet()
        val local = r.localParticipant
        val cuadros = mutableListOf(cuadro(local, "Tú", true, hablan))
        r.remoteParticipants.values.forEach { p -> cuadros += cuadro(p, p.name ?: "Invitado", false, hablan) }
        _estado.update { it.copy(mosaico = cuadros) }
    }

    private fun cuadro(p: Participant, nombre: String, local: Boolean, hablan: Set<String>): Cuadro {
        val pub = p.getTrackPublication(Track.Source.CAMERA)
        val track = pub?.takeIf { !it.muted }?.track as? VideoTrack
        return Cuadro(p.identity?.value ?: nombre, nombre, track, local, p.identity?.value in hablan)
    }

    fun alternarMicrofono() {
        val r = room ?: return
        val nuevo = !_estado.value.microfono
        _estado.update { it.copy(microfono = nuevo) }
        alcance.launch { runCatching { r.localParticipant.setMicrophoneEnabled(nuevo) } }
    }

    fun alternarCamara() {
        val r = room ?: return
        val nuevo = !_estado.value.camara
        _estado.update { it.copy(camara = nuevo) }
        alcance.launch {
            runCatching { r.localParticipant.setCameraEnabled(nuevo) }
            refrescarMosaico()
        }
    }

    fun voltearCamara() {
        val t = room?.localParticipant?.getTrackPublication(Track.Source.CAMERA)?.track as? LocalVideoTrack ?: return
        runCatching { t.switchCamera() }
    }

    fun salaActual(): Room? = room

    /** Colgar: avisa al servidor y suelta todo. */
    fun colgar(context: Context) {
        val id = _estado.value.llamadaId
        val app = context.applicationContext
        cerrarLocal(app)
        if (id > 0) CoroutineScope(Dispatchers.IO).launch { runCatching { LlamadasRepository(app).colgar(id) } }
    }

    /** Ya colgó (desde la notificación) o terminó en el servidor. */
    fun terminar(context: Context) = cerrarLocal(context.applicationContext)

    private fun cerrarLocal(app: Context) {
        trabajos.forEach { it.cancel() }
        trabajos = mutableListOf()
        room?.let { r ->
            runCatching { r.disconnect() }
            runCatching { r.release() }
        }
        room = null
        _estado.update { it.copy(conectado = false, conectando = false, terminada = true, mosaico = emptyList()) }
        LlamadaServicio.detener(app)
    }

    private fun contestadaMs(l: LlamadaDto): Long? = LlamadaTextos.isoAMs(l.contestadaAt)
}
