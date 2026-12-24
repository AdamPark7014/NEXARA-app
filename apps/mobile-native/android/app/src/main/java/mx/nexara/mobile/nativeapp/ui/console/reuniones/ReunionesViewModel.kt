package mx.nexara.mobile.nativeapp.ui.console.reuniones

import android.app.Application
import android.content.Context
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.time.LocalDateTime
import java.time.ZoneId
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.AhoraReunionDto
import mx.nexara.mobile.nativeapp.data.api.EsperandoDto
import mx.nexara.mobile.nativeapp.data.api.FaltaEnReunionDto
import mx.nexara.mobile.nativeapp.data.api.PersonaBreveDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDto
import mx.nexara.mobile.nativeapp.data.api.TableroReunionesDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ReunionesRepository
import mx.nexara.mobile.nativeapp.llamadas.LlamadasRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

data class ReunionesUiState(
    val cargando: Boolean = true,
    val refrescando: Boolean = false,
    /** Hoy, lo que está pasando y la agenda. */
    val tablero: TableroReunionesDto? = null,
    /** Se está viendo lo guardado en el teléfono. */
    val sinSenal: Boolean = false,
    /** No hay nada que enseñar. */
    val error: String? = null,
    /** Falló algo con datos en pantalla: se avisa, no se borra nada. */
    val aviso: String? = null,
    // Pestaña Minutas
    val minutas: List<ReunionDto>? = null,
    val errorMinutas: String? = null,
    val hayMas: Boolean = false,
    val cargandoMas: Boolean = false,
    // Lo que se toca en «Ahora»: a quién se le timbra (`t12`) o a quién se deja pasar (`e4`)
    val ocupado: String? = null,
    val mensaje: String? = null,
    // «Grabar»: quiénes están
    val personas: List<PersonaBreveDto> = emptyList(),
    val cargandoPersonas: Boolean = false,
    val errorPersonas: String? = null,
    val empezando: Boolean = false,
) {
    val hoy: String get() = tablero?.hoy.orEmpty()
    val convoca: Boolean get() = tablero?.acceso?.convocar == true
}

/**
 * Reuniones: la agenda con lo que está pasando ahora y las minutas. Todo sale de `reuniones/tablero`, que dice además lo que
 * se le deja hacer a quien mira. Las llamadas y los acuerdos abiertos llevan lo suyo aparte.
 */
class ReunionesViewModel(app: Application) : AndroidViewModel(app) {
    private val contexto: Context = app.applicationContext
    private val repo = ReunionesRepository(contexto)
    private val llamadas = LlamadasRepository(contexto)
    private val _state = MutableStateFlow(ReunionesUiState())
    val state: StateFlow<ReunionesUiState> = _state
    private var peticion = 0

    val miId: Long = llamadas.yoId()

    /** Mientras la pantalla se ve: al abrirla y cada cuánto, más seguido si algo está pasando. */
    suspend fun vigilar() {
        while (true) {
            cargarTablero()
            val t = _state.value.tablero
            delay(if (ReunionesTablero.seMueve(t?.ahora.orEmpty(), t?.agenda.orEmpty())) EN_CURSO_MS else QUIETO_MS)
        }
    }

    fun refrescar() {
        _state.update { it.copy(refrescando = true, aviso = null, cargando = it.tablero == null) }
        viewModelScope.launch {
            cargarTablero()
            if (_state.value.minutas != null) cargarMinutas()
            _state.update { it.copy(refrescando = false) }
        }
    }

    fun descartarAviso() = _state.update { it.copy(aviso = null) }
    fun descartarMensaje() = _state.update { it.copy(mensaje = null) }

    private suspend fun cargarTablero() {
        val n = ++peticion
        try {
            val t = repo.tablero(convoca = puedeConducirDeSesion(contexto))
            if (n != peticion) return // ya hay una más nueva en camino
            _state.update { it.copy(cargando = false, tablero = t.datos, sinSenal = t.sinSenal, error = null, aviso = null) }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            if (n != peticion) return
            val texto = e.toUserMessage("No se pudieron cargar las reuniones.")
            _state.update { if (it.tablero == null) it.copy(cargando = false, error = texto) else it.copy(cargando = false, aviso = texto) }
        }
    }

    // ── Minutas ──────────────────────────────────────────────────────────────────────────────────

    /** Al entrar a la pestaña. Refrescar no tira las antiguas que ya se pidieron. */
    fun verMinutas() {
        viewModelScope.launch { cargarMinutas() }
    }

    private suspend fun cargarMinutas() {
        val hoy = _state.value.hoy.ifEmpty { return }
        try {
            val filas = repo.reuniones(hasta = hoy)
            _state.update {
                it.copy(
                    minutas = ReunionesTablero.juntarMinutas(it.minutas.orEmpty(), filas),
                    hayMas = it.hayMas || filas.size == ReunionesTablero.TOPE_LISTA,
                    errorMinutas = null,
                )
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            _state.update { it.copy(errorMinutas = e.toUserMessage("No se pudieron cargar las minutas.")) }
        }
    }

    fun masAntiguas() {
        val s = _state.value
        val ultima = s.minutas?.lastOrNull() ?: return
        if (s.cargandoMas) return
        _state.update { it.copy(cargandoMas = true, errorMinutas = null) }
        viewModelScope.launch {
            runCatching { repo.reuniones(hasta = ReunionesTablero.claveDia(ultima.fecha)) }
                .onSuccess { filas ->
                    _state.update { st ->
                        val ids = st.minutas.orEmpty().mapTo(HashSet()) { it.id }
                        val nuevas = filas.filter { it.id !in ids }
                        st.copy(cargandoMas = false, minutas = st.minutas.orEmpty() + nuevas, hayMas = nuevas.isNotEmpty() && filas.size == ReunionesTablero.TOPE_LISTA)
                    }
                }
                .onFailure { e -> _state.update { it.copy(cargandoMas = false, errorMinutas = e.toUserMessage("No se pudieron cargar las más antiguas.")) } }
        }
    }

    // ── Ahora ────────────────────────────────────────────────────────────────────────────────────

    fun timbrar(a: AhoraReunionDto, p: FaltaEnReunionDto) {
        val reunion = a.id ?: return
        val persona = p.id ?: return
        hacer("t$persona", "No se le pudo timbrar.") {
            llamadas.timbrar(reunion, persona)
            "Le está sonando a ${ReunionesTablero.primerNombre(p.nombre)}"
        }
    }

    fun admitir(a: AhoraReunionDto, e: EsperandoDto, pasa: Boolean) {
        val llamada = a.llamadaId ?: return
        val participante = e.participanteId ?: return
        hacer("e$participante", "No se pudo responder.") {
            llamadas.admitir(llamada, participante, pasa)
            null
        }
    }

    private fun hacer(clave: String, falla: String, bloque: suspend () -> String?) {
        if (_state.value.ocupado != null) return // un solo toque a la vez
        _state.update { it.copy(ocupado = clave) }
        viewModelScope.launch {
            try {
                val dicho = bloque()
                cargarTablero()
                _state.update { it.copy(ocupado = null, mensaje = dicho) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(ocupado = null, mensaje = e.toUserMessage(falla)) }
            }
        }
    }

    // ── Grabar ───────────────────────────────────────────────────────────────────────────────────

    fun cargarPersonas() {
        if (_state.value.cargandoPersonas || _state.value.personas.isNotEmpty()) return
        _state.update { it.copy(cargandoPersonas = true, errorPersonas = null) }
        viewModelScope.launch {
            runCatching { repo.equipo(AuthRepository(contexto).loadSession()) }
                .onSuccess { l -> _state.update { it.copy(cargandoPersonas = false, personas = l) } }
                .onFailure { e -> _state.update { it.copy(cargandoPersonas = false, errorPersonas = e.toUserMessage("No se pudo cargar al equipo")) } }
        }
    }

    /** Crea la reunión de ahora con quienes están; [alCrear] abre su ficha, que es donde se graba. */
    fun crearParaGrabar(presentes: Set<Long>, alCrear: (Long) -> Unit) {
        if (_state.value.empezando) return // el doble toque no crea dos
        _state.update { it.copy(empezando = true) }
        viewModelScope.launch {
            try {
                val ahora = LocalDateTime.ofInstant(NxReloj.ahora(), ZoneId.of("America/Mexico_City"))
                val id = repo.crear(ConvocarRules.paraGrabar(presentes, ahora)).id
                _state.update { it.copy(empezando = false, mensaje = if (id == null) "No se pudo empezar la reunión." else null) }
                if (id != null) alCrear(id)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(empezando = false, mensaje = e.toUserMessage("No se pudo empezar la reunión.")) }
            }
        }
    }

    private companion object {
        const val EN_CURSO_MS = 10_000L
        const val QUIETO_MS = 60_000L
    }
}

/** Quién conduce juntas, según la sesión del teléfono (`canLeadMeetings` de la web). */
internal fun puedeConducirDeSesion(context: Context): Boolean {
    val u = AuthRepository(context).loadSession() ?: return false
    return ConvocarRules.puedeConducir(u.roleKey, u.orgRoleKey, u.role, u.isSuperAdmin)
}
