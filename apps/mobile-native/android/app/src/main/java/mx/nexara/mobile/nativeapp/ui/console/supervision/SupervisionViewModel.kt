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
import mx.nexara.mobile.nativeapp.data.api.CoordinadorDto
import mx.nexara.mobile.nativeapp.data.api.EquipoSupervisionDto
import mx.nexara.mobile.nativeapp.data.api.PlanDiarioDto
import mx.nexara.mobile.nativeapp.data.api.PlanRenglonDto
import mx.nexara.mobile.nativeapp.data.api.PlanesSupervisionDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.SupervisionRepository
import mx.nexara.mobile.nativeapp.ui.console.horarios.HorariosRules
import mx.nexara.mobile.nativeapp.ui.console.more.CargaUiState

/** Lo que se está mandando: un solo envío a la vez. */
data class EnvioSupervision(val enviando: Boolean = false, val error: String? = null, val aviso: String? = null)

/** A dónde va un renglón que se escribe o se corrige. */
sealed interface DestinoRenglon {
    /** Mi plan, sin mandar. */
    data object Mio : DestinoRenglon

    /** El plan que alguien me dictó, sin anotar. */
    data object Ajeno : DestinoRenglon

    /** Un plan que ya está en el servidor. */
    data class Plan(val id: Long) : DestinoRenglon
}

/** El plan de mañana y el cierre del día. Un fallo al refrescar no borra lo que ya se veía ni lo que se está armando. */
class SupervisionViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = SupervisionRepository(app.applicationContext)
    val yo = AuthRepository(app.applicationContext).loadSession()?.id ?: 0L
    val hoy: LocalDate = HorariosRules.hoy()

    /** null = el siguiente día de trabajo, que lo dice el servidor (sabe de festivos). */
    private val _diaPlan = MutableStateFlow<LocalDate?>(null)
    val diaPlan: StateFlow<LocalDate?> = _diaPlan

    private val _diaCierre = MutableStateFlow(hoy)
    val diaCierre: StateFlow<LocalDate> = _diaCierre

    private val _planes = MutableStateFlow(CargaUiState<PlanesSupervisionDto>())
    val planes: StateFlow<CargaUiState<PlanesSupervisionDto>> = _planes

    private val _cierre = MutableStateFlow(CargaUiState<CierreSupervisionDto>())
    val cierre: StateFlow<CargaUiState<CierreSupervisionDto>> = _cierre

    /** null = todavía no se lee, o no se pudo ([errorEquipo]). */
    private val _equipo = MutableStateFlow<EquipoSupervisionDto?>(null)
    val equipo: StateFlow<EquipoSupervisionDto?> = _equipo

    private val _errorEquipo = MutableStateFlow<String?>(null)
    val errorEquipo: StateFlow<String?> = _errorEquipo

    /** Mi plan a medias para [diaPlan]; se guarda en el teléfono. */
    private val _mias = MutableStateFlow<List<PlanRenglonDto>>(emptyList())
    val mias: StateFlow<List<PlanRenglonDto>> = _mias

    /** Lo que se está anotando a nombre de [autor]. */
    private val _ajenas = MutableStateFlow<List<PlanRenglonDto>>(emptyList())
    val ajenas: StateFlow<List<PlanRenglonDto>> = _ajenas

    private val _autor = MutableStateFlow<Long?>(null)
    val autor: StateFlow<Long?> = _autor

    /** El plan recibido que se tocó. */
    private val _elegido = MutableStateFlow<Long?>(null)
    val elegido: StateFlow<Long?> = _elegido

    private val _envio = MutableStateFlow(EnvioSupervision())
    val envio: StateFlow<EnvioSupervision> = _envio

    /** La devolución que ya se puso en la mesa: si la persona quita sus renglones, no regresan solos. */
    private var devueltoVisto: String? = null

    init {
        cargarPlanes()
    }

    fun cargarPlanes() {
        val pedido = _diaPlan.value
        _planes.update { it.copy(cargando = !it.hayDatos, refrescando = it.hayDatos, error = null, avisoRefresco = null) }
        viewModelScope.launch {
            try {
                var datos = repo.planes(pedido?.toString())
                var dia = pedido ?: dia(datos)
                // Sin señal puede contestar lo guardado de ayer: ese «siguiente día» ya pasó.
                if (dia == null || (pedido == null && !dia.isAfter(hoy))) {
                    dia = SupervisionRules.siguienteHabil(hoy)
                    datos = repo.planes(dia.toString())
                }
                if (pedido != _diaPlan.value) return@launch
                if (pedido == null) {
                    _diaPlan.value = dia
                    _mias.value = repo.borrador(yo, dia.toString()).orEmpty()
                }
                _planes.value = CargaUiState(cargando = false, datos = datos)
                ponerDevuelto(SupervisionRules.planPropio(datos))
                cargarEquipo()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                if (pedido == _diaPlan.value) _planes.update { it.conFallo(e.toUserMessage("No se pudieron cargar los planes")) }
            }
        }
    }

    private fun dia(datos: PlanesSupervisionDto): LocalDate? = datos.fecha?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

    fun cargarEquipo() {
        val dia = _diaPlan.value ?: return
        _errorEquipo.value = null
        viewModelScope.launch {
            try {
                val datos = repo.equipo(dia.toString())
                if (dia == _diaPlan.value) _equipo.value = datos
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                if (dia == _diaPlan.value) _errorEquipo.value = e.toUserMessage("No se pudo leer a tu equipo")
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
        val dia = (_diaPlan.value ?: return).plusDays(dias)
        _diaPlan.value = dia
        // Lo del otro día no se deja a la vista con la fecha nueva. Quién puede qué no cambia con el día.
        _planes.update { s -> CargaUiState(datos = s.datos?.copy(planes = null, propios = null, coordinadores = null, porDecidir = null)) }
        _equipo.value = null
        _mias.value = emptyList()
        _ajenas.value = emptyList()
        _autor.value = null
        _elegido.value = null
        viewModelScope.launch {
            val guardado = repo.borrador(yo, dia.toString()).orEmpty()
            if (dia == _diaPlan.value && _mias.value.isEmpty()) _mias.value = guardado
            if (dia == _diaPlan.value) cargarPlanes()
        }
    }

    fun moverCierre(dias: Long) {
        if (dias > 0 && !_diaCierre.value.isBefore(hoy)) return
        _diaCierre.update { it.plusDays(dias) }
        _cierre.value = CargaUiState()
        cargarCierre()
    }

    fun abrirPlan(id: Long?) {
        _elegido.value = id
    }

    // ── Armar ────────────────────────────────────────────────────────────────

    private fun ponerMias(renglones: List<PlanRenglonDto>) {
        _mias.value = renglones
        val dia = _diaPlan.value?.toString() ?: return
        viewModelScope.launch { repo.guardarBorrador(yo, dia, renglones.ifEmpty { null }, hoy.toString()) }
    }

    /** Lo devuelto vuelve a la mesa tal como se mandó, para corregirlo y no para escribirlo otra vez. */
    private fun ponerDevuelto(plan: PlanDiarioDto?) {
        if (plan?.estado != "DEVUELTO") return
        val cual = "${plan.id}|${plan.updatedAt}"
        if (cual == devueltoVisto) return
        devueltoVisto = cual
        if (_mias.value.isEmpty()) ponerMias(plan.renglones.orEmpty().map { SupervisionRules.borradorDe(it, revisado = true) })
    }

    fun elegirAutor(id: Long) {
        _autor.value = id
    }

    /** Con una sola persona en su equipo (él mismo), «¿Quién lo hace?» ya viene contestado. */
    fun nuevoRenglon(personaId: Long? = null, nombre: String? = null): PlanRenglonDto {
        val sola = if (personaId == null) equipo.value?.equipo?.singleOrNull() else null
        return PlanRenglonDto(id = UUID.randomUUID().toString(), personaId = personaId ?: sola?.id, personaNombre = nombre ?: sola?.nombre, prioridad = "media")
    }

    /** Lo que está sin mandar se queda en el teléfono; lo de un plan ya mandado se guarda en el servidor. */
    fun guardarRenglon(destino: DestinoRenglon, r: PlanRenglonDto, onListo: () -> Unit) {
        when (destino) {
            DestinoRenglon.Mio -> ponerMias(_mias.value.con(r)).also { onListo() }
            DestinoRenglon.Ajeno -> _ajenas.update { it.con(r) }.also { onListo() }
            is DestinoRenglon.Plan -> enviar("No se pudo guardar. Lo que escribiste sigue aquí.") {
                repo.guardarRenglon(destino.id, SupervisionRules.paraMandar(r))
                onListo()
                cargarPlanes()
                "Listo, ya está en el plan."
            }
        }
    }

    private fun List<PlanRenglonDto>.con(r: PlanRenglonDto) = if (any { it.id == r.id }) map { if (it.id == r.id) r else it } else this + r

    fun quitarRenglon(destino: DestinoRenglon, id: String?, onListo: () -> Unit) {
        when (destino) {
            DestinoRenglon.Mio -> ponerMias(_mias.value.filter { it.id != id }).also { onListo() }
            DestinoRenglon.Ajeno -> _ajenas.update { l -> l.filter { it.id != id } }.also { onListo() }
            is DestinoRenglon.Plan -> enviar("No se pudo quitar") {
                repo.quitarRenglon(destino.id, id.orEmpty())
                onListo()
                cargarPlanes()
                "Actividad quitada del plan."
            }
        }
    }

    fun vaciar(destino: DestinoRenglon) = if (destino == DestinoRenglon.Ajeno) _ajenas.value = emptyList() else ponerMias(emptyList())

    /** El servidor lo parte en renglones; aquí se revisan antes de mandarlos. */
    fun separar(destino: DestinoRenglon, texto: String, onListo: () -> Unit) = enviar("No se pudo separar el texto. Sigue aquí para reintentar.") {
        val r = repo.separar(texto.trim(), _autor.value.takeIf { destino == DestinoRenglon.Ajeno })
        val nuevas = r.renglones.orEmpty().map { SupervisionRules.borradorDe(it, revisado = false).copy(id = UUID.randomUUID().toString()) }
        if (destino == DestinoRenglon.Ajeno) _ajenas.update { it + nuevas } else ponerMias(_mias.value + nuevas)
        onListo()
        if (r.conIa == true) "Revisa cada actividad antes de mandarla." else "Lo partí por líneas. Revisa la persona y de qué es cada una."
    }

    // ── Mandar ───────────────────────────────────────────────────────────────

    fun mandar(destino: DestinoRenglon) {
        val datos = _planes.value.datos ?: return
        val dia = _diaPlan.value?.toString() ?: return
        val ajeno = destino == DestinoRenglon.Ajeno
        val filas = if (ajeno) _ajenas.value else _mias.value
        SupervisionRules.faltaParaEnviar(filas)?.let { falta ->
            _envio.update { it.copy(aviso = falta) }
            return
        }
        val de = _autor.value
        val plan = if (ajeno) {
            SupervisionRules.recibidos(datos).firstOrNull { it.autorId == de && it.acceso?.editar == true }
        } else {
            SupervisionRules.planPropio(datos)?.takeIf { it.estado != "DEVUELTO" }
        }
        val poner = { quedan: List<PlanRenglonDto> -> if (ajeno) _ajenas.value = quedan else ponerMias(quedan) }
        enviar("No se pudo mandar. Lo que armaste sigue aquí.") {
            val planId = plan?.id
            if (planId != null) {
                // De una en una: si alguna falla, las que ya entraron salen de la lista y no se duplican al reintentar.
                var quedan = filas
                try {
                    while (quedan.isNotEmpty()) {
                        repo.guardarRenglon(planId, SupervisionRules.paraMandar(quedan.first()))
                        quedan = quedan.drop(1)
                    }
                } finally {
                    poner(quedan)
                    cargarPlanes()
                }
                if (ajeno) _elegido.value = planId
                "Ya están en el plan."
            } else {
                val nuevo = repo.enviarPlan(dia, filas.map(SupervisionRules::paraMandar), de.takeIf { ajeno && it != yo })
                poner(emptyList())
                if (ajeno) {
                    _elegido.value = nuevo.id
                    _autor.value = null
                }
                cargarPlanes()
                if (ajeno) "Plan anotado. Ya lo puedes programar." else "Plan mandado. Ya le avisamos a quien lo programa."
            }
        }
    }

    fun programar(plan: PlanDiarioDto, r: PlanRenglonDto, onListo: () -> Unit) = conPlan(plan, "No se pudo programar", onListo) { id ->
        repo.programarRenglon(id, r.id.orEmpty())
        "Actividad programada. Ya le avisamos."
    }

    /** Lo que no salió se dice completo, en la hoja [onFallas]; lo demás sí quedó. */
    fun programarTodo(plan: PlanDiarioDto, onFallas: (String) -> Unit) = conPlan(plan, "No se pudo programar", {}) { id ->
        val pendientes = SupervisionRules.porProgramar(plan).map { it.id }.toSet()
        val resultados = try {
            repo.programarTodo(id).filter { it.renglonId in pendientes }
        } catch (e: Throwable) {
            // Aunque la respuesta se pierda, algunas pudieron quedar: se vuelve a leer.
            cargarPlanes()
            throw e
        }
        val (texto, bien) = SupervisionRules.resultado(resultados, plan.renglones.orEmpty())
        if (bien) texto else null.also { onFallas(texto) }
    }

    fun devolver(plan: PlanDiarioDto, nota: String, onListo: () -> Unit) = conPlan(plan, "No se pudo devolver", onListo) { id ->
        repo.devolver(id, nota.trim().ifEmpty { null })
        "Plan devuelto. Ya le avisamos."
    }

    fun retomar(plan: PlanDiarioDto) = conPlan(plan, "No se pudo retomar", {}) { id ->
        repo.retomar(id)
        "El plan quedó como llegó."
    }

    fun decidir(planId: Long, r: PlanRenglonDto, si: Boolean, onListo: () -> Unit) = enviar("No se pudo guardar tu respuesta") {
        repo.mover(planId, r.id.orEmpty(), si)
        onListo()
        cargarPlanes()
        if (si) "Listo, se puede programar." else "Avisamos que no se mueve."
    }

    fun recordar(c: CoordinadorDto) {
        val dia = _diaPlan.value?.toString() ?: return
        val id = c.id ?: return
        enviar("No le pudimos avisar") {
            val r = repo.recordar(id, dia)
            cargarPlanes()
            if (r.yaEstaba == true) "Ya se le había avisado a las ${SupervisionRules.horaDelDia(r.recordadoAt)}" else "Le avisamos a ${c.nombre.orEmpty()}"
        }
    }

    fun entregarCierre(comentario: String, corrige: Boolean, onListo: () -> Unit) {
        val dia = _diaCierre.value
        enviar("No se pudo entregar. Tu comentario sigue aquí.") {
            repo.entregarCierre(dia.toString(), comentario.trim().ifEmpty { null })
            onListo()
            cargarCierre()
            if (corrige) "Cierre corregido. Dirección ya lo sabe." else "Cierre entregado a dirección."
        }
    }

    private fun conPlan(plan: PlanDiarioDto, fallo: String, onListo: () -> Unit, hacer: suspend (Long) -> String?) {
        val id = plan.id ?: return
        enviar(fallo) {
            val aviso = hacer(id)
            _elegido.value = id
            onListo()
            cargarPlanes()
            aviso
        }
    }

    fun limpiarError() = _envio.update { it.copy(error = null) }

    fun descartarAviso() = _envio.update { it.copy(aviso = null) }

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
