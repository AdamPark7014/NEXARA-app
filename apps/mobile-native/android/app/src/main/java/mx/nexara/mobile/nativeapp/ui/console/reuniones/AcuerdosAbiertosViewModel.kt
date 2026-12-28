package mx.nexara.mobile.nativeapp.ui.console.reuniones

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.AcuerdoDto
import mx.nexara.mobile.nativeapp.data.api.EditarAcuerdoRequest
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ReunionesRepository

data class AcuerdosAbiertosUiState(
    val acuerdos: List<AcuerdoDto>? = null,
    val error: String? = null,
    /** El acuerdo que se está moviendo (evita el doble toque). */
    val moviendo: Long? = null,
    /** Lo que se dijo del último cambio: «Acuerdo cumplido», o por qué no se pudo. */
    val dicho: String? = null,
    val fallo: Boolean = false,
    // Lecciones aprendidas
    val lecciones: List<AcuerdoDto>? = null,
    val errorLecciones: String? = null,
)

/** Los acuerdos que siguen abiertos (los propios y los de las reuniones que se pueden ver) y las lecciones que dejaron. */
class AcuerdosAbiertosViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = ReunionesRepository(app.applicationContext)
    private val _state = MutableStateFlow(AcuerdosAbiertosUiState())
    val state: StateFlow<AcuerdosAbiertosUiState> = _state
    private var busqueda: Job? = null

    fun cargar() {
        _state.update { it.copy(error = null, dicho = null) }
        viewModelScope.launch { traer() }
    }

    private suspend fun traer() {
        runCatching { repo.acuerdosAbiertos() }
            .onSuccess { r -> _state.update { it.copy(acuerdos = r.acuerdos.orEmpty(), error = null) } }
            .onFailure { e -> _state.update { it.copy(error = e.toUserMessage("No se pudieron cargar los acuerdos.")) } }
    }

    /** Lo suyo cada quien lo mueve por su lado; lo ajeno, quien conduce la reunión. */
    fun mover(a: AcuerdoDto, opcion: AcuerdosRules.Opcion, alCambiar: () -> Unit) {
        val estado = opcion.estado ?: return
        hacer(a, opcion.listo, alCambiar) { id ->
            val reunion = a.meetingId ?: a.meeting?.id
            if (a.mio == true || reunion == null) repo.cambiarMiAcuerdo(id, estado) else repo.editarAcuerdo(reunion, id, EditarAcuerdoRequest(estado = estado))
        }
    }

    fun crearActividad(a: AcuerdoDto, alCambiar: () -> Unit) {
        val reunion = a.meetingId ?: a.meeting?.id ?: return
        hacer(a, "Ya es actividad", alCambiar) { id -> repo.actividadParaAcuerdo(reunion, id) }
    }

    private fun hacer(a: AcuerdoDto, listo: String, alCambiar: () -> Unit, bloque: suspend (Long) -> AcuerdoDto) {
        val id = a.id ?: return
        if (_state.value.moviendo != null) return
        _state.update { it.copy(moviendo = id, dicho = null) }
        viewModelScope.launch {
            runCatching { bloque(id) }
                .onSuccess { nuevo ->
                    traer()
                    _state.update { it.copy(moviendo = null, dicho = nuevo.avisoActividad ?: listo, fallo = nuevo.avisoActividad != null && nuevo.solicitada != true) }
                    alCambiar()
                }
                .onFailure { e -> _state.update { it.copy(moviendo = null, dicho = e.toUserMessage("No se pudo actualizar el acuerdo."), fallo = true) } }
        }
    }

    /** Se busca al dejar de escribir. */
    fun buscarLecciones(texto: String) {
        busqueda?.cancel()
        busqueda = viewModelScope.launch {
            if (texto.isNotBlank()) delay(ESPERA_MS)
            _state.update { it.copy(errorLecciones = null) }
            val r = runCatching { repo.lecciones(texto) }
            if (r.exceptionOrNull() is kotlinx.coroutines.CancellationException) return@launch
            r.onSuccess { l -> _state.update { it.copy(lecciones = l) } }
                .onFailure { e -> _state.update { it.copy(errorLecciones = e.toUserMessage("No se pudieron cargar las lecciones.")) } }
        }
    }

    private companion object {
        const val ESPERA_MS = 300L
    }
}
