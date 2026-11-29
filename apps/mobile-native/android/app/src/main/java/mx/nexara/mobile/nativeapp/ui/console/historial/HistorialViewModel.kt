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
import mx.nexara.mobile.nativeapp.data.console.ExpedienteRepository
import mx.nexara.mobile.nativeapp.data.realtime.refreshOnModels
import java.time.Instant
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Historial de un registro: lee `expediente/:tipo/:id` y agrega notas.
 *
 * Las reglas de cada paso viven en [HistorialEstado] y [HistorialRules] (puras y probadas);
 * aquí solo se hablan con la red y se enlazan.
 */
class HistorialViewModel(
    app: Application,
    private val tipo: String,
    private val registroId: Long,
) : AndroidViewModel(app) {

    private val repo = ExpedienteRepository(app.applicationContext)
    private val authRepo = AuthRepository(app.applicationContext)

    private val _state = MutableStateFlow(HistorialUi())
    val state: StateFlow<HistorialUi> = _state

    private var cargaJob: Job? = null

    /** Cerrojo del envío: dos toques seguidos mandan una sola nota. */
    private val enviandoYa = AtomicBoolean(false)

    /**
     * Cuándo empezó el primer envío que se cortó sin saber si la nota llegó (señal mala). Antes
     * del siguiente intento se mira el historial: si la nota ya está, no se manda otra igual.
     */
    private var envioDudosoDesde: Instant? = null

    init {
        cargar()
        // Si alguien más mueve el registro mientras se mira, el historial se actualiza solo.
        refreshOnModels(models = setOf(tipo), refresh = { cargar(silencioso = true) })
    }

    /** @param silencioso una recarga automática: si falla con datos en pantalla, no se avisa. */
    fun cargar(silencioso: Boolean = false) {
        cargaJob?.cancel()
        val enSilencio = silencioso && _state.value.cargado
        _state.update { HistorialEstado.empezarCarga(it, limpiarFallo = !enSilencio) }
        cargaJob = viewModelScope.launch {
            try {
                val historial = HistorialContrato.leer(repo.historial(tipo, registroId))
                _state.update { HistorialEstado.cargaLista(it, historial) }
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
        val inicio = Instant.now()
        _state.update { HistorialEstado.empezarEnvio(it) }
        viewModelScope.launch {
            try {
                val yaEstaba = buscarNotaYaEnviada(texto)
                if (yaEstaba != null) {
                    cargaJob?.cancel()
                    envioDudosoDesde = null
                    _state.update { HistorialEstado.envioYaRegistrado(it, yaEstaba) }
                    return@launch
                }
                val creada = repo.agregarNota(tipo, registroId, texto)
                // Una lectura que viajaba antes de la nota traería la lista sin ella: se descarta.
                cargaJob?.cancel()
                envioDudosoDesde = null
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

    /** El historial fresco si ya trae la nota que se intentó mandar antes; `null` si no hay duda o no está. */
    private suspend fun buscarNotaYaEnviada(texto: String): Historial? {
        val desde = envioDudosoDesde ?: return null
        val miId = authRepo.loadSession()?.id
        val historial = try {
            HistorialContrato.leer(repo.historial(tipo, registroId))
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            // Si ni siquiera se puede leer, se intenta mandar: lo más probable es que falle igual y se avise.
            return null
        }
        return historial.takeIf { HistorialRules.yaEnviada(it.entradas, texto, miId, desde) }
    }

    companion object {
        fun factory(app: Application, tipo: String, registroId: Long) = object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T =
                HistorialViewModel(app, tipo, registroId) as T
        }
    }
}
