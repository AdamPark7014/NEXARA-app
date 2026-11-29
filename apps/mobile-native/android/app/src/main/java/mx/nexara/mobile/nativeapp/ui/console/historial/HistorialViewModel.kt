package mx.nexara.mobile.nativeapp.ui.console.historial

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ExpedienteEntradaDto
import mx.nexara.mobile.nativeapp.data.console.ExpedienteRepository
import mx.nexara.mobile.nativeapp.data.offline.DuenoDeCola
import mx.nexara.mobile.nativeapp.data.offline.NetworkMonitor
import mx.nexara.mobile.nativeapp.data.offline.NexaraOffline
import mx.nexara.mobile.nativeapp.data.offline.OfflineMutationQueue
import mx.nexara.mobile.nativeapp.data.offline.OfflineSyncCoordinator
import mx.nexara.mobile.nativeapp.data.realtime.refreshOnModels
import java.time.Instant
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Historial de un registro: lee `expediente/:tipo/:id` y agrega notas.
 *
 * Las reglas de cada paso viven en [HistorialEstado], [HistorialRules] y [HistorialCola] (puras y
 * probadas); aquí solo se hablan con la red y con la cola sin conexión y se enlazan.
 *
 * Una nota escrita sin señal no se pierde ni se da por enviada: la cola sin conexión de la app la
 * guarda, la pantalla la enseña «por enviar» y se manda sola al volver la conexión.
 */
class HistorialViewModel(
    app: Application,
    private val tipo: String,
    private val registroId: Long,
) : AndroidViewModel(app) {

    private val repo = ExpedienteRepository(app.applicationContext)
    private val authRepo = AuthRepository(app.applicationContext)

    /** La cola sin conexión de la app (la única); `null` si aún no se instaló (solo en pruebas). */
    private val cola: OfflineMutationQueue? = runCatching { NexaraOffline.mutationQueue() }.getOrNull()

    private val sesion = runCatching { authRepo.loadSession() }.getOrNull()

    private val _state = MutableStateFlow(
        HistorialUi(
            yoId = sesion?.id,
            yoNombre = sesion?.nombre,
            enLinea = NetworkMonitor.isOnline.value,
        ),
    )
    val state: StateFlow<HistorialUi> = _state

    private var cargaJob: Job? = null

    /** Cerrojo del envío: dos toques seguidos mandan una sola nota. */
    private val enviandoYa = AtomicBoolean(false)

    /**
     * Cuándo empezó el primer envío que se cortó sin saber si la nota llegó (señal mala). Antes
     * del siguiente intento se mira el historial: si la nota ya está, no se manda otra igual, y si
     * no se puede mirar, tampoco se manda (ver [HistorialRules.revisarAntesDeEnviar]).
     *
     * Un corte a media petición NO deja la nota en la cola del teléfono (la cola solo guarda lo
     * que se sabe que no salió): el servidor pudo recibirla, y reenviarla después la duplicaría.
     * Sube como error, el texto se queda en el campo y de aquí se decide si repetir.
     */
    private var envioDudosoDesde: Instant? = null

    /**
     * La `Idempotency-Key` del envío en curso: el mismo texto reintentado lleva la misma clave, y si
     * la nota queda en la cola, con ella se reenvía. Un texto distinto, clave nueva. Hoy el servidor
     * no la atiende: no se confía en ella para no duplicar.
     */
    private var claveEnvio: Pair<String, String>? = null

    /** De quién son las notas que esta pantalla enseña: la cola es una por teléfono. */
    private val duenoClave: String? = DuenoDeCola.clave(sesion)

    /** Cuándo salió de la cola la última nota; solo una lectura posterior puede decir si llegó. */
    private var ultimaSalidaMs: Long = 0L

    /** El oyente de la cola: cada cambio se atiende en el hilo principal. */
    private val oyenteCola: () -> Unit = { viewModelScope.launch { sincronizarCola() } }

    init {
        cargar()
        // Si alguien más mueve el registro mientras se mira, el historial se actualiza solo.
        refreshOnModels(models = setOf(tipo), refresh = { cargar(silencioso = true) })
        cola?.let { q ->
            q.addListener(oyenteCola)
            sincronizarCola()
        }
        viewModelScope.launch {
            NetworkMonitor.isOnline.collect { enLinea -> _state.update { HistorialEstado.conLinea(it, enLinea) } }
        }
    }

    override fun onCleared() {
        cola?.removeListener(oyenteCola)
        super.onCleared()
    }

    /** @param silencioso una recarga automática: si falla con datos en pantalla, no se avisa. */
    fun cargar(silencioso: Boolean = false) {
        cargaJob?.cancel()
        val enSilencio = silencioso && _state.value.cargado
        val inicioMs = System.currentTimeMillis()
        _state.update { HistorialEstado.empezarCarga(it, limpiarFallo = !enSilencio) }
        cargaJob = viewModelScope.launch {
            try {
                val historial = HistorialContrato.leer(repo.historial(tipo, registroId))
                _state.update {
                    val lista = HistorialEstado.cargaLista(it, historial)
                    // Una lectura que empezó antes de que la nota saliera de la cola podría no traerla
                    // todavía: no sirve para decir que se perdió.
                    if (inicioMs >= ultimaSalidaMs) {
                        HistorialEstado.confirmarEntregas(lista, historial.entradas, lista.yoId)
                    } else {
                        lista
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                val fallo = HistorialFallos.clasificar(e)
                _state.update {
                    if (enSilencio && !fallo.bloquea) {
                        HistorialEstado.cargaFallidaEnSilencio(it)
                    } else {
                        HistorialEstado.cargaFallida(it, fallo)
                    }
                }
            }
        }
    }

    fun elegirFiltro(filtro: FiltroHistorial) {
        _state.update { HistorialEstado.elegirFiltro(it, filtro) }
    }

    fun escribir(texto: String) {
        // Mientras una nota viaja, el campo no se edita: lo que se escribiera se perdería al vaciarlo.
        if (_state.value.enviando) return
        _state.update { HistorialEstado.escribir(it, texto) }
    }

    fun enviar() {
        if (!HistorialEstado.puedeEnviar(_state.value)) return
        if (!enviandoYa.compareAndSet(false, true)) return
        val texto = HistorialRules.notaParaEnviar(_state.value.nota)
        if (HistorialEstado.yaEstaEnCola(_state.value, texto)) {
            // Doble toque sin señal: esa nota ya espera en el teléfono; no se guarda otra igual.
            _state.update { HistorialEstado.envioEnCola(it) }
            enviandoYa.set(false)
            return
        }
        val inicio = Instant.now()
        val clave = claveDe(texto)
        _state.update { HistorialEstado.empezarEnvio(it) }
        viewModelScope.launch {
            try {
                when (val revision = revisarAntesDeEnviar(texto)) {
                    is RevisionEnvio.YaEsta -> {
                        cargaJob?.cancel()
                        envioDudosoDesde = null
                        claveEnvio = null
                        _state.update { HistorialEstado.envioYaRegistrado(it, revision.historial) }
                        return@launch
                    }
                    RevisionEnvio.NoSePudoVerificar -> {
                        // Un envío anterior pudo llegar y no hay forma de saberlo: no se manda otra
                        // igual ni se guarda para después. El texto se queda y se dice por qué.
                        _state.update { HistorialEstado.envioFallido(it, FalloHistorial(TipoFallo.SIN_CONEXION)) }
                        return@launch
                    }
                    RevisionEnvio.Mandar -> Unit
                }
                val enviada = repo.agregarNota(tipo, registroId, texto, clave)
                envioDudosoDesde = null
                claveEnvio = null
                if (enviada.encolada) {
                    // Sin señal: quedó en la cola del teléfono. La lista del servidor no cambió.
                    _state.update { HistorialEstado.envioEnCola(it) }
                    sincronizarCola()
                    return@launch
                }
                // Una lectura que viajaba antes de la nota traería la lista sin ella: se descarta.
                cargaJob?.cancel()
                val creada = enviada.entrada ?: ExpedienteEntradaDto()
                if (creada.id == null) {
                    _state.update { HistorialEstado.envioLogradoSinEntrada(it) }
                    cargar(silencioso = true)
                } else {
                    val entrada = HistorialContrato.entrada(creada)
                    _state.update {
                        HistorialEstado.envioLogrado(it, entrada.copy(instante = entrada.instante ?: Instant.now()))
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                val fallo = HistorialFallos.clasificar(e)
                // Sin red puede haber llegado a medias: se recuerda para revisar antes de repetir.
                if (fallo.tipo == TipoFallo.SIN_CONEXION && envioDudosoDesde == null) envioDudosoDesde = inicio
                _state.update { HistorialEstado.envioFallido(it, fallo) }
            } finally {
                enviandoYa.set(false)
            }
        }
    }

    // ── Notas por enviar ────────────────────────────────────────────────────

    /**
     * «Enviar ahora»: pide a la cola que reintente ya estas notas, sin esperar a que cambie la
     * conexión ni a que pase la espera entre reintentos. La cola no reintenta sola por tiempo:
     * con señal débil, o tras un error del servidor, este botón es la forma de volver a intentar.
     * De la más vieja a la más nueva; si una no sale, las demás se quedan para no cambiar el orden.
     */
    fun enviarAhora() {
        val q = cola ?: return
        if (_state.value.reenviando) return
        val ids = _state.value.pendientes.map { it.id }
        if (ids.isEmpty()) return
        _state.update { HistorialEstado.reenviando(it, true) }
        viewModelScope.launch {
            try {
                val token = authRepo.token()
                for (id in ids) {
                    // Si ya salió por otro lado (la cola la mandó sola), se sigue con la siguiente.
                    if (q.load().none { it.id == id }) continue
                    if (!OfflineSyncCoordinator.replaySingle(q, token, id)) break
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                // La cola ya anota por qué falló cada nota; aquí solo se deja de girar.
            } finally {
                _state.update { HistorialEstado.reenviando(it, false) }
            }
            sincronizarCola()
        }
    }

    /** «Volver a escribirla»: el texto de una nota que no llegó regresa al campo. */
    fun recuperarNota(id: String) {
        if (_state.value.enviando) return
        _state.update { HistorialEstado.recuperarPerdida(it, id) }
    }

    fun descartarNota(id: String) {
        _state.update { HistorialEstado.descartarPerdida(it, id) }
    }

    /**
     * Lee la cola y refleja las notas de este registro. Si alguna salió (se mandó o se desechó),
     * se vuelve a leer el historial para saber cuál de las dos.
     */
    private fun sincronizarCola() {
        val q = cola ?: return
        val enCola = HistorialCola.pendientes(q.load(), tipo, registroId, duenoClave)
        val salio = HistorialEstado.salieronDeLaCola(_state.value, enCola)
        if (salio) ultimaSalidaMs = System.currentTimeMillis()
        _state.update { HistorialEstado.colaCambio(it, enCola) }
        if (salio) cargar(silencioso = true)
    }

    private fun claveDe(texto: String): String {
        claveEnvio?.takeIf { it.first == texto }?.let { return it.second }
        return UUID.randomUUID().toString().also { claveEnvio = texto to it }
    }

    /**
     * Si un envío anterior se cortó sin saber si llegó, lee el historial y decide (ver
     * [HistorialRules.revisarAntesDeEnviar]). Sin duda no lee nada.
     */
    private suspend fun revisarAntesDeEnviar(texto: String): RevisionEnvio {
        val desde = envioDudosoDesde ?: return RevisionEnvio.Mandar
        val miId = sesion?.id ?: authRepo.loadSession()?.id
        val historial = try {
            HistorialContrato.leer(repo.historial(tipo, registroId))
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            null
        }
        return HistorialRules.revisarAntesDeEnviar(desde, historial, texto, miId)
    }

    companion object {
        fun factory(app: Application, tipo: String, registroId: Long) = object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T =
                HistorialViewModel(app, tipo, registroId) as T
        }
    }
}
