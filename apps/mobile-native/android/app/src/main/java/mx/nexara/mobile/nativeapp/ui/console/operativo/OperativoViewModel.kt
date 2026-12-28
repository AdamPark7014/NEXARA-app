package mx.nexara.mobile.nativeapp.ui.console.operativo

import mx.nexara.mobile.nativeapp.ui.console.PorRol
import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalDto
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalBody
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalFilaDto
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalParecidoDto
import mx.nexara.mobile.nativeapp.data.api.NuevaOperativaBody
import mx.nexara.mobile.nativeapp.data.api.OperativoPersonaDto
import mx.nexara.mobile.nativeapp.data.api.OperativoActividadDto
import mx.nexara.mobile.nativeapp.data.api.OperativoResumenDto
import mx.nexara.mobile.nativeapp.data.api.ClienteReconocidoDto
import mx.nexara.mobile.nativeapp.data.api.ProspectoDto
import mx.nexara.mobile.nativeapp.data.api.ProspectoMandadoDto
import mx.nexara.mobile.nativeapp.data.api.ProspectosDto
import mx.nexara.mobile.nativeapp.data.api.leerDeApoyo
import mx.nexara.mobile.nativeapp.ui.console.ventas.VentasRules
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.OperativoRepository

/** Lo que se abre encima de Operativo. */
sealed interface HojaOperativo {
    data class Ficha(val id: Long) : HojaOperativo

    /** Alta (`cliente` null) o edición. `paraVenta`: el alta se pidió desde una venta y regresa a ella. */
    data class Cliente(val cliente: ClienteFinalDto?, val paraVenta: Boolean = false) : HojaOperativo

    /** La venta o tarea de `OperativoUiState.nueva`. */
    data object Nueva : HojaOperativo
}

data class OperativoUiState(
    val vista: OperativoRules.Vista = OperativoRules.Vista.TAREAS,
    val resumen: OperativoResumenDto? = null,
    /** null = no se ha cargado esa vista. */
    val comercial: List<OperativoActividadDto>? = null,
    val tareas: List<OperativoActividadDto>? = null,
    val clientes: List<ClienteFinalFilaDto>? = null,
    val prospectos: ProspectosDto? = null,
    val cargando: Boolean = false,
    val refrescando: Boolean = false,
    val error: String? = null,
    val aviso: String? = null,
    val terminadas: Boolean = false,
    val archivados: Boolean = false,
    val hoja: HojaOperativo? = null,
    val cliente: ClienteFinalDto? = null,
    val errorCliente: String? = null,
    val nueva: OperativoRules.Nueva? = null,
    /** null = todavía no se sabe a quién se le puede dar. */
    val gente: List<OperativoPersonaDto>? = null,
    /** No se pudo leer: [gente] vacía por una falla, no porque nadie más la pueda llevar. */
    val genteNoCargo: Boolean = false,
    /** Los vigentes, para elegir en una venta; null = no se han leído. */
    val vigentes: List<ClienteFinalFilaDto>? = null,
    val parecidos: List<ClienteFinalParecidoDto> = emptyList(),
    val guardando: Boolean = false,
    val errorHoja: String? = null,
    /** Mandar un prospecto a un cliente que ya existe (5.4). */
    val mandando: Boolean = false,
    val errorMandar: String? = null,
    /** Lo que salió bien: se muestra una vez y se borra. */
    val listo: String? = null,
)

class OperativoViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = OperativoRepository(app.applicationContext)
    private val _state = MutableStateFlow(OperativoUiState())
    val state: StateFlow<OperativoUiState> = _state
    private var arrancado = false
    private val sesion = AuthRepository(app.applicationContext).loadSession()
    val yo = sesion?.id ?: 0L

    /** Ventas y finanzas agregan solo lo suyo: no se les pregunta quién la lleva. */
    val soloMia = PorRol.soloSusTareas(sesion)

    fun arrancar() {
        // La tarjeta Comercial u Operativo del Inicio pide su área; se toma una sola vez.
        OperativoRules.areaPedida?.let { area ->
            OperativoRules.areaPedida = null
            if (OperativoRules.areaDe(_state.value.vista) != area) {
                if (arrancado) cambiarVista(area.vistas.first()) else _state.update { it.copy(vista = area.vistas.first()) }
            }
        }
        if (arrancado) return
        arrancado = true
        cargarVista(refresco = false)
    }

    fun refrescar() = cargarVista(refresco = true)

    fun descartarAviso() = _state.update { it.copy(aviso = null) }

    fun cambiarVista(v: OperativoRules.Vista) {
        _state.update { it.copy(vista = v, error = null) }
        if (lista(v) == null) cargarVista(refresco = false)
    }

    fun verTerminadas(si: Boolean) {
        if (_state.value.terminadas == si) return
        _state.update { it.copy(terminadas = si, comercial = null, tareas = null, error = null, aviso = null) }
        cargarVista(refresco = false)
    }

    fun verArchivados(si: Boolean) {
        if (_state.value.archivados == si) return
        _state.update { it.copy(archivados = si, clientes = null, error = null, aviso = null) }
        cargarVista(refresco = false)
    }

    private fun lista(v: OperativoRules.Vista): List<Any>? = when (v) {
        OperativoRules.Vista.COMERCIAL -> _state.value.comercial
        OperativoRules.Vista.TAREAS -> _state.value.tareas
        OperativoRules.Vista.CLIENTES -> _state.value.clientes
        OperativoRules.Vista.PROSPECTOS -> _state.value.prospectos?.let { it.filas.orEmpty() }
    }

    private fun cargarVista(refresco: Boolean) {
        val pedido = _state.value
        val v = pedido.vista
        _state.update { if (refresco) it.copy(refrescando = true, aviso = null) else it.copy(cargando = true, error = null) }
        viewModelScope.launch {
            // El resumen da las cifras de las pastillas; si falla, las pastillas van sin cifra.
            runCatching { repo.resumen() }.getOrNull()?.let { r -> _state.update { it.copy(resumen = r) } }
            try {
                when (v) {
                    OperativoRules.Vista.COMERCIAL -> {
                        val l = repo.actividades("comercial", pedido.terminadas)
                        _state.update { if (it.terminadas == pedido.terminadas) it.copy(comercial = l) else it }
                    }
                    OperativoRules.Vista.TAREAS -> {
                        val l = repo.actividades("tarea", pedido.terminadas)
                        _state.update { if (it.terminadas == pedido.terminadas) it.copy(tareas = l) else it }
                    }
                    OperativoRules.Vista.CLIENTES -> {
                        val l = repo.clientes(pedido.archivados)
                        _state.update { if (it.archivados == pedido.archivados) it.copy(clientes = l) else it }
                    }
                    OperativoRules.Vista.PROSPECTOS -> {
                        val l = repo.prospectos()
                        _state.update { it.copy(prospectos = l) }
                    }
                }
                _state.update { it.copy(cargando = false, refrescando = false, error = null) }
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                val msg = e.toUserMessage("No se pudo cargar Operativo")
                _state.update { s ->
                    val hayDatos = lista(v) != null
                    s.copy(cargando = false, refrescando = false, error = if (hayDatos) null else msg, aviso = if (hayDatos) msg else null)
                }
            }
        }
    }

    // ── Clientes finales ─────────────────────────────────────────────────────

    fun abrirCliente(id: Long) {
        _state.update { it.copy(hoja = HojaOperativo.Ficha(id), cliente = null, errorCliente = null, errorHoja = null) }
        cargarCliente(id)
    }

    fun reintentarCliente() = (_state.value.hoja as? HojaOperativo.Ficha)?.let { cargarCliente(it.id) }

    private fun cargarCliente(id: Long) {
        _state.update { it.copy(errorCliente = null) }
        viewModelScope.launch {
            val abierta = HojaOperativo.Ficha(id)
            try {
                val c = repo.cliente(id)
                _state.update { if (it.hoja == abierta) it.copy(cliente = c, errorCliente = null) else it }
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                val msg = e.toUserMessage("No se pudo abrir el cliente")
                _state.update { if (it.hoja == abierta) it.copy(errorCliente = msg) else it }
            }
        }
    }

    fun altaDeCliente(paraVenta: Boolean = false) = abrir(HojaOperativo.Cliente(null, paraVenta))

    fun editarCliente(c: ClienteFinalDto) = abrir(HojaOperativo.Cliente(c))

    private fun abrir(hoja: HojaOperativo) = _state.update { it.copy(hoja = hoja, parecidos = emptyList(), errorHoja = null) }

    /** Cierra la de encima: de editar se regresa a la ficha y de un alta pedida por una venta, a la venta. */
    fun cerrarHoja() {
        if (_state.value.guardando) return
        val hoja = _state.value.hoja
        when {
            hoja is HojaOperativo.Cliente && hoja.cliente != null -> abrirCliente(hoja.cliente.id)
            hoja is HojaOperativo.Cliente && hoja.paraVenta -> abrir(HojaOperativo.Nueva)
            else -> soltarHoja()
        }
    }

    /** Para irse a otra pantalla: no se regresa a ninguna hoja. */
    fun soltarHoja() = _state.update { it.copy(hoja = null, nueva = null, cliente = null, parecidos = emptyList(), errorHoja = null) }

    fun olvidarParecidos() = _state.update { if (it.parecidos.isEmpty()) it else it.copy(parecidos = emptyList()) }

    /** Al dar de alta primero se revisa si ya existe; `aunque` = «No, es otro». */
    /** El alta que se mandó y no se supo si quedó: si se repite igual, el servidor contesta la que ya guardó. */
    private var altaSinRespuesta: ClienteFinalBody? = null

    fun guardarCliente(datos: ClienteFinalBody, aunque: Boolean = false) {
        val hoja = _state.value.hoja as? HojaOperativo.Cliente ?: return
        guardar(if (hoja.cliente != null) "No se pudo guardar" else "No se pudo dar de alta el cliente") {
            if (hoja.cliente != null) {
                repo.editarCliente(hoja.cliente.id, datos)
                _state.update { it.copy(listo = "Datos guardados.") }
                clientesCambiaron()
                abrirCliente(hoja.cliente.id)
                return@guardar
            }
            // Sin saltarla, la revisión encontraría como «parecido» al cliente que esta misma alta acaba de guardar.
            if (!aunque && datos != altaSinRespuesta) {
                // Si la revisión falla no se detiene a nadie: el servidor rechaza el mismo nombre.
                val hay = try {
                    repo.parecidos(datos.nombre, datos.rfc)
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Throwable) {
                    emptyList()
                }
                if (hay.isNotEmpty()) {
                    _state.update { it.copy(parecidos = hay) }
                    return@guardar
                }
            }
            altaSinRespuesta = datos
            val c = repo.crearCliente(datos)
            altaSinRespuesta = null
            _state.update { it.copy(listo = "${c.nombre.orEmpty()} quedó en clientes finales.") }
            quedo(c.id ?: 0L, c.nombre, hoja.paraVenta)
        }
    }

    /** El que ya existía, en lugar de repetirlo. */
    fun usarParecido(p: ClienteFinalParecidoDto) {
        val hoja = _state.value.hoja as? HojaOperativo.Cliente ?: return
        guardar("No se pudo reactivar") {
            if (p.archivado == true) repo.archivarCliente(p.id, archivar = false)
            quedo(p.id, p.nombre, hoja.paraVenta)
        }
    }

    private fun quedo(id: Long, nombre: String?, paraVenta: Boolean) {
        clientesCambiaron()
        if (paraVenta) {
            _state.update { it.copy(nueva = it.nueva?.copy(clienteId = id, clienteNombre = nombre)) }
            abrir(HojaOperativo.Nueva)
        } else {
            abrirCliente(id)
        }
    }

    fun archivar(c: ClienteFinalDto, si: Boolean) = guardar(if (si) "No se pudo archivar" else "No se pudo reactivar") {
        repo.archivarCliente(c.id, si)
        val nombre = c.nombre.orEmpty()
        _state.update { it.copy(listo = if (si) "$nombre quedó archivado. Lo suyo se conserva." else "$nombre está vigente otra vez.") }
        clientesCambiaron()
        cargarCliente(c.id)
    }

    /** La lista de abajo y la de elegir se vuelven a leer. */
    private fun clientesCambiaron() {
        _state.update { it.copy(vigentes = null) }
        if (_state.value.vista == OperativoRules.Vista.CLIENTES) cargarVista(refresco = true) else _state.update { it.copy(clientes = null) }
    }

    // ── Una venta o una tarea ────────────────────────────────────────────────

    fun nueva(comercial: Boolean, cliente: ClienteFinalDto? = null) {
        _state.update {
            it.copy(
                nueva = OperativoRules.Nueva(comercial, hoyMexico(), clienteId = cliente?.id, clienteNombre = cliente?.nombre),
                gente = null,
                genteNoCargo = false,
            )
        }
        abrir(HojaOperativo.Nueva)
        cargarGente()
        if (comercial) cargarVigentes()
    }

    fun cargarGente() {
        if (soloMia) {
            _state.update { s -> s.copy(gente = emptyList(), genteNoCargo = false, nueva = s.nueva?.copy(responsableId = yo)) }
            return
        }
        viewModelScope.launch {
            val leida = leerDeApoyo { repo.asignables() }
            val gente = leida.orEmpty()
            _state.update { s -> s.copy(gente = gente, genteNoCargo = leida == null, nueva = s.nueva?.copy(responsableId = s.nueva.responsableId ?: OperativoRules.responsableInicial(gente, yo))) }
        }
    }

    fun cargarVigentes() {
        if (_state.value.vigentes != null) return
        _state.update { it.copy(errorHoja = null) }
        viewModelScope.launch {
            try {
                val l = repo.clientes(archivados = false)
                _state.update { it.copy(vigentes = l) }
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                _state.update { it.copy(errorHoja = e.toUserMessage("No se pudo traer la lista de clientes")) }
            }
        }
    }

    fun cambiarNueva(n: OperativoRules.Nueva) = _state.update { it.copy(nueva = n) }

    fun crear() {
        val n = _state.value.nueva ?: return
        if (OperativoRules.faltaNueva(n, _state.value.gente) != null) return
        guardar(if (n.comercial) "No se pudo crear la venta" else "No se pudo crear la tarea") {
            val r = repo.crearActividad(
                NuevaOperativaBody(
                    tipo = if (n.comercial) "comercial" else "tarea",
                    titulo = n.titulo.trim(),
                    descripcion = n.nota.trim().ifEmpty { null },
                    responsableId = n.responsableId,
                    fecha = n.fecha,
                    clienteFinalId = n.clienteId.takeIf { n.comercial },
                ),
            )
            soltarHoja()
            _state.update {
                it.copy(
                    listo = OperativoRules.avisoCreada(n.comercial, r.folio),
                    vista = if (n.comercial) OperativoRules.Vista.COMERCIAL else OperativoRules.Vista.TAREAS,
                    terminadas = false, comercial = null, tareas = null, vigentes = null, clientes = null, aviso = null,
                )
            }
            cargarVista(refresco = false)
        }
    }

    /** Un toque a la vez; el fallo se dice dentro de la hoja, que conserva lo escrito. */
    private fun guardar(fallo: String, bloque: suspend () -> Unit) {
        if (_state.value.guardando) return
        _state.update { it.copy(guardando = true, errorHoja = null) }
        viewModelScope.launch {
            try {
                bloque()
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                _state.update { it.copy(errorHoja = e.toUserMessage(fallo)) }
            } finally {
                _state.update { it.copy(guardando = false) }
            }
        }
    }

    fun listoVisto() = _state.update { it.copy(listo = null) }

    fun limpiarErrorMandar() = _state.update { it.copy(errorMandar = null) }

    /** Abre el proyecto o levanta el ticket de un cliente que ya existe. Un toque a la vez. */
    fun mandarProspecto(p: ProspectoDto, c: ClienteReconocidoDto, titulo: String, onListo: (ProspectoMandadoDto) -> Unit) {
        if (_state.value.mandando) return
        VentasRules.faltaEnMandar(c.vertiente, titulo)?.let { f -> _state.update { it.copy(errorMandar = f) }; return }
        val clienteId = c.id ?: return
        _state.update { it.copy(mandando = true, errorMandar = null) }
        viewModelScope.launch {
            try {
                val r = repo.mandarProspecto(p.id, c.vertiente.orEmpty(), clienteId, titulo)
                _state.update {
                    it.copy(mandando = false, listo = VentasRules.avisoMandado(c.vertiente, c.nombre, r.folio))
                }
                onListo(r)
                cargarVista(refresco = true)
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                _state.update { it.copy(mandando = false, errorMandar = e.toUserMessage("No se pudo mandar el prospecto")) }
            }
        }
    }
}
