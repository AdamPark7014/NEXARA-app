package mx.nexara.mobile.nativeapp.ui.console.usuarios

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.UsuarioCuentaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.UsuariosRepository

data class UsuariosUiState(
    val cargando: Boolean = true,
    val refrescando: Boolean = false,
    val usuarios: List<UsuarioCuentaDto>? = null,
    val error: String? = null,
    /** Refresco fallido con datos en pantalla: se avisa, no se borra nada. */
    val aviso: String? = null,
    val foco: UsuariosRules.Foco = UsuariosRules.Foco.TODAS,
    val consulta: String = "",
    /** La cuenta abierta en la hoja de detalle. */
    val abierta: Long? = null,
)

class UsuariosViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = UsuariosRepository(app.applicationContext)
    private val _state = MutableStateFlow(UsuariosUiState())
    val state: StateFlow<UsuariosUiState> = _state
    private var arrancado = false

    fun arrancar() {
        if (arrancado) return
        arrancado = true
        cargar(refresco = false)
    }

    fun refrescar() = cargar(refresco = true)

    fun descartarAviso() = _state.update { it.copy(aviso = null) }

    fun cambiarFoco(foco: UsuariosRules.Foco) = _state.update { it.copy(foco = foco) }

    fun buscar(texto: String) = _state.update { it.copy(consulta = texto) }

    fun abrir(id: Long?) = _state.update { it.copy(abierta = id) }

    private fun cargar(refresco: Boolean) {
        _state.update { if (refresco) it.copy(refrescando = true, aviso = null) else it.copy(cargando = true, error = null) }
        viewModelScope.launch {
            val r = runCatching { repo.usuarios() }
            _state.update { s ->
                val falla = r.exceptionOrNull()?.toUserMessage("No se pudieron cargar las cuentas")
                val lista = r.getOrNull() ?: s.usuarios
                s.copy(
                    cargando = false,
                    refrescando = false,
                    usuarios = lista,
                    error = if (lista == null) falla else null,
                    aviso = if (lista != null) falla else null,
                )
            }
        }
    }
}
