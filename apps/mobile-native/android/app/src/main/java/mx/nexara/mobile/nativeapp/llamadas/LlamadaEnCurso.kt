package mx.nexara.mobile.nativeapp.llamadas

import android.content.Context
import android.util.Log
import io.livekit.android.room.Room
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
    /** Las llamadas llevan minuta (Parámetros › Llamadas). */
    val minuta: Boolean = false,
    /** Este teléfono es el que la graba; si no, la graba alguien más de la llamada. */
    val grabando: Boolean = false,
    /** Lo que la IA va anotando, con lo más nuevo arriba. */
    val notas: List<String> = emptyList(),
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

    private var sala: SalaVideo? = null
    private var grabadora: GrabadoraLlamada? = null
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
        trabajos += alcance.launch { minuta(app, id) }
    }

    private suspend fun conectar(app: Context, llamada: LlamadaDto, video: Boolean) {
        val repo = LlamadasRepository(app)
        try {
            val pase = llamada.pase?.takeIf { !it.url.isNullOrBlank() && !it.token.isNullOrBlank() } ?: repo.pase(llamada.id ?: 0)
            val s = SalaVideo(alcance, ::fotoDe) { e ->
                _estado.update { it.copy(conectado = e.conectado, reconectando = e.reconectando, microfono = e.microfono, camara = e.camara, mosaico = e.mosaico) }
            }
            sala = s
            s.conectar(app, pase, microfono = true, camara = video)
            _estado.update { it.copy(conectando = false, error = null) }
            revisarGrabacion(app)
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

    private fun fotoDe(identidad: String): String? =
        _estado.value.llamada?.participantes?.firstOrNull { it.userId != null && "u:${it.userId}" == identidad }?.foto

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
                sala?.refrescar()
                revisarGrabacion(app)
            } catch (e: Exception) {
                fallos++
                if (fallos == 3) Log.w(TAG, "Sin respuesta del servidor: ${e.message}")
            }
        }
    }

    /** ¿Lleva minuta? Si sí, trae las notas de la IA cada 30 s mientras hablan (igual que la web). */
    private suspend fun minuta(app: Context, id: Long) {
        val repo = LlamadasRepository(app)
        if (!repo.minuta()) return
        _estado.update { it.copy(minuta = true) }
        revisarGrabacion(app)
        while (alcance.isActive) {
            if (_estado.value.llamada?.estado == "EN_CURSO") {
                runCatching { repo.notas(id) }.onSuccess { n -> if (n.isNotEmpty()) _estado.update { it.copy(notas = n) } }
            }
            delay(30_000)
        }
    }

    /** Graba solo un aparato: se revisa cada vez que alguien entra o sale. Si se va quien grababa, sigue el siguiente. */
    private fun revisarGrabacion(app: Context) {
        val s = _estado.value
        val r = sala?.room
        val contestada = s.contestadaMs
        val repo = LlamadasRepository(app)
        val toca = s.conectado && LlamadaMinuta.meTocaGrabar(s.llamada, repo.yoId(), s.minuta)
        if (r != null && contestada != null && toca) {
            if (grabadora != null) return
            grabadora = GrabadoraLlamada(r, contestada, { _estado.value.microfono }) { repo.subirParte(s.llamadaId, it) }
                .also { it.iniciar(alcance) }
        } else {
            if (grabadora == null) return
            soltarGrabadora()
        }
        _estado.update { it.copy(grabando = grabadora != null) }
    }

    private fun soltarGrabadora() {
        grabadora?.terminar(alcance)
        grabadora = null
    }

    /** Lo que contestó el servidor a algo que se pidió desde la pantalla (dejar pasar a alguien). */
    fun actualizar(l: LlamadaDto) {
        if (l.id == _estado.value.llamadaId && !_estado.value.terminada) _estado.update { it.copy(llamada = l) }
    }

    fun alternarMicrofono() { sala?.alternarMicrofono() }

    fun alternarCamara() { sala?.alternarCamara() }

    fun voltearCamara() { sala?.voltearCamara() }

    fun salaActual(): Room? = sala?.room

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
        // Antes de cerrar la sala: el último tramo se corta aquí y sube aunque ya se haya colgado.
        soltarGrabadora()
        trabajos.forEach { it.cancel() }
        trabajos = mutableListOf()
        sala?.cerrar()
        sala = null
        _estado.update { it.copy(conectado = false, conectando = false, terminada = true, grabando = false, mosaico = emptyList()) }
        LlamadaServicio.detener(app)
    }

    private fun contestadaMs(l: LlamadaDto): Long? = LlamadaTextos.isoAMs(l.contestadaAt)
}
