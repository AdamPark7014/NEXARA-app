package mx.nexara.mobile.nativeapp.ui.console.servicios

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.supervisorScope
import mx.nexara.mobile.nativeapp.data.api.ServicioAccesoBody
import mx.nexara.mobile.nativeapp.data.api.ServicioClienteBody
import mx.nexara.mobile.nativeapp.data.api.ServicioClienteFichaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioEstanciaBody
import mx.nexara.mobile.nativeapp.data.api.ServicioSucursalBody
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketFilaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioViaticoBody
import mx.nexara.mobile.nativeapp.data.api.ServicioViaticosDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ServiciosGestionRepository

data class ClienteServicioUiState(
    val id: Long? = null,
    val cargando: Boolean = true,
    val cliente: ServicioClienteFichaDto? = null,
    val tickets: List<ServicioTicketFilaDto>? = null,
    val viaticos: ServicioViaticosDto? = null,
    val error: String? = null,
    val aviso: String? = null,
    /** Lo que se acaba de guardar, en una línea. */
    val hecho: String? = null,
    val ocupado: Boolean = false,
    /** Por qué no se guardó lo de la hoja abierta. */
    val errorHoja: String? = null,
)

/** Ficha de un cliente de servicio. Cada guardado vuelve a leer la ficha: lo que se ve es lo que quedó en el servidor. */
class ClienteServicioViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = ServiciosGestionRepository(app.applicationContext)
    private val _state = MutableStateFlow(ClienteServicioUiState())
    val state: StateFlow<ClienteServicioUiState> = _state

    fun abrir(id: Long) {
        if (_state.value.id == id && _state.value.cliente != null) return cargar(id)
        _state.value = ClienteServicioUiState(id = id)
        cargar(id)
    }

    fun refrescar() = _state.value.id?.let(::cargar)

    private fun cargar(id: Long) {
        _state.update { it.copy(cargando = true, error = null) }
        viewModelScope.launch {
            supervisorScope {
                val cliente = async { repo.cliente(id) }
                val tickets = async { repo.ticketsDe(id) }
                val viaticos = async { repo.viaticos(id) }
                val c = runCatching { cliente.await() }
                val t = runCatching { tickets.await() }
                val v = runCatching { viaticos.await() }
                val falla = listOf(c, t, v).firstNotNullOfOrNull { it.exceptionOrNull() }?.toUserMessage("No se pudo cargar todo lo del cliente")
                _state.update { s ->
                    if (s.id != id) return@update s
                    val ficha = c.getOrNull() ?: s.cliente
                    s.copy(
                        cargando = false,
                        cliente = ficha,
                        tickets = t.getOrNull() ?: s.tickets,
                        viaticos = v.getOrNull() ?: s.viaticos,
                        error = if (ficha == null) falla else null,
                        aviso = if (ficha != null) falla else null,
                    )
                }
            }
        }
    }

    fun limpiarHoja() = _state.update { it.copy(errorHoja = null) }

    fun descartarAviso() = _state.update { it.copy(aviso = null) }

    private fun guardar(hecho: String, porDefecto: String, onHecho: () -> Unit, accion: suspend (Long) -> Unit) {
        val id = _state.value.id ?: return
        if (_state.value.ocupado) return
        _state.update { it.copy(ocupado = true, errorHoja = null, hecho = null) }
        viewModelScope.launch {
            try {
                accion(id)
                _state.update { it.copy(ocupado = false, hecho = hecho) }
                onHecho()
                cargar(id)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _state.update { it.copy(ocupado = false, errorHoja = e.toUserMessage(porDefecto)) }
            }
        }
    }

    fun editar(body: ServicioClienteBody, onHecho: () -> Unit) =
        guardar("Datos guardados.", "No se pudieron guardar los datos", onHecho) { repo.editarCliente(it, body) }

    fun archivar() = guardar("Cliente archivado. Lo encuentras en «Archivados».", "No se pudo archivar", {}) { repo.archivar(it) }

    fun reactivar() =
        guardar("Cliente activo otra vez. Si usaba el portal, dale acceso de nuevo.", "No se pudo reactivar", {}) { repo.reactivar(it) }

    /** Un alta equivocada: al borrarla no queda ficha que volver a leer. */
    fun borrar(onHecho: () -> Unit) {
        val id = _state.value.id ?: return
        if (_state.value.ocupado) return
        _state.update { it.copy(ocupado = true, errorHoja = null) }
        viewModelScope.launch {
            val r = runCatching { repo.borrarCliente(id) }
            if (r.isSuccess) {
                _state.value = ClienteServicioUiState()
                onHecho()
            } else {
                _state.update { it.copy(ocupado = false, errorHoja = r.exceptionOrNull()?.toUserMessage("No se pudo borrar")) }
            }
        }
    }

    fun acceso(sucursalId: Long?, correo: String, contrasena: String, onHecho: () -> Unit) =
        guardar("Acceso al portal listo.", "No se pudo dar el acceso", onHecho) {
            repo.acceso(it, sucursalId, ServicioAccesoBody(correo = correo.trim(), contrasena = contrasena))
        }

    fun quitarAcceso(sucursalId: Long?, onHecho: () -> Unit) =
        guardar("Acceso quitado.", "No se pudo quitar el acceso", onHecho) { repo.acceso(it, sucursalId, ServicioAccesoBody(quitar = true)) }

    fun sucursal(sucursalId: Long?, body: ServicioSucursalBody, onHecho: () -> Unit) =
        guardar(
            if (sucursalId == null) "Sucursal ${body.nombre} agregada." else "Sucursal ${body.nombre} guardada.",
            "No se pudo guardar la sucursal", onHecho,
        ) { repo.guardarSucursal(it, sucursalId, body) }

    fun viatico(usuarioId: Long?, categoria: String, monto: Double, motivo: String, actividadId: Long?, onHecho: () -> Unit) =
        guardar("Viático pedido; queda pendiente de aprobar.", "No se pudo pedir el viático", onHecho) {
            repo.crearViatico(ServicioViaticoBody(clienteId = it, usuarioId = usuarioId, categoria = categoria, monto = monto, motivo = motivo.trim(), actividadId = actividadId))
        }

    fun estancia(body: ServicioEstanciaBody, onHecho: () -> Unit) =
        guardar("Estancia guardada; los viáticos quedan pendientes de aprobar.", "No se pudo guardar la estancia", onHecho) {
            repo.crearEstancia(it, body)
        }

    /** La sala del cliente en el Chat: la crea si todavía no existe. */
    fun sala(onLista: (Long) -> Unit) {
        val id = _state.value.id ?: return
        if (_state.value.ocupado) return
        _state.update { it.copy(ocupado = true, aviso = null) }
        viewModelScope.launch {
            val r = runCatching { repo.sala(id) }
            val canal = r.getOrNull()?.takeIf { it > 0 }
            _state.update {
                it.copy(ocupado = false, aviso = if (canal == null) r.exceptionOrNull()?.toUserMessage("No se pudo abrir la sala") ?: "No se pudo abrir la sala." else null)
            }
            canal?.let(onLista)
        }
    }
}
