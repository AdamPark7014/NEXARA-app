package mx.nexara.mobile.nativeapp.ui.console.inicio

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.access.CoreKeys
import mx.nexara.mobile.nativeapp.access.PlatformAccounts
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.AprobacionPendienteDto
import mx.nexara.mobile.nativeapp.data.api.AsignacionActivaDto
import mx.nexara.mobile.nativeapp.data.api.FestivosMioDto
import mx.nexara.mobile.nativeapp.data.api.GpsLocationDto
import mx.nexara.mobile.nativeapp.data.api.KpisEquipoDto
import mx.nexara.mobile.nativeapp.data.api.MiLugarDto
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.data.api.PagoEmpleadoDto
import mx.nexara.mobile.nativeapp.data.api.RevisionPendienteDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.AprobacionesRepository
import mx.nexara.mobile.nativeapp.data.console.ConsoleRepository
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.data.console.CoreExtrasRepository
import mx.nexara.mobile.nativeapp.data.console.DineroInicioRules
import mx.nexara.mobile.nativeapp.data.console.DesempenoRepository
import mx.nexara.mobile.nativeapp.data.console.DineroRepository
import mx.nexara.mobile.nativeapp.data.console.PagosEmpleadosRepository
import mx.nexara.mobile.nativeapp.data.realtime.refreshOnModels
import mx.nexara.mobile.nativeapp.data.vehicles.VehiclesRepository
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.CoreMenu
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa
import mx.nexara.mobile.nativeapp.util.DeviceLocation

data class InicioUiState(
    val isLoading: Boolean = true,
    val isRefreshing: Boolean = false,
    val error: String? = null,
    /** El rol abre Actividades: sin esto no se pide `me/activities` ni se pinta «Ahora». */
    val tieneActividades: Boolean = false,
    /**
     * Dirección general (Christian y su equivalente): el API le niega «Mis actividades» (403
     * «no aplica a dirección general»); Inicio le muestra la pizarra del equipo en su lugar.
     */
    val esDireccion: Boolean = false,
    val open: List<MyActivityItemDto> = emptyList(),
    val hechasHoy: Int = 0,
    /** Actividad sobre la que corre «Iniciar» o «Reanudar». */
    val accionEnCurso: Long? = null,
    val accionError: String? = null,
    /** Dirección general: su tablero (`InicioCeoRules`); null mientras carga la primera vez. */
    val ceo: CeoInicio? = null,
    /** `GET festivos/mio` (`FestivoRules`); null si falló o la API aún no lo tiene. */
    val festivos: FestivosMioDto? = null,
    /** La unidad que traigo asignada (`GET vehicles/mis-vehiculos`, la «activa»); null sin unidad, sin permiso de Vehículos o sin señal. */
    val vehiculoFuera: AsignacionActivaDto? = null,
    /** Quien consulta (para no pintarse a sí mismo en el mapa del equipo). */
    val miId: Long? = null,
    /** Tere y Liz: su mapa del equipo dice «todos» (el API decide a quién trae). */
    val esExterna: Boolean = false,
    /** A1 «Obra»: dónde es la actividad de «Ahora» (coordenadas del detalle); null = sin coordenadas, la tarjeta va sin mapa. */
    val destinoAhora: DestinoAhora? = null,
    /** Última posición propia que se puede enseñar (válida, real y de hace menos de 15 min); null = solo el pin del lugar. */
    val posicionPropia: NxPuntoMapa? = null,
    /** «Tu lugar» (`GET desempeno/mi-lugar`); null = la tarjeta no sale (no se mide, sin señal o API vieja). */
    val miLugar: MiLugarDto? = null,
    /** Periodo que pidió la persona en «Tu lugar»: semana | mes. */
    val periodoLugar: String = MiLugarRules.SEMANA,
) {
    val actual: MyActivityItemDto? get() = InicioRules.actividadActual(open)
    val siguientes: List<MyActivityItemDto> get() = InicioRules.siguientes(open, actual)
    val pendientes: Int get() = InicioRules.pendientes(open)
}

/** El lugar con coordenadas de una actividad (`destino` del detalle) y a qué actividad pertenece. */
data class DestinoAhora(val actividadId: Long, val punto: NxPuntoMapa, val direccion: String?)

/**
 * Lo que ve dirección general en su inicio. Cada lista es null si su endpoint falló o el rol no
 * la ve: esa sección no se pinta y las demás siguen.
 */
data class CeoInicio(
    val equipo: List<TeamBoardUserDto>? = null,
    val revisiones: List<RevisionPendienteDto>? = null,
    val aprobaciones: List<AprobacionPendienteDto>? = null,
    val pagos: List<PagoEmpleadoDto>? = null,
    val kpis: KpisEquipoDto? = null,
    /** Los 7 días anteriores a `kpis`, para la comparación «▲ 4 vs semana pasada». */
    val kpisAnterior: KpisEquipoDto? = null,
    /** Caja, por cobrar y por pagar (`GET accounting/dinero`); null sin permiso de contabilidad o si el endpoint falló. */
    val dinero: DineroInicioRules.Resumen? = null,
    /** Última posición de cada persona con jornada abierta y ubicación consentida (`GET gps/team`); null si falló o no hay permiso. */
    val ubicaciones: List<GpsLocationDto>? = null,
)

/**
 * Inicio: lo de actividades. La jornada la lleva `ConsoleAttendanceViewModel`
 * (misma checada con foto, GPS y diálogo de rechazo que Asistencias). Vive en
 * el ámbito del shell para que la pestaña Actividades tenga su insignia.
 */
class InicioViewModel(app: Application) : AndroidViewModel(app) {
    private val authRepo = AuthRepository(app.applicationContext)
    private val repo = CoreActivitiesRepository(app.applicationContext)
    private val aprobacionesRepo = AprobacionesRepository(app.applicationContext)
    private val pagosRepo = PagosEmpleadosRepository(app.applicationContext)
    private val extrasRepo = CoreExtrasRepository(app.applicationContext)
    private val dineroRepo = DineroRepository(app.applicationContext)
    private val vehiculosRepo = VehiclesRepository(app.applicationContext)
    private val consoleRepo by lazy { ConsoleRepository(app.applicationContext) }
    private val desempenoRepo by lazy { DesempenoRepository(app.applicationContext) }
    private val _state = MutableStateFlow(
        authRepo.loadSession().let { session ->
            InicioUiState(
                tieneActividades = CoreMenu.canOpen(session, CoreKeys.ACTIVITIES),
                esDireccion = PlatformAccounts.esDireccion(session?.email, session?.roleKey),
                miId = session?.id,
                esExterna = PlatformAccounts.esExterna(session?.email, session?.roleKey),
            )
        },
    )
    val state: StateFlow<InicioUiState> = _state

    init {
        refreshOnModels(
            models = setOf("Activity", "ActivityEvidence", "ServiceSheet"),
            refresh = { load(initial = false, enVivo = true) },
        )
        load(initial = true)
    }

    /** [enVivo]: lo pidió un aviso en vivo (no la persona); el tablero de dirección lo espacia. */
    fun load(initial: Boolean = true, enVivo: Boolean = false) {
        cargarFestivos(enVivo)
        if (_state.value.esDireccion) {
            cargarCeo(initial, enVivo)
            cargarLoMioDeDireccion()
            return
        }
        if (!_state.value.tieneActividades) {
            _state.update { it.copy(isLoading = false, isRefreshing = false) }
            return
        }
        _state.update {
            it.copy(
                isLoading = initial && it.open.isEmpty() && it.hechasHoy == 0,
                isRefreshing = !initial,
            )
        }
        cargarVehiculo()
        cargarMiLugar(enVivo)
        viewModelScope.launch {
            try {
                val data = withContext(Dispatchers.IO) { repo.myActivities() }
                _state.update {
                    it.copy(
                        isLoading = false,
                        isRefreshing = false,
                        error = null,
                        open = data.open.orEmpty(),
                        hechasHoy = data.doneToday.orEmpty().size,
                    )
                }
                // Con la actividad de «Ahora» ya conocida se pide su lugar (coordenadas) para el mapa.
                cargarDestinoDeAhora()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _state.update {
                    it.copy(
                        isLoading = false,
                        isRefreshing = false,
                        error = e.toUserMessage("No se pudieron cargar tus actividades"),
                    )
                }
            }
        }
    }

    /**
     * La unidad que sigue fuera, para «Registrar regreso» en la tarjeta de ahora. Solo se pide si el rol abre Vehículos; si la llamada
     * falla se queda lo último que se supo (sin señal no se esconde un regreso pendiente) y si contesta «nada», se quita.
     */
    private fun cargarVehiculo() {
        if (CoreExtraModule.VEHICULOS !in CoreMenu.extraModulesFor(authRepo.loadSession())) return
        viewModelScope.launch {
            val r = withContext(Dispatchers.IO) { runCatching { vehiculosRepo.misVehiculos().activa } }
            r.onSuccess { activa -> _state.update { it.copy(vehiculoFuera = activa) } }
        }
    }

    // ── A1 «Obra»: el mapa de «Ahora» ───────────────────────────────────────

    /** Lo ya consultado por actividad: con coordenadas no se vuelve a pedir; sin ellas, hasta pasados 10 min (por si las agregan). */
    private class DestinoConsultado(val destino: InicioMapaRules.Destino?, val alMs: Long)

    private val destinosConsultados = HashMap<Long, DestinoConsultado>()
    private val fallosDestino = HashMap<Long, Int>()
    private var destinoEnVuelo: Long? = null

    /**
     * `GET me/activities` NO trae coordenadas: el lugar sale de `destino {direccion, lat, lng}` del DETALLE (`GET activities/:id`), y solo
     * de la actividad de «Ahora» (una consulta, no una por tarjeta). Sin coordenadas válidas no hay mapa. Si la consulta falla se reintenta
     * en la siguiente carga (hasta 3 veces por actividad): sin señal la tarjeta simplemente queda sin mapa.
     */
    private fun cargarDestinoDeAhora() {
        val actual = _state.value.actual
        if (actual == null) {
            _state.update { if (it.destinoAhora == null) it else it.copy(destinoAhora = null) }
            return
        }
        val id = actual.id
        val ahora = System.currentTimeMillis()
        val previo = destinosConsultados[id]
        if (previo != null && (previo.destino != null || ahora - previo.alMs < 10 * 60_000)) {
            aplicarDestino(id, previo.destino)
            return
        }
        // Otra actividad de «Ahora»: la anterior ya no cuenta.
        _state.update { if (it.destinoAhora != null && it.destinoAhora.actividadId != id) it.copy(destinoAhora = null) else it }
        if (destinoEnVuelo == id || (fallosDestino[id] ?: 0) >= 3) return
        destinoEnVuelo = id
        viewModelScope.launch {
            try {
                val dto = withContext(Dispatchers.IO) { consoleRepo.activityById(id) }
                val destino = InicioMapaRules.destinoDe(dto)
                destinosConsultados[id] = DestinoConsultado(destino, System.currentTimeMillis())
                aplicarDestino(id, destino)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                fallosDestino[id] = (fallosDestino[id] ?: 0) + 1
            } finally {
                if (destinoEnVuelo == id) destinoEnVuelo = null
            }
        }
    }

    private fun aplicarDestino(id: Long, destino: InicioMapaRules.Destino?) {
        // Solo si esa sigue siendo la actividad de «Ahora» (pudo cambiar mientras se esperaba).
        if (_state.value.actual?.id != id) return
        _state.update { it.copy(destinoAhora = destino?.let { d -> DestinoAhora(id, d.punto, d.direccion) }) }
        if (destino != null) cargarPosicion()
    }

    /** La posición propia cambia poco para un mapa de 96 dp: una lectura cada 60 s basta (y es la última conocida, sin encender el GPS). */
    private var posicionMs = 0L

    private fun cargarPosicion() {
        val ahora = System.currentTimeMillis()
        if (ahora - posicionMs < 60_000) return
        posicionMs = ahora
        viewModelScope.launch {
            val c = withContext(Dispatchers.IO) { DeviceLocation.ultimaConocida(getApplication<Application>()) }
            val p = InicioMapaRules.posicionPropia(c)
            _state.update { if (it.posicionPropia == p) it else it.copy(posicionPropia = p) }
        }
    }

    // ── «Tu lugar» ──────────────────────────────────────────────────────────

    /** El lugar se mueve con las actividades medidas, pero no a cada aviso en vivo: uno cada 60 s. */
    private var lugarCargadoMs = 0L

    private fun cargarMiLugar(enVivo: Boolean, forzar: Boolean = false) {
        val ahora = System.currentTimeMillis()
        if (!forzar && enVivo && ahora - lugarCargadoMs < 60_000) return
        lugarCargadoMs = ahora
        val periodo = _state.value.periodoLugar
        viewModelScope.launch {
            val l = desempenoRepo.miLugar(periodo)
            _state.update { st ->
                when {
                    // La persona ya pidió otro periodo: esta respuesta no cuenta.
                    st.periodoLugar != periodo -> st
                    l != null -> st.copy(miLugar = l)
                    // Falló el otro periodo: se queda lo último que se supo y el selector vuelve a su periodo.
                    st.miLugar != null && st.miLugar.periodo != null && st.miLugar.periodo != periodo -> st.copy(periodoLugar = st.miLugar.periodo)
                    else -> st
                }
            }
        }
    }

    /** «Semana | Mes» de la tarjeta «Tu lugar». */
    fun cambiarPeriodoLugar(periodo: String) {
        if (periodo == _state.value.periodoLugar) return
        _state.update { it.copy(periodoLugar = periodo) }
        cargarMiLugar(enVivo = false, forzar = true)
    }

    /** Los festivos cambian poco: un aviso en vivo no los vuelve a pedir antes de 10 min. */
    private var festivosCargadoMs = 0L

    private fun cargarFestivos(enVivo: Boolean) {
        val ahora = System.currentTimeMillis()
        if (enVivo && ahora - festivosCargadoMs < 10 * 60_000) return
        festivosCargadoMs = ahora
        viewModelScope.launch {
            val f = withContext(Dispatchers.IO) { runCatching { repo.festivosMio() }.getOrNull() }
            // Si falla se queda lo último; la pantalla lo ignora si ya no es de hoy.
            if (f != null) _state.update { it.copy(festivos = f) }
        }
    }

    /** Última carga del tablero de dirección: los avisos en vivo no lo vuelven a pedir antes de 30 s. */
    private var ceoCargadoMs = 0L

    /** El API contestó 403 a `me/activities`: dirección general no las lleva. */
    private var sinActividadesMias = false

    /** Lo suyo de dirección, sin estorbar al tablero: si falla o su puesto no lleva actividades (403), simplemente no sale. */
    private fun cargarLoMioDeDireccion() {
        if (!_state.value.tieneActividades || sinActividadesMias) return
        viewModelScope.launch {
            val r = withContext(Dispatchers.IO) { runCatching { repo.myActivities().open.orEmpty() } }
            r.onSuccess { mias -> _state.update { it.copy(open = mias) } }
            // Un 403 no cambia en la sesión: no se vuelve a pedir en cada refresco (igual que `InicioStore` de iOS).
            if ((r.exceptionOrNull() as? retrofit2.HttpException)?.code() == 403) sinActividadesMias = true
        }
    }

    /** El tablero de dirección: ocho consultas a la vez, cada una se pinta al llegar. */
    private fun cargarCeo(initial: Boolean, enVivo: Boolean) {
        val ahora = System.currentTimeMillis()
        if (enVivo && _state.value.ceo != null && ahora - ceoCargadoMs < 30_000) return
        ceoCargadoMs = ahora
        _state.update { it.copy(isLoading = initial && it.ceo == null, isRefreshing = !initial) }
        viewModelScope.launch {
            val (desde, hasta) = InicioCeoRules.rangoSieteDias()
            val (desdeAnt, hastaAnt) = InicioCeoRules.rangoSemanaAnterior()
            // Cada sección se pinta en cuanto llega su respuesta. Antes se esperaba a las siete y la más lenta (o una
            // que se colgaba al volver de la pantalla apagada) dejaba todo Inicio en esqueleto hasta 20 s.
            fun <T> parte(pedir: suspend () -> T?, poner: CeoInicio.(T?) -> CeoInicio) = async(Dispatchers.IO) {
                val r = runCatching { pedir() }.getOrNull()
                _state.update { st -> st.copy(ceo = (st.ceo ?: CeoInicio()).poner(r), isLoading = false) }
                r
            }
            val partes = listOf(
                parte({ repo.board().users.orEmpty() }) { copy(equipo = it) },
                parte({ repo.revisionesPendientes() }) { copy(revisiones = it) },
                parte({ aprobacionesRepo.pendientes() }) { copy(aprobaciones = it) },
                parte({ pagosRepo.lista() }) { copy(pagos = it) },
                parte({ extrasRepo.kpisEquipo(desde, hasta) }) { copy(kpis = it) },
                parte({ extrasRepo.kpisEquipo(desdeAnt, hastaAnt) }) { copy(kpisAnterior = it) },
                // Solo con permiso de contabilidad: sin él ni se pide (el servidor lo negaría) y la fila no sale.
                parte({ if (dineroRepo.puedeVer()) DineroInicioRules.resumen(dineroRepo.resumen()) else null }) { copy(dinero = it) },
                // El equipo en campo para el mini mapa (A1 «Obra»): solo dirección ve `gps/team`; si falla o niega, el mapa no sale.
                parte({ consoleRepo.gpsTeam() }) { copy(ubicaciones = it) },
            )
            partes.forEach { it.await() }
            val ceo = _state.value.ceo ?: CeoInicio()
            val nada = ceo.equipo == null && ceo.revisiones == null && ceo.aprobaciones == null && ceo.kpis == null
            _state.update {
                it.copy(
                    isLoading = false,
                    isRefreshing = false,
                    error = if (nada) "No se pudo cargar el tablero de hoy" else null,
                )
            }
        }
    }

    fun clearAccionError() = _state.update { it.copy(accionError = null) }

    /** «Iniciar»: guarda la hora real de inicio y avisa; lo siguiente es la foto de entrada. */
    fun iniciar(activityId: Long, onDone: () -> Unit) {
        accion(activityId, "No se pudo iniciar la actividad", onDone) { repo.iniciarActividad(activityId) }
    }

    /** «Reanudar»: el reloj vuelve a correr en esa actividad. */
    fun reanudar(activityId: Long, onDone: () -> Unit) {
        accion(activityId, "No se pudo reanudar la actividad", onDone) { repo.reanudarActividad(activityId) }
    }

    private fun accion(
        activityId: Long,
        fallback: String,
        onDone: () -> Unit,
        llamada: suspend () -> Unit,
    ) {
        if (_state.value.accionEnCurso != null) return
        _state.update { it.copy(accionEnCurso = activityId, accionError = null) }
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) { llamada() }
                _state.update { it.copy(accionEnCurso = null) }
                load(initial = false)
                onDone()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _state.update { it.copy(accionEnCurso = null, accionError = e.toUserMessage(fallback)) }
            }
        }
    }
}
