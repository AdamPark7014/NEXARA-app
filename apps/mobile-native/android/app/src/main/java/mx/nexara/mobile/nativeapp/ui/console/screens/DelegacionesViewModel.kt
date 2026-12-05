package mx.nexara.mobile.nativeapp.ui.console.screens

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.time.LocalDate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.CandidatoDelegacionDto
import mx.nexara.mobile.nativeapp.data.api.DelegacionDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.DelegacionesRepository
import mx.nexara.mobile.nativeapp.data.console.MiFirmaRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

/** Lo que pinta «Cuando no esté» y su formulario. Nada se manda hasta «Delegar mis aprobaciones»; los errores son los del servidor, tal cual. */
data class DelegacionesUiState(
    val cargando: Boolean = true,
    val error: String? = null,
    /** El servidor dice que este rol no decide aprobaciones (403 al listar): «Cuando no esté» no aplica y no se enseña (ni su error en crudo). */
    val noAplica: Boolean = false,
    val dadas: List<DelegacionDto> = emptyList(),
    val recibidas: List<DelegacionDto> = emptyList(),
    /** El día de México que dice el servidor (para pintar «Programada» y «Vigente» sin fiarse del reloj del teléfono). */
    val hoy: String? = null,
    // ── El formulario ──
    val hojaAbierta: Boolean = false,
    val personas: List<CandidatoDelegacionDto>? = null,
    val buscandoPersonas: Boolean = false,
    val errorPersonas: String? = null,
    val consulta: String = "",
    val delegado: CandidatoDelegacionDto? = null,
    val desde: String = "",
    val hasta: String = "",
    val motivo: String = "",
    val enviando: Boolean = false,
    val errorEnvio: String? = null,
    /** La delegación que se está cancelando o devolviendo (para apagar su botón). */
    val cancelandoId: Long? = null,
    val errorCancelar: String? = null,
)

class DelegacionesViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = DelegacionesRepository(app.applicationContext)

    private val _state = MutableStateFlow(DelegacionesUiState())
    val state: StateFlow<DelegacionesUiState> = _state

    private var busqueda: Job? = null

    init { cargar() }

    fun cargar() {
        _state.update { it.copy(cargando = true, error = null) }
        viewModelScope.launch {
            try {
                val r = repo.mias()
                _state.update {
                    it.copy(
                        cargando = false,
                        dadas = DelegacionesRules.ordenadas(r.dadas),
                        recibidas = DelegacionesRules.ordenadas(r.recibidas),
                        hoy = r.hoy,
                    )
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                if (e is retrofit2.HttpException && e.code() == 403) {
                    // La matriz de roles del servidor no deja a este rol decidir aprobaciones: no hay nada que delegar.
                    _state.update { it.copy(cargando = false, noAplica = true, error = null) }
                } else {
                    _state.update { it.copy(cargando = false, error = e.toUserMessage("No se pudieron cargar tus delegaciones")) }
                }
            }
        }
    }

    // ── El formulario ───────────────────────────────────────────────────────

    fun abrirHoja() {
        val hoy = _state.value.hoy?.takeIf { runCatching { LocalDate.parse(it) }.isSuccess } ?: DelegacionesRules.desdePorOmision(NxReloj.hoyEn(mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat.ZONA_MEXICO))
        _state.update {
            it.copy(hojaAbierta = true, delegado = null, consulta = "", desde = hoy, hasta = "", motivo = "", errorEnvio = null, enviando = false)
        }
        cargarPersonas("")
    }

    fun cerrarHoja() {
        busqueda?.cancel()
        _state.update { it.copy(hojaAbierta = false, enviando = false, errorEnvio = null) }
    }

    /** Los candidatos del servidor, filtrados por nombre al teclear (esperando a que termine, 300 ms). */
    fun buscarPersonas(texto: String) {
        busqueda?.cancel()
        _state.update { it.copy(consulta = texto, errorPersonas = null) }
        busqueda = viewModelScope.launch {
            if (texto.isNotBlank()) delay(300)
            cargarPersonasYa(texto)
        }
    }

    private fun cargarPersonas(texto: String) {
        busqueda?.cancel()
        busqueda = viewModelScope.launch { cargarPersonasYa(texto) }
    }

    private suspend fun cargarPersonasYa(texto: String) {
        _state.update { it.copy(buscandoPersonas = true) }
        try {
            val lista = repo.personas(texto)
            _state.update { it.copy(buscandoPersonas = false, personas = lista) }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            _state.update { it.copy(buscandoPersonas = false, errorPersonas = e.toUserMessage("No se pudo cargar a las personas")) }
        }
    }

    fun elegirPersona(p: CandidatoDelegacionDto?) = _state.update { it.copy(delegado = p, errorEnvio = null) }
    fun cambiarDesde(v: String) = _state.update { it.copy(desde = v, errorEnvio = null) }
    fun cambiarHasta(v: String) = _state.update { it.copy(hasta = v, errorEnvio = null) }
    fun cambiarMotivo(v: String) = _state.update { it.copy(motivo = DelegacionesRules.motivoAcotado(v), errorEnvio = null) }

    /** `POST workflow/delegaciones`. Si el servidor la rechaza (traslape, fechas, permiso) la hoja sigue abierta con su mensaje. */
    fun enviar() {
        val s = _state.value
        if (s.enviando || !DelegacionesRules.puedeEnviar(s.delegado?.id, s.desde, s.hasta, s.motivo)) return
        val delegadoId = s.delegado?.id ?: return
        _state.update { it.copy(enviando = true, errorEnvio = null) }
        viewModelScope.launch {
            try {
                repo.crear(delegadoId, s.desde, s.hasta, s.motivo)
                _state.update { it.copy(enviando = false, hojaAbierta = false) }
                cargar()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(enviando = false, errorEnvio = e.toUserMessage("No se pudo guardar la delegación")) }
            }
        }
    }

    /** Cancelar lo que delegué o devolver lo que me delegaron: el mismo `POST …/cancelar`. */
    fun cancelar(id: Long) {
        if (_state.value.cancelandoId != null) return
        _state.update { it.copy(cancelandoId = id, errorCancelar = null) }
        viewModelScope.launch {
            try {
                repo.cancelar(id)
                _state.update { it.copy(cancelandoId = null) }
                cargar()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(cancelandoId = null, errorCancelar = e.toUserMessage("No se pudo cancelar la delegación")) }
            }
        }
    }

    fun limpiarErrorCancelar() = _state.update { it.copy(errorCancelar = null) }
}

/** «Tus aprobaciones»: lo que contó el servidor para las últimas seis semanas; sin red conserva lo último que pudo leer. */
data class MiFirmaUiState(
    val cargando: Boolean = true,
    val vista: MiFirmaReglas.Vista? = null,
    val error: String? = null,
)

class MiFirmaViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = MiFirmaRepository(app.applicationContext)

    private val _state = MutableStateFlow(MiFirmaUiState())
    val state: StateFlow<MiFirmaUiState> = _state

    init { cargar() }

    fun cargar() {
        _state.update { it.copy(cargando = true, error = null) }
        viewModelScope.launch {
            val hoy = NxReloj.hoyEn(mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat.ZONA_MEXICO)
            val (desde, hasta) = MiFirmaReglas.rango(hoy)
            try {
                val dto = repo.resumen(desde, hasta)
                _state.update { it.copy(cargando = false, vista = MiFirmaReglas.vista(dto, hoy)) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(cargando = false, error = e.toUserMessage("No se pudieron contar tus aprobaciones")) }
            }
        }
    }
}
