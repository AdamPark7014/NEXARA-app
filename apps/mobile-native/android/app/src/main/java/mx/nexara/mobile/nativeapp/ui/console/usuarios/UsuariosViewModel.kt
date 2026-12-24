package mx.nexara.mobile.nativeapp.ui.console.usuarios

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.ContextoPersonalDto
import mx.nexara.mobile.nativeapp.data.api.UsuarioCuentaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.PersonalRepository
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
    val pestana: PersonalRules.Pestana = PersonalRules.Pestana.CUENTAS,
    /** Qué puede dar de alta y editar quien mira; `null` mientras llega o si no se pudo. */
    val contexto: ContextoPersonalDto? = null,
    val bajasPendientes: Set<Long> = emptySet(),
    /** Lo último que se hizo («Cuenta desbloqueada.»). */
    val hecho: String? = null,
)

class UsuariosViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = UsuariosRepository(app.applicationContext)
    val personal = PersonalRepository(app.applicationContext)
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

    fun cambiarPestana(p: PersonalRules.Pestana) = _state.update { it.copy(pestana = p, hecho = null) }

    /** Algo cambió en una cuenta: se dice y se vuelve a leer. */
    fun cambio(texto: String) {
        _state.update { it.copy(hecho = texto) }
        cargar(refresco = true)
    }

    fun abrir(id: Long?) = _state.update { it.copy(abierta = id, hecho = null) }

    private fun cargar(refresco: Boolean) {
        _state.update { if (refresco) it.copy(refrescando = true, aviso = null) else it.copy(cargando = true, error = null) }
        viewModelScope.launch {
            val contexto = runCatching { personal.api.contexto() }.getOrNull()
            val bajas = if (contexto?.formulario == "completo") personal.bajasPendientes().map { it.userId }.toSet() else emptySet()
            _state.update { it.copy(contexto = contexto ?: it.contexto, bajasPendientes = bajas) }
        }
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
