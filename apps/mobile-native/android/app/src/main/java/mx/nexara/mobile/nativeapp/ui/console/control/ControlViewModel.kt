package mx.nexara.mobile.nativeapp.ui.console.control

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.ResumenControlDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ControlRepository
import retrofit2.HttpException

/**
 * Estado del Centro de control. `cargando`, `error` y `sinPermiso` son estados de pantalla; `avisoRefresco` es un
 * aviso SOBRE lo que ya se ve (un refresco que falló con el resumen anterior todavía en pantalla).
 */
data class ControlUiState(
    val cargando: Boolean = true,
    val refrescando: Boolean = false,
    val resumen: ResumenControlDto? = null,
    val error: String? = null,
    val sinPermiso: Boolean = false,
    val avisoRefresco: String? = null,
)

class ControlViewModel(app: Application) : AndroidViewModel(app) {

    private val repo = ControlRepository(app.applicationContext)
    private val _state = MutableStateFlow(ControlUiState())
    val state: StateFlow<ControlUiState> = _state
    private var arrancado = false

    fun arrancar() {
        if (arrancado) return
        arrancado = true
        cargar()
    }

    fun refrescar() = cargar()

    fun descartarAviso() = _state.update { it.copy(avisoRefresco = null) }

    private fun cargar() {
        val habia = _state.value.resumen != null
        _state.update { it.copy(cargando = !habia, refrescando = habia, error = null) }
        viewModelScope.launch {
            runCatching { repo.resumen() }
                .onSuccess { r -> _state.update { it.copy(cargando = false, refrescando = false, resumen = r, avisoRefresco = null, sinPermiso = false) } }
                .onFailure { e ->
                    val codigo = (e as? HttpException)?.code()
                    _state.update {
                        when {
                            codigo == 403 || codigo == 404 -> it.copy(cargando = false, refrescando = false, sinPermiso = true)
                            habia -> it.copy(refrescando = false, avisoRefresco = "No se pudo actualizar. Ves lo último que se leyó.")
                            else -> it.copy(cargando = false, error = e.toUserMessage("No pudimos leer el estado de Nexara. Lo que ya estaba guardado no se pierde."))
                        }
                    }
                }
        }
    }
}
