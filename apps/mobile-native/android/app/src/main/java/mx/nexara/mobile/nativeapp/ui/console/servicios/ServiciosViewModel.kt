package mx.nexara.mobile.nativeapp.ui.console.servicios

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketDto
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketFilaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ServiciosRepository
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto

data class ServiciosUiState(
    val cargando: Boolean = true,
    val refrescando: Boolean = false,
    val gestion: Boolean = false,
    val mios: List<ServicioTicketFilaDto>? = null,
    val abiertos: List<ServicioTicketFilaDto>? = null,
    val vista: ServiciosRules.Vista = ServiciosRules.Vista.MIOS,
    val error: String? = null,
    val aviso: String? = null,
    /** El ticket abierto en la hoja. */
    val abiertoId: Long? = null,
    val ticket: ServicioTicketDto? = null,
    val cargandoTicket: Boolean = false,
    val errorTicket: String? = null,
    /** Una acción en curso (entrada, salida, foto, resolver): se apagan los botones para no repetirla. */
    val ocupado: String? = null,
    val errorAccion: String? = null,
)

class ServiciosViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = ServiciosRepository(app.applicationContext)
    private val _state = MutableStateFlow(ServiciosUiState())
    val state: StateFlow<ServiciosUiState> = _state
    val miId: Long? get() = repo.miId()
    private var arrancado = false

    fun arrancar() {
        if (arrancado) return
        arrancado = true
        cargar(refresco = false)
    }

    fun refrescar() = cargar(refresco = true)

    fun descartarAviso() = _state.update { it.copy(aviso = null) }

    fun cambiarVista(v: ServiciosRules.Vista) = _state.update { it.copy(vista = v) }

    private fun cargar(refresco: Boolean) {
        _state.update { if (refresco) it.copy(refrescando = true, aviso = null) else it.copy(cargando = true, error = null) }
        viewModelScope.launch {
            val r = runCatching {
                val panel = repo.panel()
                val gestion = panel.nivel == "gestion"
                Triple(gestion, panel.misTickets.orEmpty(), if (gestion) repo.abiertos() else null)
            }
            _state.update { s ->
                val falla = r.exceptionOrNull()?.toUserMessage("No se pudieron cargar los tickets")
                val v = r.getOrNull()
                val mios = v?.second ?: s.mios
                s.copy(
                    cargando = false,
                    refrescando = false,
                    gestion = v?.first ?: s.gestion,
                    mios = mios,
                    abiertos = v?.third ?: s.abiertos,
                    error = if (mios == null) falla else null,
                    aviso = if (mios != null) falla else null,
                )
            }
        }
    }

    fun abrir(id: Long?) {
        _state.update { it.copy(abiertoId = id, ticket = null, errorTicket = null, errorAccion = null) }
        if (id != null) cargarTicket(id)
    }

    private fun cargarTicket(id: Long) {
        _state.update { it.copy(cargandoTicket = true, errorTicket = null) }
        viewModelScope.launch {
            val r = runCatching { repo.ticket(id) }
            _state.update { s ->
                if (s.abiertoId != id) return@update s
                s.copy(
                    cargandoTicket = false,
                    ticket = r.getOrNull() ?: s.ticket,
                    errorTicket = r.exceptionOrNull()?.toUserMessage("No se pudo abrir el ticket"),
                )
            }
        }
    }

    fun reintentarTicket() = _state.value.abiertoId?.let(::cargarTicket)

    private fun correr(clave: String, porDefecto: String, accion: suspend (Long) -> Unit) {
        val id = _state.value.abiertoId ?: return
        if (_state.value.ocupado != null) return
        _state.update { it.copy(ocupado = clave, errorAccion = null) }
        viewModelScope.launch {
            try {
                accion(id)
                val t = runCatching { repo.ticket(id) }.getOrNull()
                _state.update { it.copy(ocupado = null, ticket = t ?: it.ticket) }
                cargar(refresco = true)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _state.update { it.copy(ocupado = null, errorAccion = e.toUserMessage(porDefecto)) }
            }
        }
    }

    fun entrada() = correr("entrada", "No se pudo registrar tu entrada") { repo.entrada(it) }

    fun salida(nota: String?, resuelto: Boolean) =
        correr("salida", "No se pudo registrar tu salida") { repo.salida(it, nota, resuelto) }

    fun resolver(nota: String) = correr("resolver", "No se pudo dejar resuelto") { repo.resolver(it, nota) }

    fun foto(momento: String, foto: GeoPhoto) =
        correr("foto-$momento", "No se pudo subir la foto") { repo.foto(it, momento, foto) }
}
