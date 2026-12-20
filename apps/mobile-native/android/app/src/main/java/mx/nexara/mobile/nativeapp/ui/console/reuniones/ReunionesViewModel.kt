package mx.nexara.mobile.nativeapp.ui.console.reuniones

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.AcuerdoDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ReunionesRepository

data class ReunionesUiState(
    val cargando: Boolean = true,
    val refrescando: Boolean = false,
    val reuniones: List<ReunionDto>? = null,
    val acuerdos: List<AcuerdoDto>? = null,
    val vencidos: Int = 0,
    val error: String? = null,
    /** Refresco fallido con datos en pantalla: se avisa, no se borra nada. */
    val aviso: String? = null,
    /** Acuerdo que se está guardando (evita el doble toque). */
    val guardando: Long? = null,
) {
    val hayDatos: Boolean get() = reuniones != null || acuerdos != null
}

class ReunionesViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = ReunionesRepository(app.applicationContext)

    /** ¿Se enseña «Nueva reunión»? Solo esconde el botón: el servidor decide de verdad (403). */
    val puedeConducir: Boolean = puedeConducirDeSesion(app.applicationContext)
    private val _state = MutableStateFlow(ReunionesUiState())
    val state: StateFlow<ReunionesUiState> = _state
    private var arrancado = false

    fun arrancar() {
        if (arrancado) return
        arrancado = true
        cargar(refresco = false)
    }

    fun refrescar() = cargar(refresco = true)

    fun descartarAviso() = _state.update { it.copy(aviso = null) }

    private fun cargar(refresco: Boolean) {
        _state.update { if (refresco) it.copy(refrescando = true, aviso = null) else it.copy(cargando = true, error = null) }
        viewModelScope.launch {
            // Mis acuerdos los tiene todo el personal; la lista puede negarse (403) sin tumbar lo otro.
            val lista = async { runCatching { repo.reuniones() } }
            val mios = async { runCatching { repo.misAcuerdos() } }
            val r = lista.await()
            val m = mios.await()
            _state.update { s ->
                val falla = (r.exceptionOrNull() ?: m.exceptionOrNull())?.toUserMessage("No se pudieron cargar las reuniones")
                val reuniones = r.getOrNull() ?: s.reuniones
                val acuerdos = m.getOrNull()?.acuerdos ?: s.acuerdos
                s.copy(
                    cargando = false,
                    refrescando = false,
                    reuniones = reuniones,
                    acuerdos = acuerdos,
                    vencidos = m.getOrNull()?.vencidos ?: s.vencidos,
                    error = if (reuniones == null && acuerdos == null) falla else null,
                    aviso = if (reuniones != null || acuerdos != null) falla?.takeIf { r.isFailure && m.isFailure } else null,
                )
            }
        }
    }

    fun avanzar(acuerdo: AcuerdoDto) {
        val id = acuerdo.id ?: return
        val siguiente = ReunionesRules.siguienteEstado(acuerdo)?.first ?: return
        if (_state.value.guardando != null) return
        _state.update { it.copy(guardando = id) }
        viewModelScope.launch {
            try {
                val nuevo = repo.cambiarMiAcuerdo(id, siguiente)
                _state.update { s -> s.copy(guardando = null, acuerdos = s.acuerdos?.map { if (it.id == id) it.copy(estado = nuevo.estado ?: siguiente, vencido = nuevo.vencido, diasVencido = nuevo.diasVencido) else it }) }
            } catch (e: Throwable) {
                _state.update { it.copy(guardando = null, aviso = e.toUserMessage("No se pudo guardar el acuerdo")) }
            }
        }
    }
}

/** Quién conduce juntas, según la sesión del teléfono (`canLeadMeetings` de la web). */
internal fun puedeConducirDeSesion(context: android.content.Context): Boolean {
    val u = mx.nexara.mobile.nativeapp.data.AuthRepository(context).loadSession() ?: return false
    return ConvocarRules.puedeConducir(u.roleKey, u.orgRoleKey, u.role, u.isSuperAdmin)
}
