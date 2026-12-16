package mx.nexara.mobile.nativeapp.ui.console.servicios

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.CajaVistaDto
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
    // ── Caja fuerte del cliente del ticket (`CajaTicket.kt`) ─────────────────
    /** null = no hay o esta persona no la ve (403): la sección no se pinta. */
    val caja: CajaVistaDto? = null,
    val cajaPaso: PasoCaja = PasoCaja.CERRADA,
    val cajaEnviadoA: String? = null,
    val cajaOcupado: Boolean = false,
    val cajaError: String? = null,
    /** Ficha de 5 minutos; vive solo en memoria. */
    val cajaFicha: String? = null,
    val cajaHasta: Long? = null,
    /** Contraseñas a la vista ahora (se tapan solas). */
    val cajaVisible: Map<Long, String> = emptyMap(),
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
        _state.update {
            it.copy(
                abiertoId = id, ticket = null, errorTicket = null, errorAccion = null,
                caja = null, cajaPaso = PasoCaja.CERRADA, cajaError = null, cajaVisible = emptyMap(),
            )
        }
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
            r.getOrNull()?.cliente?.id?.let { cargarCaja(id, it) }
        }
    }

    /** La caja del cliente del ticket; si la API dice que no (técnico), la sección simplemente no aparece. */
    private fun cargarCaja(ticketId: Long, clienteId: Long) {
        viewModelScope.launch {
            val v = runCatching { repo.caja(clienteId) }.getOrNull()
            _state.update { s -> if (s.abiertoId != ticketId) s else s.copy(caja = v) }
        }
    }

    fun pedirContrasenaCaja() = _state.update { it.copy(cajaPaso = PasoCaja.CONTRASENA, cajaError = null) }

    fun cerrarCaja() = _state.update {
        it.copy(cajaPaso = PasoCaja.CERRADA, cajaFicha = null, cajaHasta = null, cajaVisible = emptyMap(), cajaOcupado = false)
    }

    private fun caja(porDefecto: String, paso: suspend () -> Unit) {
        if (_state.value.cajaOcupado) return
        _state.update { it.copy(cajaOcupado = true, cajaError = null) }
        viewModelScope.launch {
            try {
                paso()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _state.update { it.copy(cajaError = e.toUserMessage(porDefecto)) }
            } finally {
                _state.update { it.copy(cajaOcupado = false) }
            }
        }
    }

    fun pedirCodigoCaja(contrasena: String) = caja("No se pudo mandar el código") {
        val r = repo.cajaCodigo(contrasena)
        _state.update { it.copy(cajaPaso = PasoCaja.CODIGO, cajaEnviadoA = r.enviadoA) }
    }

    fun confirmarCodigoCaja(codigo: String) = caja("No se pudo abrir la caja") {
        val f = repo.cajaAbrir(codigo)
        _state.update {
            it.copy(
                cajaPaso = PasoCaja.CERRADA,
                cajaFicha = f.ficha,
                cajaHasta = System.currentTimeMillis() + CajaTicketRules.VIGENCIA_MS,
            )
        }
    }

    fun verSecreto(id: Long) {
        val ficha = _state.value.cajaFicha ?: return
        caja("No se pudo ver la contraseña") {
            try {
                val v = repo.cajaVer(id, ficha)
                _state.update { it.copy(cajaVisible = it.cajaVisible + (id to v.contrasena)) }
            } catch (e: retrofit2.HttpException) {
                // Ficha vencida o rechazada: se cierra para volver a pedirla.
                if (e.code() == 401 || e.code() == 403) cerrarCaja()
                throw e
            }
        }
    }

    fun taparSecreto(id: Long) = _state.update { it.copy(cajaVisible = it.cajaVisible - id) }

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
