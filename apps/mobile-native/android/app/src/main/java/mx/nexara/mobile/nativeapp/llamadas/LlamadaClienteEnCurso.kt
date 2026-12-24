package mx.nexara.mobile.nativeapp.llamadas

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.util.Log
import androidx.core.content.ContextCompat
import io.livekit.android.room.Room
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.EntradaPortalDto
import mx.nexara.mobile.nativeapp.data.api.LlamadaClienteDto
import mx.nexara.mobile.nativeapp.data.api.PaseDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.ui.console.asistente.GrabadorVoz

data class SesionCliente(
    /** Hay una llamada o una videollamada abierta. */
    val abierta: Boolean = false,
    val llamada: LlamadaClienteDto? = null,
    /** El título de la videollamada a la que lo invitaron; `null` si es «Llamar a NEXARA». */
    val reunion: String? = null,
    /** Lo último que dijo el asistente. */
    val dice: String = "",
    val botones: Boolean = false,
    val pensando: Boolean = false,
    /** El asistente está hablando. */
    val hablando: Boolean = false,
    /** Se está grabando lo que dice el cliente. */
    val escuchando: Boolean = false,
    val error: String? = null,
    val sala: EstadoSala = EstadoSala(),
    /** Desde cuándo habla con una persona, para el reloj. */
    val desdeMs: Long? = null,
    /** Cómo terminó una videollamada con invitación. */
    val fin: String? = null,
) {
    val fase: FaseCliente
        get() = when {
            fin != null -> FaseCliente.FIN
            reunion != null -> if (sala.conectado || sala.reconectando) FaseCliente.HABLANDO else FaseCliente.COMUNICANDO
            else -> LlamadaClienteRules.fase(llamada)
        }
}

/**
 * La llamada del cliente desde su portal. Contesta el asistente (voz o texto), lo pasa al área y, en cuanto alguien
 * contesta, hablan. También entra a las videollamadas a las que invitaron a su cuenta. Vive aquí y no en la pantalla,
 * igual que la del equipo ([LlamadaEnCurso]): si sale a otra app, la plática sigue.
 */
object LlamadaClienteEnCurso {
    private const val TAG = "LlamadaCliente"
    private val alcance = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val _estado = MutableStateFlow(SesionCliente())
    val estado: StateFlow<SesionCliente> = _estado

    private var sala: SalaVideo? = null
    private var voz: VozAsistente? = null
    private var microfono: GrabadorVoz? = null
    private var entrada: EntradaPortalDto? = null
    private var trabajos = mutableListOf<Job>()
    private var sondeo: Job? = null
    private var corte: Job? = null

    // ── Llamar a NEXARA ──────────────────────────────────────────────────────────────────────────

    fun llamar(context: Context) {
        if (_estado.value.abierta) return
        val app = context.applicationContext
        _estado.value = SesionCliente(abierta = true, pensando = true)
        voz = VozAsistente(app)
        turno(app, "No se pudo llamar.") { iniciar() }
    }

    fun decir(context: Context, texto: String) {
        val id = _estado.value.llamada?.id ?: return
        if (texto.isBlank() || _estado.value.pensando) return
        voz?.callar()
        turno(context.applicationContext, "No le entendí, ¿me lo repite?") { decir(id, texto.trim()) }
    }

    /** Toca para hablar y toca al terminar; a los 20 segundos se manda solo. */
    fun alternarHabla(context: Context) {
        val app = context.applicationContext
        if (_estado.value.escuchando) return terminarDeHablar(app)
        if (_estado.value.pensando || _estado.value.llamada?.id == null) return
        voz?.callar()
        val g = GrabadorVoz(app)
        if (!g.iniciar { alcance.launch { terminarDeHablar(app) } }) {
            _estado.update { it.copy(error = "Permita el micrófono, o escriba lo que necesita.") }
            return
        }
        microfono = g
        _estado.update { it.copy(escuchando = true, error = null) }
        corte = alcance.launch {
            delay(LlamadaClienteRules.MAX_HABLA_MS)
            terminarDeHablar(app)
        }
    }

    private fun terminarDeHablar(app: Context) {
        val g = microfono ?: return
        microfono = null
        _estado.update { it.copy(escuchando = false) }
        val audio = g.detener()
        val id = _estado.value.llamada?.id
        if (audio != null && id != null) {
            turno(app, "No le escuché, ¿me lo repite?") { decir(id, audio) }
        }
        // Al final: puede ser este mismo trabajo el que llegó a los 20 segundos.
        corte?.cancel()
        corte = null
    }

    fun elegir(context: Context, carril: String) {
        val id = _estado.value.llamada?.id ?: return
        if (_estado.value.pensando) return
        voz?.callar()
        turno(context.applicationContext, "No se pudo.") { carril(id, carril) }
        _estado.update { it.copy(botones = false) }
    }

    /** Un paso con el asistente: pide al servidor, enseña y dice lo que contestó. */
    private fun turno(app: Context, siFalla: String, paso: suspend LlamadaClienteRepository.() -> LlamadaClienteDto) {
        _estado.update { it.copy(pensando = true, error = null) }
        trabajos += alcance.launch {
            try {
                recibir(app, LlamadaClienteRepository(app).paso())
            } catch (e: Exception) {
                _estado.update { it.copy(error = e.toUserMessage(siFalla)) }
            } finally {
                _estado.update { it.copy(pensando = false) }
            }
        }
    }

    private fun recibir(app: Context, l: LlamadaClienteDto) {
        val pase = l.pase ?: _estado.value.llamada?.pase
        _estado.update {
            it.copy(
                llamada = l.copy(pase = pase),
                botones = l.botones ?: it.botones,
                desdeMs = it.desdeMs ?: System.currentTimeMillis().takeIf { l.estado == "EN_CURSO" },
            )
        }
        l.respuesta?.takeIf { it.isNotBlank() }?.let { r ->
            _estado.update { it.copy(dice = r, hablando = true) }
            voz?.decir(r) { _estado.update { it.copy(hablando = false) } }
        }
        when (_estado.value.fase) {
            // Mientras le suena al equipo el cliente ya está dentro de la sala: en cuanto contestan, empiezan a hablar.
            FaseCliente.COMUNICANDO, FaseCliente.HABLANDO -> pase?.let { conectar(app, it, l.id ?: 0, "NEXARA", video = l.video == true) }
            FaseCliente.FIN -> soltarSala(app)
            FaseCliente.ASISTENTE -> Unit
        }
        if (l.estado == "SONANDO" || l.estado == "EN_CURSO") sondear(app, l.id ?: return)
    }

    /** Mientras suena o están hablando: cada 2 s quién contestó y si terminó. */
    private fun sondear(app: Context, id: Long) {
        if (sondeo?.isActive == true) return
        sondeo = alcance.launch {
            val repo = LlamadaClienteRepository(app)
            while (LlamadaClienteRules.sigue(_estado.value.llamada)) {
                delay(2_000)
                // Sin señal un momento: se vuelve a preguntar, la llamada no se corta por eso.
                runCatching { repo.estado(id) }.onSuccess { recibir(app, it) }
            }
        }
    }

    // ── Videollamada con invitación ──────────────────────────────────────────────────────────────

    /** «Entrar a la videollamada» del portal: pasa directo, sin sala de espera ni pedir nombre. */
    fun entrar(context: Context, codigo: String, titulo: String) {
        if (_estado.value.abierta) return
        val app = context.applicationContext
        _estado.value = SesionCliente(abierta = true, reunion = titulo, pensando = true)
        trabajos += alcance.launch {
            val repo = LlamadaClienteRepository(app)
            val e = try {
                repo.entrarInvitacion(codigo)
            } catch (x: Exception) {
                _estado.update { it.copy(pensando = false, fin = x.toUserMessage("No se pudo entrar. Intenta de nuevo.")) }
                return@launch
            }
            entrada = e
            seguirReunion(app, repo, e, titulo)
        }
    }

    private suspend fun seguirReunion(app: Context, repo: LlamadaClienteRepository, e: EntradaPortalDto, titulo: String) {
        val codigo = e.codigo ?: return
        val p = e.participanteId ?: return
        val clave = e.clave ?: return
        while (_estado.value.fin == null) {
            runCatching { repo.estadoSala(codigo, p, clave) }.onSuccess { s ->
                when {
                    s.terminada == true -> terminarReunion(app, "La reunión terminó.")
                    s.estado == "RECHAZO" -> terminarReunion(app, "No te dejaron pasar a esta reunión.")
                    s.estado == "DENTRO" && !s.url.isNullOrBlank() && !s.token.isNullOrBlank() -> {
                        _estado.update { it.copy(pensando = false) }
                        conectar(app, PaseDto(s.url, s.token), p, titulo, video = true)
                    }
                }
            }
            delay(3_000)
        }
    }

    private fun terminarReunion(app: Context, fin: String) {
        soltarSala(app)
        _estado.update { it.copy(fin = fin, pensando = false) }
    }

    // ── Sala ─────────────────────────────────────────────────────────────────────────────────────

    private fun conectar(app: Context, pase: PaseDto, id: Long, titulo: String, video: Boolean) {
        if (sala != null) return
        val conMicrofono = tiene(app, Manifest.permission.RECORD_AUDIO)
        val conCamara = video && tiene(app, Manifest.permission.CAMERA)
        val s = SalaVideo(alcance) { e -> _estado.update { it.copy(sala = e) } }
        sala = s
        // El servicio de micrófono solo puede empezar con el permiso dado.
        if (conMicrofono) LlamadaServicio.iniciar(app, id.coerceAtLeast(1), titulo, conCamara, cliente = true)
        trabajos += alcance.launch {
            try {
                s.conectar(app, pase, microfono = conMicrofono, camara = conCamara)
                _estado.update {
                    it.copy(
                        desdeMs = it.desdeMs ?: System.currentTimeMillis().takeIf { _ -> it.reunion != null },
                        error = if (conMicrofono) null else "Sin permiso de micrófono no se le escucha. Actívelo en Ajustes › Apps › NEXARA.",
                    )
                }
            } catch (e: Exception) {
                Log.w(TAG, "No se pudo conectar: ${e.message}")
                _estado.update { it.copy(error = "No se pudo conectar el audio. Revise su señal.") }
                // El siguiente aviso del servidor vuelve a intentar.
                if (sala === s) {
                    s.cerrar()
                    sala = null
                }
            }
        }
    }

    private fun tiene(app: Context, permiso: String) = ContextCompat.checkSelfPermission(app, permiso) == PackageManager.PERMISSION_GRANTED

    fun alternarMicrofono() { sala?.alternarMicrofono() }

    fun alternarCamara() { sala?.alternarCamara() }

    fun voltearCamara() { sala?.voltearCamara() }

    fun salaActual(): Room? = sala?.room

    private fun soltarSala(app: Context) {
        sala?.cerrar()
        sala = null
        _estado.update { it.copy(sala = EstadoSala()) }
        LlamadaServicio.detener(app)
    }

    /** Colgar o cerrar: avisa al servidor si seguía viva y suelta todo. */
    fun colgar(context: Context) {
        val app = context.applicationContext
        val s = _estado.value
        val e = entrada
        if (!s.abierta) return
        microfono?.cancelar()
        microfono = null
        voz?.cerrar()
        voz = null
        corte?.cancel()
        sondeo?.cancel()
        trabajos.forEach { it.cancel() }
        trabajos = mutableListOf()
        entrada = null
        soltarSala(app)
        _estado.value = SesionCliente()
        CoroutineScope(Dispatchers.IO).launch {
            runCatching {
                val repo = LlamadaClienteRepository(app)
                val id = s.llamada?.id
                if (id != null && LlamadaClienteRules.sigue(s.llamada)) repo.colgar(id)
                if (e?.codigo != null && e.participanteId != null && e.clave != null && s.fin == null) repo.salirDeSala(e.codigo, e.participanteId, e.clave)
            }
        }
    }
}
