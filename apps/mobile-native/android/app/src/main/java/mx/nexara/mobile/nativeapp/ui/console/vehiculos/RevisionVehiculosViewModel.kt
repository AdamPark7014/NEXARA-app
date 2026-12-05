package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.ActualizarIncidenciaBody
import mx.nexara.mobile.nativeapp.data.api.HallazgoDanoDto
import mx.nexara.mobile.nativeapp.data.api.IncidenciaVehiculoDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.vehicles.CapturaGuiadaRepository

/**
 * La bandeja «Revisión» de vehículos: los daños que propuso la IA al comparar la salida con el regreso y las
 * incidencias abiertas. Confirmar un daño abre una incidencia (con responsable, costo y quién paga); descartar
 * enseña a la IA. Cobrar al responsable lo decide dirección. Sin cola sin señal: cada decisión depende de cómo
 * esté el daño en ese momento y la pantalla necesita la respuesta. Los errores del servidor se enseñan tal cual.
 */
data class RevisionUiState(
    val cargando: Boolean = true,
    val refrescando: Boolean = false,
    /** Si falla la primera carga no hay nada que enseñar: error con «Reintentar». */
    val error: String? = null,
    val danos: List<HallazgoDanoDto> = emptyList(),
    val incidencias: List<IncidenciaVehiculoDto> = emptyList(),
    val verCerradas: Boolean = false,
    /** Id de la incidencia con una acción en curso (evita el doble toque). */
    val incidenciaOcupada: Long? = null,
    /** Una decisión sobre un daño se está enviando. */
    val enviando: Boolean = false,
    /** Error de una acción (el texto del servidor); la hoja abierta lo enseña y no se cierra. */
    val accionError: String? = null,
    val mensaje: String? = null,
) {
    val hayDatos: Boolean get() = danos.isNotEmpty() || incidencias.isNotEmpty()
}

class RevisionVehiculosViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = CapturaGuiadaRepository(app.applicationContext)
    private val _state = MutableStateFlow(RevisionUiState())
    val state: StateFlow<RevisionUiState> = _state

    init {
        cargar()
    }

    fun cargar(refrescar: Boolean = false) {
        _state.update {
            if (refrescar) it.copy(refrescando = true, error = null) else it.copy(cargando = true, error = null)
        }
        viewModelScope.launch {
            try {
                val (danos, incidencias) = withContext(Dispatchers.IO) {
                    coroutineScope {
                        val d = async { repo.danos("PROPUESTO") }
                        val i = async { repo.incidencias() }
                        d.await() to i.await()
                    }
                }
                _state.update { it.copy(cargando = false, refrescando = false, error = null, danos = danos, incidencias = incidencias) }
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                _state.update {
                    it.copy(
                        cargando = false,
                        refrescando = false,
                        // Con datos ya en pantalla, un refresco fallido no los tapa: se avisa abajo.
                        error = if (it.hayDatos) null else e.toUserMessage("No se pudo cargar la revisión de vehículos"),
                        mensaje = if (it.hayDatos) e.toUserMessage("No se pudo actualizar la revisión") else null,
                    )
                }
            }
        }
    }

    fun alternarCerradas() = _state.update { it.copy(verCerradas = !it.verCerradas) }

    fun limpiarMensaje() = _state.update { it.copy(mensaje = null) }

    fun limpiarAccionError() = _state.update { it.copy(accionError = null) }

    /** Confirmar: abre la incidencia con quien llevó la unidad como responsable. [onListo] cierra la hoja. */
    fun confirmar(hallazgo: HallazgoDanoDto, costoTexto: String, quienPaga: String, nota: String, onListo: () -> Unit) {
        if (_state.value.enviando) return
        if (!RevisionVehiculosRules.costoValido(costoTexto)) {
            _state.update { it.copy(accionError = "Escribe el costo como un importe, por ejemplo 1,250.50") }
            return
        }
        val id = hallazgo.id ?: return
        _state.update { it.copy(enviando = true, accionError = null) }
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) {
                    repo.confirmarDano(
                        id = id,
                        responsableId = RevisionVehiculosRules.responsableId(hallazgo),
                        costoEstimado = RevisionVehiculosRules.costoOpcional(costoTexto),
                        quienPaga = quienPaga,
                        nota = nota,
                    )
                }
                _state.update { it.copy(enviando = false, mensaje = "Daño confirmado: se abrió la incidencia") }
                onListo()
                cargar(refrescar = true)
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                _state.update { it.copy(enviando = false, accionError = e.toUserMessage("No se pudo guardar la revisión")) }
            }
        }
    }

    fun descartar(hallazgo: HallazgoDanoDto, motivo: String, nota: String, onListo: () -> Unit) {
        if (_state.value.enviando) return
        if (motivo.isBlank()) {
            _state.update { it.copy(accionError = "Elige por qué se descarta") }
            return
        }
        val id = hallazgo.id ?: return
        _state.update { it.copy(enviando = true, accionError = null) }
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) { repo.descartarDano(id, motivo, nota) }
                _state.update { it.copy(enviando = false, mensaje = "Descartado. La IA lo toma en cuenta la próxima vez") }
                onListo()
                cargar(refrescar = true)
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                _state.update { it.copy(enviando = false, accionError = e.toUserMessage("No se pudo guardar la revisión")) }
            }
        }
    }

    /** Abierta → en reparación → cerrada. */
    fun avanzar(incidencia: IncidenciaVehiculoDto) {
        val id = incidencia.id ?: return
        val siguiente = RevisionVehiculosRules.siguienteEstatus(incidencia.estatus) ?: return
        if (_state.value.incidenciaOcupada != null) return
        _state.update { it.copy(incidenciaOcupada = id) }
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) { repo.actualizarIncidencia(id, ActualizarIncidenciaBody(estatus = siguiente)) }
                _state.update {
                    it.copy(incidenciaOcupada = null, mensaje = "Incidencia ${RevisionVehiculosRules.etiquetaEstatus(siguiente).lowercase()}")
                }
                cargar(refrescar = true)
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                _state.update { it.copy(incidenciaOcupada = null, mensaje = e.toUserMessage("No se pudo actualizar la incidencia")) }
            }
        }
    }

    /** Solo dirección: aprobar cobrarle el daño al responsable o absorberlo la empresa. */
    fun decidirCobro(incidencia: IncidenciaVehiculoDto, aprobar: Boolean) {
        val id = incidencia.id ?: return
        if (_state.value.incidenciaOcupada != null) return
        _state.update { it.copy(incidenciaOcupada = id) }
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) { repo.revisarCobro(id, aprobar) }
                _state.update {
                    it.copy(
                        incidenciaOcupada = null,
                        mensaje = if (aprobar) "Cobro al responsable aprobado" else "Cobro rechazado: lo absorbe la empresa",
                    )
                }
                cargar(refrescar = true)
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                _state.update { it.copy(incidenciaOcupada = null, mensaje = e.toUserMessage("No se pudo aprobar el cobro")) }
            }
        }
    }
}
