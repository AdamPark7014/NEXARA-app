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
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Historial de un registro: lee `expediente/:tipo/:id` y agrega notas.
 *
 * Las reglas de cada paso viven en [HistorialEstado], [HistorialRules] y [HistorialCola] (puras y
 * probadas); aquí solo se hablan con la red y con la cola sin conexión y se enlazan.
 *
 * Una nota escrita sin señal (o cuyo envío se cortó a media petición) no se pierde ni se da por
 * enviada: la cola sin conexión de la app la guarda con su `Idempotency-Key`, la pantalla la enseña
 * «por enviar» y se manda al volver la conexión o con «Enviar ahora». Como cada envío y cada
 * reenvío de una misma nota llevan la misma clave, el servidor no la guarda dos veces.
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

    /** «Deshacer» desde el Historial (ver [DeshacerReglas]). */
    private val _deshacer = MutableStateFlow(DeshacerUi())
    val deshacer: StateFlow<DeshacerUi> = _deshacer

    /** Cerrojo: un doble toque no manda dos órdenes (la API también lo frena). */
    private val deshaciendoYa = AtomicBoolean(false)

    private var cargaJob: Job? = null

    /** Cerrojo del envío: dos toques seguidos mandan una sola nota. */
    private val enviandoYa = AtomicBoolean(false)

    /**
     * La `Idempotency-Key` de la nota en curso (ver [ClaveDeEnvio]): el mismo texto repetido lleva la
     * misma clave, y si la nota queda en la cola se guarda y se reenvía con ella. Con la misma clave
     * el servidor no guarda otra nota, así que repetir o reenviar un envío que se cortó a media
     * petición no duplica.
     */
    private val claveEnvio = ClaveDeEnvio()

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

    // ── Deshacer un cambio ──────────────────────────────────────────────────

    fun ofreceDeshacer(e: EntradaHistorial): Boolean = !_deshacer.value.apagado && DeshacerReglas.puedeOfrecer(tipo, e)

    fun pedirDeshacer(e: EntradaHistorial) {
        if (_deshacer.value.ocupadoId != null || !ofreceDeshacer(e)) return
        _deshacer.update { it.copy(confirmando = e, avisos = it.avisos - e.id) }
    }

    fun cancelarDeshacer() {
        if (_deshacer.value.ocupadoId != null) return
        _deshacer.update { it.copy(confirmando = null) }
    }

    fun confirmarDeshacer() {
        val e = _deshacer.value.confirmando ?: return
        if (!deshaciendoYa.compareAndSet(false, true)) return
        _deshacer.update { it.copy(ocupadoId = e.id) }
        viewModelScope.launch {
            try {
                repo.deshacer(tipo, registroId, e.id)
                _deshacer.update { it.copy(confirmando = null, deshechos = it.deshechos + 1) }
                cargar(silencioso = true)
            } catch (ex: CancellationException) {
                throw ex
            } catch (ex: Exception) {
                val fallo = DeshacerReglas.traducir(ex)
                _deshacer.update {
                    it.copy(
                        confirmando = null,
                        apagado = it.apagado || fallo.apagado,
                        avisos = if (fallo.apagado) it.avisos else it.avisos + (e.id to fallo.aviso),
                    )
                }
                // Ya cambió después: la lista que se ve está vieja.
                if (fallo.codigo == "YA_CAMBIO_DESPUES") cargar(silencioso = true)
            } finally {
                _deshacer.update { it.copy(ocupadoId = null) }
                deshaciendoYa.set(false)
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
        val clave = claveEnvio.para(texto)
        _state.update { HistorialEstado.empezarEnvio(it) }
        viewModelScope.launch {
            try {
                val enviada = repo.agregarNota(tipo, registroId, texto, clave)
                claveEnvio.soltar()
                if (enviada.encolada) {
                    // Sin señal, o con la señal cortada a media petición: quedó en la cola del teléfono
                    // con su clave. La lista del servidor no cambió; si el servidor sí la había recibido,
                    // al reenviarla contesta la que ya guardó.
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
                // El texto se queda en el campo y la clave se conserva: repetirlo no guarda otra nota.
                _state.update { HistorialEstado.envioFallido(it, HistorialFallos.clasificar(e)) }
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

    companion object {
        fun factory(app: Application, tipo: String, registroId: Long) = object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T =
                HistorialViewModel(app, tipo, registroId) as T
        }
    }
}
