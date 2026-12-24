package mx.nexara.mobile.nativeapp.ui.console.reuniones

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.time.LocalDateTime
import java.time.ZoneId
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.OpcionesDeQueEsDto
import mx.nexara.mobile.nativeapp.data.api.PersonaBreveDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDetalleDto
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
    /** Ya quedó guardada: la pantalla se cierra y se ve su ficha. */
    val creadaId: Long? = null,
    /** Quedó, pero algo de lo extra no se guardó (los invitados de fuera o la videollamada). */
    val avisoPostCreacion: String? = null,
    /** La que se está cambiando; sin ella es una nueva. */
    val reunion: ReunionDetalleDto? = null,
    val editando: Boolean = false,
    val errorReunion: String? = null,
    /** Las videollamadas están encendidas en la empresa. */
    val hayVideo: Boolean = false,
) {
    val porVenir: Boolean get() = !editando || reunion?.estado == "PROGRAMADA"

    /** Se puede elegir «En persona» o «Videollamada». */
    val cambiaMedio: Boolean get() = hayVideo && porVenir && (!editando || reunion?.acceso?.videollamada == true)

    /** Lo que se guarda de verdad: sin poder cambiar el medio, no se exige su hora. */
    val aGuardar: ConvocarRules.Formulario get() = if (cambiaMedio) form else form.copy(video = false)
}

class NuevaReunionViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = ReunionesRepository(app.applicationContext)
    private val authRepo = AuthRepository(app.applicationContext)

    private val _state = MutableStateFlow(NuevaReunionUiState(form = formularioInicial()))
    val state: StateFlow<NuevaReunionUiState> = _state
    private var arrancado = false

    /** Lo más próximo que no haya pasado y el tipo que toca ese día, en hora de México. */
    private fun formularioInicial(): ConvocarRules.Formulario {
        val (dia, hora) = ConvocarRules.cuandoPorOmision(ahora())
        return ConvocarRules.Formulario(tipo = ConvocarRules.tipoSugerido(dia.dayOfWeek), fecha = dia.toString(), hora = hora)
    }

    /** Lo que había al abrir: sirve para saber si hay algo que perder. */
    private var base: ConvocarRules.Formulario = _state.value.form
    private var editarId: Long? = null

    fun arrancar(id: Long? = null) {
        if (arrancado) return
        arrancado = true
        editarId = id
        cargarOpciones()
        cargarPersonas()
        viewModelScope.launch {
            if (repo.videollamadasDisponibles()) _state.update { it.copy(hayVideo = true) }
        }
        if (id != null) cargarReunion()
    }

    /** Se pide al servidor (no a lo guardado en el teléfono): se corrige lo que hay ahora. */
    fun cargarReunion() {
        val id = editarId ?: return
        _state.update { it.copy(editando = true, errorReunion = null) }
        viewModelScope.launch {
            runCatching { repo.reunionActual(id) }
                .onSuccess { r ->
                    base = ConvocarRules.desde(r)
                    _state.update { it.copy(reunion = r, form = base) }
                }
                .onFailure { e -> _state.update { it.copy(errorReunion = e.toUserMessage("No se pudo abrir la reunión")) } }
        }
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
            runCatching { repo.equipo(authRepo.loadSession()) }
                .onSuccess { l -> _state.update { it.copy(cargandoPersonas = false, personas = l) } }
                .onFailure { e -> _state.update { it.copy(cargandoPersonas = false, errorPersonas = e.toUserMessage("No se pudo cargar al equipo")) } }
        }
    }

    fun cambiar(cambio: (ConvocarRules.Formulario) -> ConvocarRules.Formulario) {
        _state.update { it.copy(form = cambio(it.form), error = null) }
    }

    /** Cambiar a qué es: lo que ya se eligió de otro destino se olvida. */
    fun elegirDestino(destino: ConvocarRules.Destino) = cambiar { it.copy(destino = destino, destinoId = null) }

    fun hayCambios(): Boolean = _state.value.form != base

    fun guardar() {
        val s = _state.value
        if (s.guardando || s.creadaId != null) return // el doble toque no crea dos reuniones
        val problema = ConvocarRules.primerError(s.aGuardar, editando = s.editando)
        if (problema != null) {
            _state.update { it.copy(intentado = true, error = problema) }
            return
        }
        _state.update { it.copy(guardando = true, intentado = true, error = null) }
        viewModelScope.launch {
            val id = try {
                if (s.editando) cambiarLaQueHay(s) else convocar(s)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(guardando = false, error = e.toUserMessage(if (s.editando) "No se pudo guardar la reunión" else "No se pudo convocar la reunión")) }
                return@launch
            }
            if (id == null) {
                _state.update { it.copy(guardando = false, error = "El servidor no devolvió la reunión. Revisa la lista antes de volver a intentar.") }
                return@launch
            }
            // La reunión ya existe: lo que falle de aquí en adelante se avisa, no la deshace.
            val avisos = mutableListOf<String>()
            val externos = ConvocarRules.invitadosParaEnviar(s.form.invitados)
            if (!s.editando && externos.isNotEmpty()) {
                runCatching { repo.guardarInvitados(id, externos) }
                    .onFailure { e -> avisos += "No se guardaron los invitados de fuera: ${e.toUserMessage("agrégalos desde la reunión")}" }
            }
            if (s.cambiaMedio && s.form.video != (s.reunion?.videollamada == true)) {
                runCatching { repo.videollamada(id, s.form.video) }
                    .onFailure { e -> avisos += e.toUserMessage("La reunión quedó, pero no se pudo hacer videollamada.") }
            }
            _state.update { it.copy(guardando = false, creadaId = id, avisoPostCreacion = avisos.joinToString("\n\n").ifEmpty { null }) }
        }
    }

    private suspend fun convocar(s: NuevaReunionUiState): Long? = repo.crear(ConvocarRules.cuerpo(s.aGuardar)).id

    private suspend fun cambiarLaQueHay(s: NuevaReunionUiState): Long? {
        val r = s.reunion ?: return null
        val id = r.id ?: return null
        repo.actualizar(id, ConvocarRules.cambios(s.form, s.porVenir))
        ConvocarRules.nuevaLista(r, s.form.asistentes, s.porVenir)?.let { repo.pasarLista(id, it, avisar = s.porVenir && s.form.avisar) }
        return id
    }

    /** La fecha de hoy en México, para avisar si se elige un día que ya pasó. */
    fun hoy(): String = CoreActivityKinds.todayInMexico()

    fun ahora(): LocalDateTime = LocalDateTime.ofInstant(NxReloj.ahora(), ZoneId.of("America/Mexico_City"))
}
