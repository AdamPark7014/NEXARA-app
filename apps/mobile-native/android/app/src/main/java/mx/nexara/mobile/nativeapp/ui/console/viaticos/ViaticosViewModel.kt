package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.data.deshacer.Deshacer
import android.app.Application
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.FilaMesaDto
import mx.nexara.mobile.nativeapp.data.api.TicketPorFacturarDto
import mx.nexara.mobile.nativeapp.data.console.ActividadAdjuntosRepository
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.data.api.SaldoViaticosDto
import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import mx.nexara.mobile.nativeapp.data.api.errorDeApi
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.data.viaticos.ComprobacionTicketsRepository
import mx.nexara.mobile.nativeapp.data.viaticos.ComprobacionTicketsRules
import mx.nexara.mobile.nativeapp.data.viaticos.ViaticosRepository
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto

/**
 * «Mis viáticos» y, para quien autoriza, los de su gente.
 *
 * `GET viatics` ya viene filtrado por el servidor: a quien solo pide viáticos le
 * manda los suyos; a quien los administra, además los de su departamento. La app
 * solo los separa en dos pestañas comparando contra el id de la sesión.
 *
 * Un fallo al refrescar **no borra la lista**: se guarda el aviso aparte y lo que
 * ya se veía sigue en pantalla. En la calle, media lista vieja vale más que una
 * pantalla en blanco.
 */
data class ViaticosUiState(
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    /** Aviso de un refresco que falló; la lista de abajo sigue siendo la buena. */
    val error: String? = null,
    val mios: List<ViaticoDto> = emptyList(),
    val delEquipo: List<ViaticoDto> = emptyList(),
    val miUsuarioId: Long? = null,
    val puedeAutorizar: Boolean = false,
    val puedeAsignar: Boolean = false,
    val puedeDepositar: Boolean = false,
    val revisaTickets: Boolean = false,
    /** Dirección no pide: abre directo en lo del equipo. */
    val pideViaticos: Boolean = true,
    /** Alta en curso (incluye la subida de la foto). */
    val enviando: Boolean = false,
    val accionError: String? = null,
    val mensaje: String? = null,
    /** Actividades abiertas: a cuál se carga el viático nuevo. */
    val actividades: List<MyActivityItemDto> = emptyList(),
    /** La mesa de la gestora: `false` si su rol no la lleva o el servidor contestó 403. */
    val veMesa: Boolean = false,
    val mesa: List<FilaMesaDto> = emptyList(),
    val mesaCargando: Boolean = false,
    val mesaError: String? = null,
    /** La fila que se está aprobando o rechazando: sus botones se apagan (doble toque). */
    val mesaOcupada: String? = null,
    /** Al aprobar un ticket del mismo importe que otro ya aprobado: ¿es el mismo gasto o son dos? */
    val mesaPregunta: PreguntaMismoGasto? = null,
    /** Tickets aprobados sin factura; [puedeFacturar] solo la contadora. */
    val porFacturar: List<TicketPorFacturarDto> = emptyList(),
    val puedeFacturar: Boolean = false,
    /** El ticket que se está facturando. */
    val facturando: Long? = null,
    /** «Tu saldo de viáticos» (7.3). `null` mientras no llega o si la API aún no lo manda: no se inventan ceros. */
    val saldo: SaldoViaticosDto? = null,
) {
    /** Quien mira: decide qué pasos le tocan. */
    val quien: PasosViaticosRules.Quien
        get() = PasosViaticosRules.Quien(miUsuarioId, puedeAutorizar, puedeDepositar, revisaTickets)

    val pasosDelEquipo: List<PasosViaticosRules.Resumen> get() = PasosViaticosRules.resumen(delEquipo, quien)

    /** Cuántos del equipo esperan a quien mira, en cualquier paso: es la insignia de la pestaña. */
    val teTocan: Int get() = pasosDelEquipo.sumOf { it.teTocan }

    val vacio: Boolean get() = mios.isEmpty() && delEquipo.isEmpty()
}

/** La fila que se quiso aprobar y lo que la API dijo del otro ticket igual. */
data class PreguntaMismoGasto(val fila: FilaMesaDto, val mensaje: String)

class ViaticosViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = ViaticosRepository(app.applicationContext)
    private val comprobaciones = ComprobacionTicketsRepository(app.applicationContext)
    private val actividadesRepo = CoreActivitiesRepository(app.applicationContext)
    private val _state = MutableStateFlow(
        ViaticosUiState(
            miUsuarioId = repo.miUsuarioId(),
            puedeAutorizar = repo.administraViaticos(),
            puedeAsignar = ViaticoFirmaRules.puedeAsignar(repo.administraViaticos(), repo.rolQueFirma()),
            puedeDepositar = repo.administraContabilidad(),
            revisaTickets = repo.revisaTickets(),
            pideViaticos = repo.pideViaticos(),
            veMesa = repo.veMesa(),
        ),
    )
    val state: StateFlow<ViaticosUiState> = _state

    init {
        cargar()
        cargarActividades()
        if (_state.value.veMesa) cargarMesa()
        // Se deshizo un viático desde el aviso de abajo: la lista se vuelve a leer.
        viewModelScope.launch {
            Deshacer.deshechos.collect { if (it.tipo == Deshacer.TIPO_VIATICO) cargar(refresh = true) }
        }
    }

    fun cargar(refresh: Boolean = false) {
        _state.update {
            if (refresh) it.copy(refreshing = true) else it.copy(loading = true)
        }
        viewModelScope.launch {
            try {
                if (_state.value.pideViaticos) cargarSaldo()
                val todos = withContext(Dispatchers.IO) { repo.lista() }
                val yo = _state.value.miUsuarioId
                _state.update {
                    it.copy(
                        loading = false,
                        refreshing = false,
                        error = null,
                        mios = todos.filter { v -> yo == null || v.usuarioId == null || v.usuarioId == yo },
                        delEquipo = todos.filter { v -> yo != null && v.usuarioId != null && v.usuarioId != yo },
                    )
                }
            } catch (e: Throwable) {
                // Se conserva lo que ya estaba: el aviso va arriba, no en su lugar.
                _state.update {
                    it.copy(
                        loading = false,
                        refreshing = false,
                        error = e.toUserMessage("No se pudieron cargar tus viáticos"),
                    )
                }
            }
        }
    }

    /** Aparte de la lista: si el saldo falla, la lista se ve igual y la tira simplemente no sale. */
    private fun cargarSaldo() {
        viewModelScope.launch {
            val saldo = withContext(Dispatchers.IO) { runCatching { repo.miSaldo() }.getOrNull() }
            if (saldo != null) _state.update { it.copy(saldo = saldo) }
        }
    }

    /** La bandeja de la gestora. Un 403 esconde la pestaña: su rol no la lleva aunque la pista dijera que sí. */
    fun cargarMesa() {
        cargarPorFacturar()
        _state.update { it.copy(mesaCargando = true) }
        viewModelScope.launch {
            try {
                val bandeja = withContext(Dispatchers.IO) { repo.mesa() }
                _state.update { it.copy(mesaCargando = false, mesaError = null, mesa = bandeja.items.orEmpty()) }
            } catch (e: Throwable) {
                if ((e as? retrofit2.HttpException)?.code() == 403) {
                    _state.update { it.copy(mesaCargando = false, veMesa = false, mesa = emptyList()) }
                } else {
                    _state.update { it.copy(mesaCargando = false, mesaError = e.toUserMessage("No se pudo cargar la mesa")) }
                }
            }
        }
    }

    /** Si no carga (o su rol no la ve), se queda lo último leído: la pestaña solo sale cuando hay algo que facturar. */
    private fun cargarPorFacturar() {
        viewModelScope.launch {
            val r = withContext(Dispatchers.IO) { runCatching { repo.porFacturar() }.getOrNull() } ?: return@launch
            _state.update { it.copy(porFacturar = r.items.orEmpty(), puedeFacturar = r.puedeFacturarTickets == true) }
        }
    }

    fun noFacturable(id: Long) = conTicket(id, "Marcado como no facturable.") { repo.noFacturable(id) }

    /** Sube el XML, el PDF o los dos. Lo que no sea factura se dice por su nombre y no se manda nada. */
    fun facturar(id: Long, uris: List<Uri>) = conTicket(id, "Ticket facturado.") {
        val r = ActividadAdjuntosRepository(getApplication()).preparar(uris, FacturarTicketRules::rechazo)
        r.rechazos.firstOrNull()?.let { throw IllegalArgumentException(it) }
        if (r.listos.groupBy { FacturarTicketRules.extension(it.nombre) }.any { it.value.size > 1 }) {
            throw IllegalArgumentException("Elige un solo XML y un solo PDF por ticket.")
        }
        repo.facturar(id, r.listos)
    }

    private fun conTicket(id: Long, hecho: String, accion: suspend () -> Unit) {
        if (_state.value.facturando != null) return
        _state.update { it.copy(facturando = id) }
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) { accion() }
                _state.update { s -> s.copy(facturando = null, mensaje = hecho, porFacturar = s.porFacturar.filterNot { it.id == id }) }
                cargarMesa()
            } catch (e: Throwable) {
                val texto = if (e is IllegalArgumentException) e.message else e.toUserMessage("No se pudo guardar")
                _state.update { it.copy(facturando = null, mensaje = texto) }
            }
        }
    }

    /** Aprueba o rechaza una fila de la mesa: un viático (autorizar) o un ticket (revisar), como la web. */
    fun resolverFila(fila: FilaMesaDto, aprobar: Boolean, motivo: String? = null, distinto: Boolean = false) {
        if (_state.value.mesaOcupada != null) return
        val accion = MesaViaticosRules.accion(fila)
        if (accion == MesaViaticosRules.Accion.NINGUNA) return
        _state.update { it.copy(mesaOcupada = fila.clave, mesaPregunta = null) }
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) {
                    when (accion) {
                        MesaViaticosRules.Accion.AUTORIZAR_VIATICO ->
                            if (aprobar) repo.aprobar(fila.entidadId, null, null) else repo.rechazar(fila.entidadId, motivo)
                        MesaViaticosRules.Accion.REVISAR_TICKET -> repo.revisarTicket(fila.entidadId, aprobar, motivo, distinto)
                        MesaViaticosRules.Accion.NINGUNA -> Unit
                    }
                }
                _state.update {
                    it.copy(
                        mesaOcupada = null,
                        mensaje = if (aprobar) MesaViaticosRules.avisoAprobado(fila) else MesaViaticosRules.avisoRechazado(fila),
                        mesa = it.mesa.filterNot { f -> f.clave == fila.clave },
                    )
                }
                cargarMesa()
                cargar(refresh = true)
            } catch (e: Throwable) {
                val err = e.errorDeApi("No se pudo guardar")
                if (err.codigo == ComprobacionTicketsRules.POSIBLE_MISMO_GASTO) {
                    // Ya hay otro ticket aprobado por lo mismo: se pregunta antes de contar dos veces.
                    _state.update { it.copy(mesaOcupada = null, mesaPregunta = PreguntaMismoGasto(fila, err.mensaje)) }
                } else {
                    _state.update { it.copy(mesaOcupada = null, mensaje = err.mensaje) }
                }
            }
        }
    }

    /** «Es el mismo gasto»: el ticket de la fila queda como respaldo del otro y no se suma. */
    fun juntarFila(fila: FilaMesaDto) {
        if (_state.value.mesaOcupada != null) return
        _state.update { it.copy(mesaOcupada = fila.clave, mesaPregunta = null) }
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) { comprobaciones.mismoGasto(fila.entidadId) }
                _state.update { it.copy(mesaOcupada = null, mensaje = "Listo: cuenta una sola vez.") }
                cargarMesa()
                cargar(refresh = true)
            } catch (e: Throwable) {
                _state.update { it.copy(mesaOcupada = null, mensaje = e.toUserMessage("No se pudo guardar")) }
            }
        }
    }

    fun cerrarPreguntaMesa() = _state.update { it.copy(mesaPregunta = null) }

    /** Aparte: sin actividades se puede pedir igual un viático suelto. */
    private fun cargarActividades() {
        viewModelScope.launch {
            val abiertas = withContext(Dispatchers.IO) {
                runCatching { actividadesRepo.myActivities().open.orEmpty() }.getOrDefault(emptyList())
            }
            _state.update { it.copy(actividades = abiertas) }
        }
    }

    fun limpiarMensaje() = _state.update { it.copy(mensaje = null) }

    fun limpiarAccionError() = _state.update { it.copy(accionError = null) }

    /**
     * Pide un viático nuevo. [onListo] solo corre si salió (o si quedó en cola):
     * mientras falle, la hoja se queda abierta con lo que la persona tecleó.
     */
    fun pedir(
        centavos: Long,
        motivo: String,
        categoria: String,
        actividadId: Long?,
        destino: DestinoElegido?,
        foraneo: Boolean,
        ticket: GeoPhoto?,
        onListo: () -> Unit,
    ) {
        if (_state.value.enviando) return
        _state.update { it.copy(enviando = true, accionError = null) }
        viewModelScope.launch {
            try {
                val alta = withContext(Dispatchers.IO) {
                    repo.crear(
                        centavos = centavos,
                        motivo = motivo,
                        categoria = categoria,
                        actividadId = actividadId,
                        destino = destino,
                        foraneo = foraneo,
                        ticket = ticket,
                    )
                }
                _state.update {
                    it.copy(
                        enviando = false,
                        mensaje = when {
                            alta.encolado ->
                                "Sin conexión: tu viático quedó en la cola y sale solo al volver la señal."
                            // Con id, el aviso de abajo dice «Solicitud enviada» con su «Deshacer».
                            alta.id != null -> null
                            else -> "Viático solicitado"
                        },
                    )
                }
                alta.id?.let { Deshacer.ofrecer("Solicitud de viático enviada", Deshacer.TIPO_VIATICO, listOf(it)) }
                onListo()
                cargar(refresh = true)
            } catch (e: Throwable) {
                _state.update {
                    it.copy(enviando = false, accionError = e.toUserMessage("No se pudo pedir el viático"))
                }
            }
        }
    }
}
