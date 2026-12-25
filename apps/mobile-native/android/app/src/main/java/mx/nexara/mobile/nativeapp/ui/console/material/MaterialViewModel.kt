package mx.nexara.mobile.nativeapp.ui.console.material

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.PuedeAsignarDto
import mx.nexara.mobile.nativeapp.data.api.SolicitudMaterialDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.asignaciones.AsignacionesRepository
import mx.nexara.mobile.nativeapp.data.material.MaterialRepository

data class MaterialUiState(
    /** Qué puede asignar quien mira; `null` hasta que contesta la API. */
    val puede: PuedeAsignarDto? = null,
    /** `null` hasta saber si ve lo de todos o solo lo suyo. */
    val vista: MaterialRules.Vista? = null,
    val filas: List<SolicitudMaterialDto>? = null,
    val error: String? = null,
    val refrescando: Boolean = false,
    val ocupada: Long? = null,
    val mensaje: String? = null,
) {
    val opera: Boolean get() = puede?.material == true
}

/** «Material» dentro de Herramientas. Un refresco fallido conserva lo que ya se veía y lo dice encima. */
class MaterialViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = MaterialRepository(app.applicationContext)
    private val asignaciones = AsignacionesRepository(app.applicationContext)
    val miId: Long? = AuthRepository(app.applicationContext).loadSession()?.id

    private val _state = MutableStateFlow(MaterialUiState())
    val state: StateFlow<MaterialUiState> = _state
    private var lectura: Job? = null

    /** Lo que puede hacer manda también en el botón de «Préstamos», así que se pregunta al abrir el módulo. */
    fun arrancar() {
        if (_state.value.vista == null && lectura?.isActive != true) lectura = viewModelScope.launch { leer() }
    }

    fun refrescar() {
        lectura?.cancel()
        _state.update { it.copy(refrescando = true) }
        lectura = viewModelScope.launch { leer() }
    }

    fun cambiarVista(v: MaterialRules.Vista) {
        if (v == _state.value.vista) return
        lectura?.cancel()
        _state.update { it.copy(vista = v, filas = null, error = null) }
        lectura = viewModelScope.launch { leer() }
    }

    fun limpiarMensaje() = _state.update { it.copy(mensaje = null) }

    fun hecho(mensaje: String) {
        _state.update { it.copy(mensaje = mensaje) }
        refrescar()
    }

    fun cancelar(x: SolicitudMaterialDto) {
        if (_state.value.ocupada != null) return
        _state.update { it.copy(ocupada = x.id) }
        viewModelScope.launch {
            val aviso = try {
                repo.cancelar(x.id)
                if (MaterialRules.Estatus.de(x) == MaterialRules.Estatus.APARTADO) "Cancelado. Lo apartado quedó libre." else "Solicitud cancelada."
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                e.toUserMessage("No se pudo cancelar")
            }
            _state.update { it.copy(ocupada = null, mensaje = aviso) }
            refrescar()
        }
    }

    private suspend fun leer() {
        try {
            if (_state.value.puede == null) {
                val puede = asignaciones.opciones().puede ?: PuedeAsignarDto()
                _state.update {
                    it.copy(puede = puede, vista = it.vista ?: if (puede.material == true) MaterialRules.Vista.ABIERTAS else MaterialRules.Vista.MIO)
                }
            }
            val vista = _state.value.vista ?: MaterialRules.Vista.MIO
            val filas = if (vista == MaterialRules.Vista.MIO) repo.mio() else repo.deTodos(soloAbiertas = vista == MaterialRules.Vista.ABIERTAS)
            _state.update { it.copy(filas = filas, error = null, refrescando = false) }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            _state.update { it.copy(error = e.toUserMessage("No se pudo cargar el material"), refrescando = false) }
        }
    }
}
