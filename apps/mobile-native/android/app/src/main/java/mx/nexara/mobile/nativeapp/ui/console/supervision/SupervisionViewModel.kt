package mx.nexara.mobile.nativeapp.ui.console.supervision

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.time.LocalDate
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.CierreSupervisionDto
import mx.nexara.mobile.nativeapp.data.api.PersonaSupervisionDto
import mx.nexara.mobile.nativeapp.data.api.PlanDiarioDto
import mx.nexara.mobile.nativeapp.data.api.PlanRenglonDto
import mx.nexara.mobile.nativeapp.data.api.PlanesSupervisionDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.SupervisionRepository
import mx.nexara.mobile.nativeapp.ui.console.horarios.HorariosRules
import mx.nexara.mobile.nativeapp.ui.console.more.CargaUiState

/** Lo que se está mandando: un solo envío a la vez. */
data class EnvioSupervision(val enviando: Boolean = false, val error: String? = null, val aviso: String? = null)

/** Un proyecto o un cliente de Servicios al que se liga un renglón. */
data class LigaDePlan(val proyectoId: Long?, val clienteId: Long?, val nombre: String, val detalle: String?)

/** El plan de mañana y el cierre del día. Un fallo al refrescar no borra lo que ya se veía ni lo que se está armando. */
class SupervisionViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = SupervisionRepository(app.applicationContext)
    private val cuenta = AuthRepository(app.applicationContext).loadSession()?.id ?: 0L
    val hoy: LocalDate = HorariosRules.hoy()

    private val _diaPlan = MutableStateFlow(SupervisionRules.siguienteHabil(hoy))
    val diaPlan: StateFlow<LocalDate> = _diaPlan

    private val _diaCierre = MutableStateFlow(hoy)
    val diaCierre: StateFlow<LocalDate> = _diaCierre

    private val _planes = MutableStateFlow(CargaUiState<PlanesSupervisionDto>())
    val planes: StateFlow<CargaUiState<PlanesSupervisionDto>> = _planes

    private val _cierre = MutableStateFlow(CargaUiState<CierreSupervisionDto>())
    val cierre: StateFlow<CargaUiState<CierreSupervisionDto>> = _cierre

    private val _equipo = MutableStateFlow<List<PersonaSupervisionDto>>(emptyList())
    val equipo: StateFlow<List<PersonaSupervisionDto>> = _equipo

    /** null = todavía no se leen, o no se pudo (se vuelve a pedir al abrir la lista). */
    private val _ligas = MutableStateFlow<List<LigaDePlan>?>(null)
    val ligas: StateFlow<List<LigaDePlan>?> = _ligas

    private val _errorLigas = MutableStateFlow<String?>(null)
    val errorLigas: StateFlow<String?> = _errorLigas

    /** El plan que se está armando para [diaPlan]; null = no se ha empezado. */
    private val _borrador = MutableStateFlow<List<PlanRenglonDto>?>(null)
    val borrador: StateFlow<List<PlanRenglonDto>?> = _borrador

    private val _envio = MutableStateFlow(EnvioSupervision())
    val envio: StateFlow<EnvioSupervision> = _envio

    init {
        cargarPlanes()
        leerBorrador()
    }

    fun cargarPlanes() {
        val dia = _diaPlan.value
        _planes.update { it.copy(cargando = !it.hayDatos, refrescando = it.hayDatos, error = null, avisoRefresco = null) }
        viewModelScope.launch {
            try {
                val datos = repo.planes(dia.toString())
                if (dia == _diaPlan.value) _planes.value = CargaUiState(cargando = false, datos = datos)
                if (datos.puedeEnviar == true && _equipo.value.isEmpty()) _equipo.value = repo.equipo()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                if (dia == _diaPlan.value) _planes.update { it.conFallo(e.toUserMessage("No se pudieron cargar los planes")) }
            }
        }
    }

    fun cargarCierre() {
        val dia = _diaCierre.value
        _cierre.update { it.copy(cargando = !it.hayDatos, refrescando = it.hayDatos, error = null, avisoRefresco = null) }
        viewModelScope.launch {
            try {
                val datos = repo.cierre(dia.toString())
                if (dia == _diaCierre.value) _cierre.value = CargaUiState(cargando = false, datos = datos)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                if (dia == _diaCierre.value) _cierre.update { it.conFallo(e.toUserMessage("No se pudo cargar el cierre")) }
            }
        }
    }

    fun moverPlan(dias: Long) {
        _diaPlan.update { it.plusDays(dias) }
        // Lo del otro día no se deja a la vista con la fecha nueva. Quién puede qué no cambia con el día.
        _planes.update { s ->
            CargaUiState(datos = s.datos?.copy(planes = null, propios = null, faltantes = null, indicadores = null))
        }
        _borrador.value = null
        cargarPlanes()
        leerBorrador()
    }

    fun moverCierre(dias: Long) {
        if (dias > 0 && !_diaCierre.value.isBefore(hoy)) return
        _diaCierre.update { it.plusDays(dias) }
        _cierre.value = CargaUiState()
        cargarCierre()
    }

    // ── Armar el plan ────────────────────────────────────────────────────────

    private fun leerBorrador() {
        val dia = _diaPlan.value
        viewModelScope.launch {
            val guardado = repo.borrador(cuenta, dia.toString()) ?: return@launch
            if (dia == _diaPlan.value && _borrador.value == null) _borrador.value = guardado
        }
    }

    private fun ponerBorrador(renglones: List<PlanRenglonDto>?) {
        _borrador.value = renglones
        val dia = _diaPlan.value.toString()
        viewModelScope.launch { repo.guardarBorrador(cuenta, dia, renglones, hoy.toString()) }
    }

    /** Desde cero, o desde lo que ya había mandado (para corregirlo: el servidor reemplaza el plan completo). */
    fun empezar(anterior: PlanDiarioDto?) = ponerBorrador(
        SupervisionRules.renglonesDe(anterior).map { it.copy(id = it.id ?: nuevoId(), actividadCreadaId = null) },
    )

    fun descartarBorrador() = ponerBorrador(null)

    fun nuevoRenglon() = PlanRenglonDto(id = nuevoId(), prioridad = "media")

    fun guardarRenglon(r: PlanRenglonDto) {
        val lista = _borrador.value.orEmpty()
        ponerBorrador(if (lista.any { it.id == r.id }) lista.map { if (it.id == r.id) r else it } else lista + r)
    }

    fun quitarRenglon(id: String?) = ponerBorrador(_borrador.value.orEmpty().filter { it.id != id })

    fun agregarDeTexto(texto: String) =
        ponerBorrador(_borrador.value.orEmpty() + SupervisionRules.separar(texto, _equipo.value, ::nuevoId))

    fun cargarLigas() {
        if (_ligas.value != null) return
        _errorLigas.value = null
        viewModelScope.launch {
            try {
                val proyectos = repo.proyectos().filter { it.status != "COMPLETED" && it.status != "CANCELLED" }
                    .map { LigaDePlan(it.id, null, it.title, it.client?.name?.let { c -> "Proyecto · $c" } ?: "Proyecto") }
                // El renglón lleva el cliente de Servicios, no el id del padrón de ventas.
                val clientes = repo.clientesDeServicio()
                    .mapNotNull { c -> c.serviceClientId?.let { LigaDePlan(null, it, c.name.orEmpty(), "Cliente de Servicios") } }
                _ligas.value = proyectos + clientes
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _errorLigas.value = e.toUserMessage("No se pudieron cargar los proyectos y clientes")
            }
        }
    }

    // ── Mandar ───────────────────────────────────────────────────────────────

    fun enviarPlan() {
        val renglones = _borrador.value.orEmpty()
        SupervisionRules.faltaParaEnviar(renglones)?.let { falta ->
            _envio.update { it.copy(aviso = falta) }
            return
        }
        val dia = _diaPlan.value
        enviar("No se pudo mandar el plan. Lo que armaste sigue aquí.") {
            repo.enviarPlan(dia.toString(), renglones)
            repo.guardarBorrador(cuenta, dia.toString(), null, hoy.toString())
            if (dia == _diaPlan.value) _borrador.value = null
            cargarPlanes()
            "Plan enviado. Ya le avisamos a tu supervisor."
        }
    }

    fun programar(plan: PlanDiarioDto, r: PlanRenglonDto, onListo: () -> Unit) {
        val planId = plan.id ?: return
        val renglonId = r.id ?: return
        enviar("No se pudo programar") {
            repo.programarRenglon(planId, renglonId)
            onListo()
            cargarPlanes()
            "Actividad programada. Ya le avisamos."
        }
    }

    fun programarTodo(plan: PlanDiarioDto) {
        val planId = plan.id ?: return
        enviar("No se pudo programar") {
            val resultados = try {
                repo.programarTodo(planId)
            } finally {
                // Aunque la respuesta se pierda, algunas pudieron quedar: se vuelve a leer.
                cargarPlanes()
            }
            val pendientes = SupervisionRules.renglonesDe(plan).filter { it.actividadCreadaId == null }.map { it.id }.toSet()
            SupervisionRules.resultado(resultados.filter { it.renglonId in pendientes }, SupervisionRules.renglonesDe(plan)).first
        }
    }

    fun devolver(plan: PlanDiarioDto, nota: String, onListo: () -> Unit) {
        val planId = plan.id ?: return
        enviar("No se pudo devolver") {
            repo.devolver(planId, nota.trim().ifEmpty { null })
            onListo()
            cargarPlanes()
            "Plan devuelto. Ya le avisamos."
        }
    }

    fun entregarCierre(comentario: String, onListo: () -> Unit) {
        val dia = _diaCierre.value
        enviar("No se pudo entregar. Tu comentario sigue aquí.") {
            repo.entregarCierre(dia.toString(), comentario.trim().ifEmpty { null })
            onListo()
            cargarCierre()
            "Cierre entregado a dirección."
        }
    }

    fun limpiarError() = _envio.update { it.copy(error = null) }

    fun descartarAviso() = _envio.update { it.copy(aviso = null) }

    private fun nuevoId() = UUID.randomUUID().toString()

    private fun enviar(fallo: String, hacer: suspend () -> String?) {
        if (_envio.value.enviando) return
        _envio.value = EnvioSupervision(enviando = true)
        viewModelScope.launch {
            try {
                _envio.value = EnvioSupervision(aviso = hacer())
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _envio.value = EnvioSupervision(error = e.toUserMessage(fallo))
            }
        }
    }

    private fun <T> CargaUiState<T>.conFallo(texto: String): CargaUiState<T> = copy(
        cargando = false,
        refrescando = false,
        error = if (hayDatos) null else texto,
        avisoRefresco = if (hayDatos) texto else null,
    )
}
