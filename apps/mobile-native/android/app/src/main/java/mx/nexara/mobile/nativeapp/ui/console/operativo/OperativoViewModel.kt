package mx.nexara.mobile.nativeapp.ui.console.operativo

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalDto
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalFilaDto
import mx.nexara.mobile.nativeapp.data.api.OperativoActividadDto
import mx.nexara.mobile.nativeapp.data.api.OperativoResumenDto
import mx.nexara.mobile.nativeapp.data.api.ClienteReconocidoDto
import mx.nexara.mobile.nativeapp.data.api.ProspectoDto
import mx.nexara.mobile.nativeapp.data.api.ProspectoMandadoDto
import mx.nexara.mobile.nativeapp.data.api.ProspectosDto
import mx.nexara.mobile.nativeapp.ui.console.ventas.VentasRules
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.OperativoRepository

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
    val clienteAbierto: Long? = null,
    val cliente: ClienteFinalDto? = null,
    val errorCliente: String? = null,
    val creando: Boolean = false,
    val errorTarea: String? = null,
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

    private fun lista(v: OperativoRules.Vista): List<Any>? = when (v) {
        OperativoRules.Vista.COMERCIAL -> _state.value.comercial
        OperativoRules.Vista.TAREAS -> _state.value.tareas
        OperativoRules.Vista.CLIENTES -> _state.value.clientes
        OperativoRules.Vista.PROSPECTOS -> _state.value.prospectos?.let { it.filas.orEmpty() }
    }

    private fun cargarVista(refresco: Boolean) {
        val v = _state.value.vista
        _state.update { if (refresco) it.copy(refrescando = true, aviso = null) else it.copy(cargando = true, error = null) }
        viewModelScope.launch {
            // El resumen da las cifras de las pastillas; si falla, las pastillas van sin cifra.
            runCatching { repo.resumen() }.getOrNull()?.let { r -> _state.update { it.copy(resumen = r) } }
            try {
                when (v) {
                    OperativoRules.Vista.COMERCIAL -> {
                        val l = repo.actividades("comercial")
                        _state.update { it.copy(comercial = l) }
                    }
                    OperativoRules.Vista.TAREAS -> {
                        val l = repo.actividades("tarea")
                        _state.update { it.copy(tareas = l) }
                    }
                    OperativoRules.Vista.CLIENTES -> {
                        val l = repo.clientes()
                        _state.update { it.copy(clientes = l) }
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

    fun abrirCliente(id: Long?) {
        _state.update { it.copy(clienteAbierto = id, cliente = null, errorCliente = null) }
        if (id != null) cargarCliente(id)
    }

    fun reintentarCliente() = _state.value.clienteAbierto?.let(::cargarCliente)

    private fun cargarCliente(id: Long) {
        viewModelScope.launch {
            try {
                val c = repo.cliente(id)
                _state.update { if (it.clienteAbierto == id) it.copy(cliente = c) else it }
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                _state.update { it.copy(errorCliente = e.toUserMessage("No se pudo abrir el cliente")) }
            }
        }
    }

    /** Una tarea para uno mismo. Un toque a la vez: se ignora el segundo mientras guarda. */
    fun nuevaTarea(titulo: String, fecha: String?, onListo: () -> Unit) {
        if (_state.value.creando) return
        OperativoRules.faltaTarea(titulo)?.let { f -> _state.update { it.copy(errorTarea = f) }; return }
        _state.update { it.copy(creando = true, errorTarea = null) }
        viewModelScope.launch {
            try {
                repo.nuevaTarea(titulo, fecha)
                _state.update {
                    it.copy(creando = false, tareas = null, aviso = null, vista = OperativoRules.Vista.TAREAS)
                }
                onListo()
                cargarVista(refresco = false)
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                _state.update { it.copy(creando = false, errorTarea = e.toUserMessage("No se pudo crear la tarea")) }
            }
        }
    }

    fun limpiarErrorTarea() = _state.update { it.copy(errorTarea = null) }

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
