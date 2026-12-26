package mx.nexara.mobile.nativeapp.ui.servicioportal

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.CajaConfigurarBody
import mx.nexara.mobile.nativeapp.data.api.CajaContrasenaBody
import mx.nexara.mobile.nativeapp.data.api.CajaEquipoBody
import mx.nexara.mobile.nativeapp.data.api.CajaFichaBody
import mx.nexara.mobile.nativeapp.data.api.CajaPortalVistaDto
import mx.nexara.mobile.nativeapp.data.api.InvitacionPortalDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalApi
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalCarrilDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalConformidadBody
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalEscribirBody
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalMensajeDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalNuevoBody
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalTicketDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalYoDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.llamadas.LlamadaClienteRepository
import mx.nexara.mobile.nativeapp.llamadas.LlamadaClienteRules

data class ServicioPortalUiState(
    val yo: ServicioPortalYoDto? = null,
    val esSucursal: Boolean = false,
    val aviso: String? = null,
    // ── Llamadas ──
    /** «Llamar a NEXARA» solo se ofrece si el servidor dice que están encendidas. */
    val llamadasActivas: Boolean = false,
    val invitaciones: List<InvitacionPortalDto> = emptyList(),
    // ── Tickets ──
    val verCerrados: Boolean = false,
    val tickets: List<ServicioPortalTicketDto>? = null,
    val errorTickets: String? = null,
    val refrescando: Boolean = false,
    val ticket: ServicioPortalTicketDto? = null,
    val errorTicket: String? = null,
    val ocupado: Boolean = false,
    val errorAccion: String? = null,
    // ── Mensajes ──
    val carriles: List<ServicioPortalCarrilDto> = emptyList(),
    val mensajes: List<ServicioPortalMensajeDto> = emptyList(),
    val carrilId: Long? = null,
    val cargandoSala: Boolean = true,
    val errorSala: String? = null,
    val enviando: Boolean = false,
    // ── Caja fuerte ──
    val caja: CajaPortalVistaDto? = null,
    val cargandoCaja: Boolean = true,
    val errorCaja: String? = null,
    val cajaOcupado: Boolean = false,
    /** Ficha de 5 minutos: vive solo en memoria, nunca en el teléfono. */
    val cajaFicha: String? = null,
    val cajaHasta: Long? = null,
    val cajaVisible: Map<Long, String> = emptyMap(),
)

/** Lo que las pantallas del portal le piden al ViewModel (aparte, para pintarlas en las capturas sin sesión ni red). */
interface PortalAcciones {
    fun avisar(m: String?) {}
    fun cambiarVista(cerrados: Boolean) {}
    fun cargarTickets(refresco: Boolean = false) {}
    fun abrirTicket(id: Long) {}
    fun levantar(titulo: String, descripcion: String, quien: String, sucursalId: Long?, alCrear: (Long) -> Unit) {}
    fun responder(id: Long, conforme: Boolean, estrellas: Int, comentario: String, alListo: () -> Unit) {}
    fun empezarSondeo() {}
    fun pararSondeo() {}
    fun reintentarSala() {}
    fun elegirCarril(id: Long) {}
    fun escribir(texto: String, alEnviar: () -> Unit) {}
    fun cargarCaja() {}
    fun abrirCaja(contrasena: String) {}
    fun configurarCaja(entrada: String, nueva: String, correo: String, alTerminar: () -> Unit) {}
    fun guardarEquipo(sucursalId: Long?, etiqueta: String, usuario: String, contrasena: String, alTerminar: () -> Unit) {}
    fun limpiarErrorCaja() {}
    fun cerrarCaja() {}
    fun verSecreto(id: Long) {}
    fun taparSecreto(id: Long) {}
}

class ServicioPortalViewModel(app: Application) : AndroidViewModel(app), PortalAcciones {
    private val auth = AuthRepository(app.applicationContext)

    // Sin X-Company-Id: la empresa va dentro del token del portal. Sin cola sin conexión para lo que se manda
    // (ver `OfflineHttpInterceptor.SOLO_EN_LINEA`): un ticket o un mensaje del cliente no se encola.
    private val api: ServicioPortalApi = ApiClient.authed(tokenProvider = { auth.token() }).create(ServicioPortalApi::class.java)

    private val _state = MutableStateFlow(ServicioPortalUiState(esSucursal = ServicioPortalRules.esSucursal(auth.loadSession())))
    val state: StateFlow<ServicioPortalUiState> = _state
    private var arrancado = false
    private var sondeo: Job? = null
    private val llamadas = LlamadaClienteRepository(app)
    private var vigiaLlamadas: Job? = null

    fun arrancar() {
        if (arrancado) return
        arrancado = true
        viewModelScope.launch {
            runCatching { api.yo() }.onSuccess { y -> _state.update { it.copy(yo = y, esSucursal = y.tipo == "sucursal") } }
        }
        cargarTickets()
    }

    override fun avisar(m: String?) = _state.update { it.copy(aviso = m) }

    // ── Llamadas ────────────────────────────────────────────────────────────────────────────────────

    /** Con una videollamada por empezar pregunta cada 15 s para abrirla sola; si no, cada minuto. Solo con la app a la vista. */
    fun empezarLlamadas() {
        if (vigiaLlamadas?.isActive == true) return
        vigiaLlamadas = viewModelScope.launch {
            while (isActive) {
                runCatching { llamadas.estadoPortal() }.onSuccess { e ->
                    _state.update { it.copy(llamadasActivas = e.activas == true, invitaciones = LlamadaClienteRules.vigentes(e.invitaciones)) }
                }
                delay(LlamadaClienteRules.cadaMs(_state.value.invitaciones))
            }
        }
    }

    fun pararLlamadas() {
        vigiaLlamadas?.cancel()
        vigiaLlamadas = null
    }

    // ── Tickets ─────────────────────────────────────────────────────────────────────────────────────

    override fun cambiarVista(cerrados: Boolean) {
        if (cerrados == _state.value.verCerrados) return
        _state.update { it.copy(verCerrados = cerrados, tickets = null) }
        cargarTickets()
    }

    override fun cargarTickets(refresco: Boolean) {
        _state.update { it.copy(refrescando = refresco, errorTickets = null) }
        val vista = if (_state.value.verCerrados) "terminados" else "abiertos"
        viewModelScope.launch {
            val r = runCatching { api.tickets(vista) }
            _state.update {
                if (it.verCerrados != (vista == "terminados")) return@update it
                it.copy(
                    tickets = r.getOrNull() ?: it.tickets,
                    errorTickets = r.exceptionOrNull()?.toUserMessage("No se pudieron cargar tus tickets"),
                    refrescando = false,
                )
            }
        }
    }

    override fun abrirTicket(id: Long) {
        if (_state.value.ticket?.id != id) _state.update { it.copy(ticket = null) }
        _state.update { it.copy(errorTicket = null, errorAccion = null) }
        viewModelScope.launch {
            val r = runCatching { api.ticket(id) }
            _state.update {
                it.copy(ticket = r.getOrNull() ?: it.ticket, errorTicket = r.exceptionOrNull()?.toUserMessage("No se pudo abrir el ticket"))
            }
        }
    }

    override fun levantar(titulo: String, descripcion: String, quien: String, sucursalId: Long?, alCrear: (Long) -> Unit) {
        if (_state.value.ocupado) return
        _state.update { it.copy(ocupado = true, errorAccion = null) }
        viewModelScope.launch {
            try {
                val r = api.levantar(
                    ServicioPortalNuevoBody(
                        titulo = titulo.trim().take(ServicioPortalRules.TITULO_MAX),
                        descripcion = descripcion.trim().take(ServicioPortalRules.DETALLE_MAX).ifEmpty { null },
                        quien = quien.trim().take(ServicioPortalRules.QUIEN_MAX).ifEmpty { null },
                        sucursalId = sucursalId,
                    ),
                )
                _state.update { it.copy(ocupado = false, aviso = "Listo. Tu folio es ${r.folio ?: r.id}.", verCerrados = false) }
                cargarTickets(refresco = true)
                alCrear(r.id)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _state.update { it.copy(ocupado = false, errorAccion = e.toUserMessage("No se pudo levantar el ticket")) }
            }
        }
    }

    override fun responder(id: Long, conforme: Boolean, estrellas: Int, comentario: String, alListo: () -> Unit) {
        if (_state.value.ocupado) return
        _state.update { it.copy(ocupado = true, errorAccion = null) }
        viewModelScope.launch {
            try {
                api.conformidad(
                    id,
                    ServicioPortalConformidadBody(
                        conforme = conforme,
                        calificacion = if (conforme) estrellas.coerceIn(1, 5) else null,
                        comentario = comentario.trim().take(ServicioPortalRules.COMENTARIO_MAX).ifEmpty { null },
                    ),
                )
                _state.update {
                    it.copy(ocupado = false, aviso = if (conforme) "Gracias. El ticket quedó cerrado." else "Lo regresamos al técnico con tu comentario.")
                }
                alListo()
                abrirTicket(id)
                cargarTickets(refresco = true)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _state.update { it.copy(ocupado = false, errorAccion = e.toUserMessage("No se pudo guardar tu respuesta")) }
            }
        }
    }

    // ── Mensajes ────────────────────────────────────────────────────────────────────────────────────

    /** Mientras la pantalla de mensajes está a la vista, pregunta por lo nuevo cada 6 s (como la web). */
    override fun empezarSondeo() {
        if (sondeo?.isActive == true) return
        sondeo = viewModelScope.launch {
            cargarSala()
            var vuelta = 0
            while (isActive) {
                delay(ServicioPortalRules.SONDEO_MS)
                vuelta++
                val hasta = _state.value.mensajes.lastOrNull()?.id
                val desde = if (ServicioPortalRules.tocaCompleta(vuelta)) null else hasta
                runCatching { api.sala(desde) }.onSuccess { r ->
                    _state.update { it.copy(mensajes = ServicioPortalRules.alDia(it.mensajes, r.mensajes.orEmpty(), hasta, completa = desde == null)) }
                }
            }
        }
    }

    override fun pararSondeo() {
        sondeo?.cancel()
        sondeo = null
    }

    private suspend fun cargarSala() {
        _state.update { it.copy(errorSala = null) }
        val r = runCatching { api.sala() }
        _state.update { s ->
            val v = r.getOrNull()
            val carriles = v?.carriles ?: s.carriles
            s.copy(
                carriles = carriles,
                carrilId = s.carrilId?.takeIf { id -> carriles.any { it.id == id } } ?: carriles.firstOrNull()?.id,
                mensajes = ServicioPortalRules.juntar(s.mensajes, v?.mensajes.orEmpty()),
                cargandoSala = false,
                errorSala = r.exceptionOrNull()?.toUserMessage("No se pudieron cargar tus mensajes"),
            )
        }
    }

    override fun reintentarSala() {
        viewModelScope.launch { cargarSala() }
    }

    override fun elegirCarril(id: Long) = _state.update { it.copy(carrilId = id, errorSala = null) }

    override fun escribir(texto: String, alEnviar: () -> Unit) {
        val t = texto.trim()
        val carril = _state.value.carrilId ?: return
        if (t.isEmpty() || _state.value.enviando) return
        _state.update { it.copy(enviando = true, errorSala = null) }
        viewModelScope.launch {
            try {
                val m = api.escribir(ServicioPortalEscribirBody(carrilId = carril, texto = t.take(ServicioPortalRules.TEXTO_MAX)))
                _state.update { it.copy(enviando = false, mensajes = ServicioPortalRules.juntar(it.mensajes, listOf(m))) }
                alEnviar()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _state.update { it.copy(enviando = false, errorSala = e.toUserMessage("No se pudo mandar tu mensaje")) }
            }
        }
    }

    // ── Caja fuerte ─────────────────────────────────────────────────────────────────────────────────

    override fun cargarCaja() {
        _state.update { it.copy(errorCaja = null, cargandoCaja = it.caja == null) }
        viewModelScope.launch {
            val r = runCatching { api.caja() }
            _state.update {
                it.copy(
                    caja = r.getOrNull() ?: it.caja,
                    cargandoCaja = false,
                    errorCaja = r.exceptionOrNull()?.toUserMessage("No se pudo cargar tu caja fuerte"),
                )
            }
        }
    }

    override fun abrirCaja(contrasena: String) {
        if (contrasena.isEmpty() || _state.value.cajaOcupado) return
        _state.update { it.copy(cajaOcupado = true, errorCaja = null) }
        viewModelScope.launch {
            try {
                val f = api.abrirCaja(CajaContrasenaBody(contrasena))
                // El servidor manda la hora de cierre; si no viene, rige la vigencia de 5 minutos.
                val hasta = f.venceEn?.takeIf { it > System.currentTimeMillis() } ?: (System.currentTimeMillis() + 5 * 60 * 1000L)
                _state.update { it.copy(cajaOcupado = false, cajaFicha = f.ficha, cajaHasta = hasta) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _state.update { it.copy(cajaOcupado = false, errorCaja = e.toUserMessage("No se pudo abrir la caja")) }
            }
        }
    }

    override fun limpiarErrorCaja() = _state.update { it.copy(errorCaja = null) }

    override fun configurarCaja(entrada: String, nueva: String, correo: String, alTerminar: () -> Unit) =
        guardarEnCaja("No se pudo guardar la contraseña de tu caja", alTerminar) {
            api.configurarCaja(CajaConfigurarBody(entrada, nueva, correo.trim()))
        }

    override fun guardarEquipo(sucursalId: Long?, etiqueta: String, usuario: String, contrasena: String, alTerminar: () -> Unit) {
        val ficha = _state.value.cajaFicha
        if (ficha == null) {
            _state.update { it.copy(errorCaja = "La caja se cerró. Ábrela otra vez para guardar.") }
            return
        }
        guardarEnCaja("No se pudo guardar el equipo", alTerminar) {
            api.guardarEquipo(CajaEquipoBody(sucursalId, etiqueta.trim(), usuario.trim().ifEmpty { null }, contrasena.ifEmpty { null }, contrasena.isEmpty(), ficha))
        }
    }

    private fun guardarEnCaja(siFalla: String, alTerminar: () -> Unit, enviar: suspend () -> Unit) {
        if (_state.value.cajaOcupado) return
        _state.update { it.copy(cajaOcupado = true, errorCaja = null) }
        viewModelScope.launch {
            try {
                enviar()
                _state.update { it.copy(cajaOcupado = false) }
                alTerminar()
                cargarCaja()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _state.update { it.copy(cajaOcupado = false, errorCaja = e.toUserMessage(siFalla)) }
            }
        }
    }

    override fun cerrarCaja() = _state.update { it.copy(cajaFicha = null, cajaHasta = null, cajaVisible = emptyMap()) }

    override fun verSecreto(id: Long) {
        val ficha = _state.value.cajaFicha ?: return
        if (_state.value.cajaOcupado) return
        _state.update { it.copy(cajaOcupado = true, errorCaja = null) }
        viewModelScope.launch {
            try {
                val v = api.verSecreto(id, CajaFichaBody(ficha))
                _state.update { it.copy(cajaOcupado = false, cajaVisible = it.cajaVisible + (id to v.contrasena)) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                // Ficha vencida: se cierra para volver a abrirla.
                if (e is retrofit2.HttpException && (e.code() == 401 || e.code() == 403)) cerrarCaja()
                _state.update { it.copy(cajaOcupado = false, errorCaja = e.toUserMessage("No se pudo ver la contraseña")) }
            }
        }
    }

    override fun taparSecreto(id: Long) = _state.update { it.copy(cajaVisible = it.cajaVisible - id) }

    override fun onCleared() {
        pararSondeo()
        cerrarCaja()
    }
}
