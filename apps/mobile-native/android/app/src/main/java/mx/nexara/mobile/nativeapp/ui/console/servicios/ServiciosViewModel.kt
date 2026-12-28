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
import mx.nexara.mobile.nativeapp.data.api.ServicioArchivadoDto
import mx.nexara.mobile.nativeapp.data.api.ServicioClienteBody
import mx.nexara.mobile.nativeapp.data.api.ServicioClienteDePanelDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPersonaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketDto
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketFilaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketNuevoBody
import mx.nexara.mobile.nativeapp.data.api.ServicioViaticoBody
import mx.nexara.mobile.nativeapp.data.api.ServiciosResumenDto
import mx.nexara.mobile.nativeapp.data.api.leerDeApoyo
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ServiciosGestionRepository
import mx.nexara.mobile.nativeapp.data.console.ServiciosRepository
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto

data class ServiciosUiState(
    val cargando: Boolean = true,
    val refrescando: Boolean = false,
    val gestion: Boolean = false,
    val mios: List<ServicioTicketFilaDto>? = null,
    val abiertos: List<ServicioTicketFilaDto>? = null,
    // ── Solo para quien gestiona ─────────────────────────────────────────────
    val terminados: List<ServicioTicketFilaDto>? = null,
    val clientes: List<ServicioClienteDePanelDto> = emptyList(),
    val archivadosConteo: Int = 0,
    val archivados: List<ServicioArchivadoDto>? = null,
    val resumen: ServiciosResumenDto? = null,
    val personas: List<ServicioPersonaDto> = emptyList(),
    /** No se pudieron leer y no hay de antes. */
    val personasNoCargaron: Boolean = false,
    val cifra: ServiciosGestionRules.Cifra? = null,
    val consulta: String = "",
    /** Alta de ticket o de cliente en curso y por qué no se pudo. */
    val guardando: Boolean = false,
    val errorAlta: String? = null,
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
    private val gestion = ServiciosGestionRepository(app.applicationContext)
    private val _state = MutableStateFlow(ServiciosUiState())
    val state: StateFlow<ServiciosUiState> = _state
    val miId: Long? get() = repo.miId()
    private var arrancado = false

    /** Quien gestiona y no atiende ninguno abre en «Abiertos»: «Míos» le salía siempre vacío. */
    private var vistaTocada = false

    fun arrancar() {
        if (arrancado) return
        arrancado = true
        cargar(refresco = false)
    }

    fun refrescar() = cargar(refresco = true)

    fun descartarAviso() = _state.update { it.copy(aviso = null) }

    fun cambiarVista(v: ServiciosRules.Vista) {
        vistaTocada = true
        _state.update { it.copy(vista = v, cifra = null) }
        if (v == ServiciosRules.Vista.TERMINADOS && _state.value.terminados == null) cargarTerminados()
    }

    fun buscar(texto: String) = _state.update { it.copy(consulta = texto) }

    fun quitarFiltros() = _state.update { it.copy(consulta = "", cifra = null) }

    /** Tocar una cifra lleva a la lista que cuenta; tocarla otra vez quita el filtro. */
    fun elegirCifra(c: ServiciosGestionRules.Cifra) {
        if (_state.value.cifra == c) return _state.update { it.copy(cifra = null) }
        cambiarVista(if (c == ServiciosGestionRules.Cifra.POR_CERRAR) ServiciosRules.Vista.TERMINADOS else ServiciosRules.Vista.ABIERTOS)
        _state.update { it.copy(cifra = c) }
    }

    private fun cargarTerminados() {
        viewModelScope.launch {
            val r = runCatching { gestion.terminados() }
            _state.update {
                it.copy(
                    terminados = r.getOrNull() ?: it.terminados,
                    aviso = r.exceptionOrNull()?.toUserMessage("No se pudieron cargar los tickets terminados") ?: it.aviso,
                )
            }
        }
    }

    fun cargarArchivados() {
        viewModelScope.launch {
            val r = runCatching { gestion.archivados() }
            _state.update {
                it.copy(
                    archivados = r.getOrNull() ?: it.archivados,
                    aviso = r.exceptionOrNull()?.toUserMessage("No se pudieron cargar los clientes archivados") ?: it.aviso,
                )
            }
        }
    }

    fun cerrarArchivados() = _state.update { it.copy(archivados = null) }

    fun limpiarAlta() = _state.update { it.copy(errorAlta = null) }

    private fun alta(porDefecto: String, onHecho: (Long) -> Unit, accion: suspend () -> Long) {
        if (_state.value.guardando) return
        _state.update { it.copy(guardando = true, errorAlta = null) }
        viewModelScope.launch {
            try {
                val id = accion()
                _state.update { it.copy(guardando = false) }
                onHecho(id)
                cargar(refresco = true)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _state.update { it.copy(guardando = false, errorAlta = e.toUserMessage(porDefecto)) }
            }
        }
    }

    fun crearTicket(body: ServicioTicketNuevoBody, onHecho: (Long) -> Unit) =
        alta("No se pudo levantar el ticket", onHecho) { gestion.crearTicket(body).id }

    fun crearCliente(body: ServicioClienteBody, onHecho: (Long) -> Unit) =
        alta("No se pudo dar de alta el cliente", onHecho) { gestion.crearCliente(body).id }

    /** Sucursales del cliente elegido en el ticket nuevo. */
    suspend fun sucursalesDe(clienteId: Long) = gestion.cliente(clienteId).sucursales.orEmpty().filter { it.activa }

    private fun cargar(refresco: Boolean) {
        _state.update { if (refresco) it.copy(refrescando = true, aviso = null) else it.copy(cargando = true, error = null) }
        viewModelScope.launch {
            val r = runCatching {
                val panel = repo.panel()
                panel to (if (panel.nivel == "gestion") repo.abiertos() else null)
            }
            if (r.getOrNull()?.first?.nivel == "gestion") cargarExtras()
            _state.update { s ->
                val falla = r.exceptionOrNull()?.toUserMessage("No se pudieron cargar los tickets")
                val v = r.getOrNull()
                val mios = v?.let { it.first.misTickets.orEmpty() } ?: s.mios
                s.copy(
                    cargando = false,
                    refrescando = false,
                    gestion = v?.let { it.first.nivel == "gestion" } ?: s.gestion,
                    clientes = v?.let { it.first.clientes.orEmpty() } ?: s.clientes,
                    archivadosConteo = v?.let { it.first.archivados ?: 0 } ?: s.archivadosConteo,
                    mios = mios,
                    vista = if (!vistaTocada && v?.first?.nivel == "gestion" && mios.isNullOrEmpty()) ServiciosRules.Vista.ABIERTOS else s.vista,
                    abiertos = v?.second ?: s.abiertos,
                    error = if (mios == null) falla else null,
                    aviso = if (mios != null) falla else null,
                )
            }
        }
    }

    /** Cifras y personas: si fallan, la lista de tickets se sigue viendo. */
    private fun cargarExtras() {
        viewModelScope.launch {
            val r = runCatching { gestion.resumen() }.getOrNull()
            _state.update { it.copy(resumen = r ?: it.resumen) }
        }
        cargarPersonas()
        if (_state.value.terminados != null || _state.value.vista == ServiciosRules.Vista.TERMINADOS) cargarTerminados()
    }

    fun cargarPersonas() {
        viewModelScope.launch {
            val p = leerDeApoyo { gestion.personas() }
            _state.update { it.copy(personas = p ?: it.personas, personasNoCargaron = p == null && it.personas.isEmpty()) }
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

    /** La misma caja, desde la ficha del cliente y sin ticket abierto (solo sus contraseñas generales, como en iPhone). */
    fun cajaDeCliente(clienteId: Long) {
        clienteDeCaja = clienteId
        _state.update { if (it.abiertoId != null) it else it.copy(caja = null) }
        viewModelScope.launch {
            val v = runCatching { repo.caja(clienteId) }.getOrNull()
            _state.update { s -> if (s.abiertoId != null || clienteDeCaja != clienteId) s else s.copy(caja = v) }
        }
    }

    private var clienteDeCaja: Long? = null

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

    private fun correr(clave: String, porDefecto: String, onHecho: () -> Unit = {}, accion: suspend (Long) -> Unit) {
        val id = _state.value.abiertoId ?: return
        if (_state.value.ocupado != null) return
        _state.update { it.copy(ocupado = clave, errorAccion = null) }
        viewModelScope.launch {
            try {
                accion(id)
                onHecho()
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

    // ── Pasos de quien gestiona ──────────────────────────────────────────────

    fun asignar(atiendeId: Long, onHecho: () -> Unit) =
        correr("asignar", "No se pudo asignar el ticket", onHecho) { gestion.asignar(it, atiendeId) }

    fun cerrarTicket() = correr("cerrar", "No se pudo dar el visto bueno") { gestion.cerrar(it) }

    fun reabrir(motivo: String, onHecho: () -> Unit) =
        correr("reabrir", "No se pudo reabrir el ticket", onHecho) { gestion.reabrir(it, motivo) }

    fun cancelarTicket(motivo: String, onHecho: () -> Unit) =
        correr("cancelar", "No se pudo cancelar el ticket", onHecho) { gestion.cancelar(it, motivo) }

    fun pedirViatico(usuarioId: Long?, categoria: String, monto: Double, motivo: String, actividadId: Long?, onHecho: () -> Unit) =
        correr("viatico", "No se pudo pedir el viático", onHecho) {
            gestion.crearViatico(ServicioViaticoBody(ticketId = it, usuarioId = usuarioId, categoria = categoria, monto = monto, motivo = motivo.trim(), actividadId = actividadId))
        }
}
