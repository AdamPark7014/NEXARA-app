package mx.nexara.mobile.nativeapp.ui.console.reuniones

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.time.ZoneId
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.OpcionesDeQueEsDto
import mx.nexara.mobile.nativeapp.data.api.PersonaBreveDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ReunionesRepository
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityKinds
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

data class NuevaReunionUiState(
    val form: ConvocarRules.Formulario,
    val opciones: OpcionesDeQueEsDto? = null,
    val cargandoOpciones: Boolean = false,
    val errorOpciones: String? = null,
    val personas: List<PersonaBreveDto> = emptyList(),
    val cargandoPersonas: Boolean = false,
    val errorPersonas: String? = null,
    val guardando: Boolean = false,
    /** Lo que dijo el servidor al guardar (permiso, sin señal…). */
    val error: String? = null,
    /** Ya se tocó «Crear»: desde ahí los campos mal puestos se marcan en rojo. */
    val intentado: Boolean = false,
    /** La reunión ya existe: la pantalla se cierra y abre su ficha. */
    val creadaId: Long? = null,
    /** La reunión se creó pero algo de lo extra no se guardó (los invitados de fuera). */
    val avisoPostCreacion: String? = null,
) {
    val errorDeForm: String? get() = ConvocarRules.primerError(form)
}

class NuevaReunionViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = ReunionesRepository(app.applicationContext)
    private val authRepo = AuthRepository(app.applicationContext)

    private val _state = MutableStateFlow(NuevaReunionUiState(form = formularioInicial()))
    val state: StateFlow<NuevaReunionUiState> = _state
    private var arrancado = false

    /** Hoy y el tipo que toca hoy, en hora de México (a las 11 pm sigue siendo el día de la reunión). */
    private fun formularioInicial(): ConvocarRules.Formulario {
        val hoy = NxReloj.hoyEn(ZoneId.of("America/Mexico_City"))
        return ConvocarRules.Formulario(tipo = ConvocarRules.tipoSugerido(hoy.dayOfWeek), fecha = hoy.toString())
    }

    fun arrancar() {
        if (arrancado) return
        arrancado = true
        cargarOpciones()
        cargarPersonas()
    }

    fun cargarOpciones() {
        _state.update { it.copy(cargandoOpciones = true, errorOpciones = null) }
        viewModelScope.launch {
            runCatching { repo.opcionesDeQueEs() }
                .onSuccess { o -> _state.update { it.copy(cargandoOpciones = false, opciones = o) } }
                .onFailure { e -> _state.update { it.copy(cargandoOpciones = false, errorOpciones = e.toUserMessage("No se pudieron cargar los proyectos y clientes")) } }
        }
    }

    fun cargarPersonas() {
        _state.update { it.copy(cargandoPersonas = true, errorPersonas = null) }
        viewModelScope.launch {
            runCatching { repo.personas() }
                .onSuccess { l -> _state.update { it.copy(cargandoPersonas = false, personas = conYo(l)) } }
                .onFailure { e -> _state.update { it.copy(cargandoPersonas = false, errorPersonas = e.toUserMessage("No se pudo cargar al equipo")) } }
        }
    }

    /** El servidor no incluye a quien pregunta, y quien convoca también puede ser de la junta (como en la web). */
    private fun conYo(otras: List<PersonaBreveDto>): List<PersonaBreveDto> {
        val yo = authRepo.loadSession()?.let { PersonaBreveDto(id = it.id, nombre = "${it.nombre} (yo)", email = it.email) }
        return (listOfNotNull(yo) + otras.filter { p -> p.id != null && p.id != yo?.id })
            .sortedBy { it.nombre.orEmpty().lowercase() }
    }

    fun cambiar(cambio: (ConvocarRules.Formulario) -> ConvocarRules.Formulario) {
        _state.update { it.copy(form = cambio(it.form), error = null) }
    }

    /** Cambiar a qué es: lo que ya se eligió de otro destino se olvida. */
    fun elegirDestino(destino: ConvocarRules.Destino) = cambiar { it.copy(destino = destino, destinoId = null) }

    fun hayCambios(): Boolean {
        val f = _state.value.form
        val base = formularioInicial()
        return f.titulo.isNotBlank() || f.agenda.isNotBlank() || f.asistentes.isNotEmpty() || f.invitados.any { !it.vacio } ||
            f.destino != ConvocarRules.Destino.INTERNA || f.fecha != base.fecha || f.hora != base.hora || f.tipo != base.tipo
    }

    fun guardar() {
        val s = _state.value
        if (s.guardando || s.creadaId != null) return // el doble toque no crea dos reuniones
        val problema = ConvocarRules.primerError(s.form)
        if (problema != null) {
            _state.update { it.copy(intentado = true, error = problema) }
            return
        }
        _state.update { it.copy(guardando = true, intentado = true, error = null) }
        viewModelScope.launch {
            val form = _state.value.form
            val creada = try {
                repo.crear(ConvocarRules.cuerpo(form))
            } catch (e: Throwable) {
                _state.update { it.copy(guardando = false, error = e.toUserMessage("No se pudo crear la reunión")) }
                return@launch
            }
            val id = creada.id
            if (id == null) {
                _state.update { it.copy(guardando = false, error = "El servidor no devolvió la reunión. Revisa la lista antes de volver a intentar.") }
                return@launch
            }
            // Los invitados de fuera van aparte (así lo hace la web): si fallan, la reunión ya existe y se avisa.
            val externos = ConvocarRules.invitadosParaEnviar(form.invitados)
            var aviso: String? = null
            if (externos.isNotEmpty()) {
                runCatching { repo.guardarInvitados(id, externos) }
                    .onFailure { e -> aviso = "La reunión se creó, pero no se guardaron los invitados de fuera: ${e.toUserMessage("intenta de nuevo desde la reunión")}" }
            }
            _state.update { it.copy(guardando = false, creadaId = id, avisoPostCreacion = aviso) }
        }
    }

    /** La fecha de hoy en México, para avisar si se elige un día que ya pasó. */
    fun hoy(): String = CoreActivityKinds.todayInMexico()
}
