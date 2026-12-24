package mx.nexara.mobile.nativeapp.ui.console.reuniones

import android.app.Application
import android.content.Context
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ClienteInvitableDto
import mx.nexara.mobile.nativeapp.data.api.ClienteInvitadoDto
import mx.nexara.mobile.nativeapp.data.api.EstadoGrabacionDto
import mx.nexara.mobile.nativeapp.data.api.ConfirmarAcuerdosRequest
import mx.nexara.mobile.nativeapp.data.api.InvitadoExternoRequest
import mx.nexara.mobile.nativeapp.data.api.NotasGuardadasDto
import mx.nexara.mobile.nativeapp.data.api.NuevoAcuerdoRequest
import mx.nexara.mobile.nativeapp.data.api.ResumenClienteDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.TextoParteDto
import mx.nexara.mobile.nativeapp.data.api.PersonaBreveDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.GrabacionReunionesRepository
import mx.nexara.mobile.nativeapp.data.console.ReunionesRepository
import mx.nexara.mobile.nativeapp.llamadas.LlamadasRepository
import mx.nexara.mobile.nativeapp.llamadas.ResumenClienteRules
import mx.nexara.mobile.nativeapp.reuniones.ColaPartes
import mx.nexara.mobile.nativeapp.reuniones.CortadorPartes
import mx.nexara.mobile.nativeapp.reuniones.GrabacionActiva
import mx.nexara.mobile.nativeapp.reuniones.GrabacionRules
import mx.nexara.mobile.nativeapp.reuniones.GrabacionServicio
import mx.nexara.mobile.nativeapp.reuniones.SubidorPartes
import retrofit2.HttpException

/** Lo que se está haciendo ahora: una sola acción a la vez (el doble toque no manda dos veces). */
enum class AccionReunion {
    VIDEO, CERRAR, CANCELAR, LISTA, ACUERDO, ACUERDO_ESTADO, INVITADOS, CONCLUIR, REGENERAR, BORRAR, ENVIAR,
    GUARDAR_ACUERDOS, EDITAR_MINUTA, TEXTO, TRANSCRIPCION, PDF, CLIENTE, RESUMEN,
}

data class ReunionDetalleUiState(
    val cargando: Boolean = true,
    val reunion: ReunionDetalleDto? = null,
    val error: String? = null,
    /** Convoca, graba y cierra (esconde botones; el servidor decide de verdad). */
    val puedeConducir: Boolean = false,
    val miId: Long? = null,
    // Acta y minuta en PDF
    val pdf: File? = null,
    val tituloPdf: String = "Acta de la reunión",
    // Videollamada
    val videollamadasActivas: Boolean = false,
    /** Los clientes que quien mira puede invitar (vacío: no se le ofrece) y lo que contestó el servidor al invitar. */
    val clientesInvitables: List<ClienteInvitableDto> = emptyList(),
    val invitacion: ClienteInvitadoDto? = null,
    /** Resumen corto para el cliente, solo en la reunión de una llamada de cliente que se atendió. */
    val resumenCliente: ResumenClienteDto? = null,
    val resumenGuardia: String? = null,
    val resumenCarril: String? = null,
    // Grabación (lo que dice el servidor)
    val grabacion: EstadoGrabacionDto? = null,
    val grabacionNegada: Boolean = false,
    val errorGrabacion: String? = null,
    val notas: List<NotasGuardadasDto> = emptyList(),
    val textos: List<TextoParteDto> = emptyList(),
    /** Partes que quedaron en el teléfono sin subir (no es esta sesión: la app se cerró o no hubo señal). */
    val partesEnTelefono: Int = 0,
    /** Se están subiendo las partes que quedaron en el teléfono (sin señal se queda reintentando). */
    val subiendoPartes: Boolean = false,
    val propuestas: List<MinutaRules.Propuesta> = emptyList(),
    val transcripcion: String? = null,
    /** Personas del equipo para elegir responsables y participantes (se piden al abrir la hoja). */
    val personas: List<PersonaBreveDto> = emptyList(),
    val cargandoPersonas: Boolean = false,
    val errorPersonas: String? = null,
    // Acciones
    val ocupado: AccionReunion? = null,
    val mensaje: String? = null,
    val avisoError: String? = null,
) {
    val grabando: Boolean get() = ocupado != null
}

class ReunionDetalleViewModel(app: Application) : AndroidViewModel(app) {
    private val contexto: Context = app.applicationContext
    private val repo = ReunionesRepository(contexto)
    private val grabaciones = GrabacionReunionesRepository(contexto)
    private val llamadas = LlamadasRepository(contexto)
    private val _state = MutableStateFlow(ReunionDetalleUiState())
    val state: StateFlow<ReunionDetalleUiState> = _state
    private var id: Long? = null
    private var vigia: Job? = null
    private var subiendoDeAntes: Job? = null
    private var trabajo: Job? = null

    // ── Carga ────────────────────────────────────────────────────────────────────────────────────

    fun cargar(reunionId: Long) {
        if (id == reunionId && _state.value.reunion != null) return
        id = reunionId
        val sesion = AuthRepository(contexto).loadSession()
        val conduce = puedeConducirDeSesion(contexto)
        _state.update { ReunionDetalleUiState(cargando = true, puedeConducir = conduce, miId = sesion?.id) }
        viewModelScope.launch {
            try {
                val r = repo.reunion(reunionId)
                _state.update { it.copy(cargando = false, reunion = r) }
                if (conduce) cargarDeConductor(reunionId)
                cargarLlamadas(reunionId, r)
            } catch (e: Throwable) {
                _state.update { it.copy(cargando = false, error = e.toUserMessage("No se pudo abrir la reunión")) }
            }
        }
    }

    fun reintentar() { id?.let { val r = it; id = null; cargar(r) } }

    /** Lo que solo ve quien conduce: si hay grabación, si las videollamadas están encendidas y qué quedó en el teléfono. */
    private fun cargarDeConductor(reunionId: Long) {
        viewModelScope.launch {
            consultarGrabacion(reunionId, primera = true)
            subirLoQueQuedo(reunionId)
            vigilar(reunionId)
        }
    }

    /** Videollamada y cliente: no depende de conducir la junta, sino de a quién atiende quien mira. Decide el servidor. */
    private fun cargarLlamadas(reunionId: Long, r: ReunionDetalleDto) {
        viewModelScope.launch {
            if (!repo.videollamadasDisponibles()) return@launch
            _state.update { it.copy(videollamadasActivas = true) }
            when (r.estado) {
                "CANCELADA" -> Unit
                "REALIZADA" -> llamadas.resumenDeReunion(reunionId)?.takeIf { it.terminada == true }?.let { v -> _state.update { it.copy(resumenCliente = v) } }
                else -> llamadas.clientesInvitables().let { c -> _state.update { it.copy(clientesInvitables = c) } }
            }
        }
    }

    private fun carpeta(reunionId: Long): File = GrabacionActiva.carpetaDe(contexto, reunionId)

    private fun recontarEnTelefono(reunionId: Long) {
        val n = GrabacionActiva.partesPendientes(contexto, reunionId).size
        _state.update { if (it.partesEnTelefono == n) it else it.copy(partesEnTelefono = n) }
    }

    /**
     * La grabación de antes: si la app se cerró en medio de una junta, lo crudo se rescata en partes y lo que quedó sin
     * subir se sube ahora (con señal tarda segundos). Solo si no hay una grabación corriendo en este momento.
     */
    private suspend fun subirLoQueQuedo(reunionId: Long) {
        if (GrabacionActiva.estado.value.activa) return
        val srv = _state.value.grabacion
        val base = ColaPartes.base(srv?.ultima ?: 0, srv?.duracionMs ?: 0L, GrabacionActiva.partesPendientes(contexto, reunionId))
        runCatching { CortadorPartes.recuperar(carpeta(reunionId), base.parte, base.ms) }
        recontarEnTelefono(reunionId)
        if (_state.value.partesEnTelefono == 0) return
        subirPendientes()
    }

    /** «Subir lo que falta»: sube las partes guardadas en el teléfono. Sin señal se queda reintentando hasta que se salga. */
    fun subirPendientes() {
        val reunionId = id ?: return
        if (subiendoDeAntes?.isActive == true) return
        subiendoDeAntes = viewModelScope.launch {
            _state.update { it.copy(subiendoPartes = true, avisoError = null) }
            val subidor = SubidorPartes(
                carpeta = carpeta(reunionId),
                subir = { parte, archivo -> grabaciones.subirParte(reunionId, parte, archivo) },
                alCambiar = { c -> _state.update { it.copy(partesEnTelefono = c.pendientes, avisoError = if (c.sinSenal) "Sin señal: ${ColaPartes.textoPendientes(c.pendientes)}. Se reintenta solo." else c.ultimoError) } },
            )
            try {
                subidor.subirTodo()
                _state.update { it.copy(avisoError = null) }
                consultarGrabacion(reunionId)
            } catch (e: CancellationException) {
                throw e
            } finally {
                recontarEnTelefono(reunionId)
                _state.update { it.copy(subiendoPartes = false) }
            }
        }
    }

    /** «Dejar para después»: se deja de esperar la señal; las partes siguen guardadas en el teléfono. */
    fun dejarSubidaParaDespues() {
        subiendoDeAntes?.cancel()
        trabajo?.cancel()
        _state.update { it.copy(subiendoPartes = false, ocupado = null, avisoError = null) }
        id?.let(::recontarEnTelefono)
    }

    // ── Estado de la grabación (servidor) ────────────────────────────────────────────────────────

    private suspend fun consultarGrabacion(reunionId: Long, primera: Boolean = false) {
        val previo = _state.value
        try {
            val e = grabaciones.estado(
                reunionId,
                notasDesde = previo.notas.size.takeIf { !primera },
                textoDesde = if (primera) null else MinutaRules.textoDesde(previo.textos),
            )
            val ahora = _state.value
            val notas = if (primera) e.notas.orEmpty() else MinutaRules.juntarNotas(ahora.notas, e.notas.orEmpty(), e.notasDesde ?: ahora.notas.size)
            val textos = MinutaRules.juntarTextos(ahora.textos, e.textos.orEmpty())
            val llegoMinuta = e.estado == "LISTA" && e.minuta != null
            val propuestas = if (llegoMinuta && ahora.propuestas.isEmpty() && e.acuerdosConfirmadosAt == null) MinutaRules.propuestasDe(e.minuta!!) else ahora.propuestas
            _state.update {
                it.copy(grabacion = e, grabacionNegada = false, errorGrabacion = null, notas = notas, textos = textos, propuestas = propuestas)
            }
            if (llegoMinuta && previo.grabacion?.estado != "LISTA" && previo.grabacion != null) {
                // La minuta se acaba de escribir: la reunión puede haber cambiado (título, estado, acuerdos).
                refrescarReunion()
                _state.update { it.copy(mensaje = "La minuta está lista") }
            }
        } catch (e: Throwable) {
            val status = (e as? HttpException)?.code()
            if (status == 403 || status == 404) {
                _state.update { it.copy(grabacionNegada = true, errorGrabacion = null) }
            } else if (primera || _state.value.grabacion == null) {
                _state.update { it.copy(errorGrabacion = e.toUserMessage("No se pudo ver la grabación")) }
            }
        }
    }

    fun reintentarGrabacion() {
        val r = id ?: return
        viewModelScope.launch { consultarGrabacion(r, primera = true) }
    }

    private fun vigilar(reunionId: Long) {
        vigia?.cancel()
        vigia = viewModelScope.launch {
            var ultimaFase = GrabacionActiva.estado.value.fase
            var ultima = 0L
            while (isActive) {
                delay(1_000)
                val a = GrabacionActiva.estado.value
                val propia = a.reunionId == reunionId
                if (propia && a.fase != ultimaFase) {
                    // Cambió algo en el servicio (terminó de subir, concluyó, falló): se pregunta ya.
                    ultimaFase = a.fase
                    ultima = 0L
                    recontarEnTelefono(reunionId)
                }
                val concluyendo = _state.value.grabacion?.estado == "CONCLUYENDO" ||
                    (propia && (a.fase == GrabacionActiva.Fase.CONCLUYENDO || a.fase == GrabacionActiva.Fase.CONCLUIDA) && _state.value.grabacion?.estado != "LISTA")
                val grabandoAqui = propia && (a.fase == GrabacionActiva.Fase.GRABANDO || a.fase == GrabacionActiva.Fase.PAUSADA)
                val cada = GrabacionRules.intervaloDeConsultaMs(grabandoAqui, concluyendo) ?: continue
                val ahora = System.currentTimeMillis()
                if (ahora - ultima >= cada) {
                    ultima = ahora
                    consultarGrabacion(reunionId)
                }
            }
        }
    }

    override fun onCleared() {
        vigia?.cancel()
        super.onCleared()
    }

    // ── Grabar ───────────────────────────────────────────────────────────────────────────────────

    /** Arranca el micrófono (el permiso ya se pidió en la pantalla). Sigue desde donde se quedó el servidor y el teléfono. */
    fun iniciarGrabacion() {
        val reunionId = id ?: return
        val r = _state.value.reunion ?: return
        val activa = GrabacionActiva.estado.value
        if (activa.activa) {
            if (activa.reunionId != reunionId) _state.update { it.copy(avisoError = "Ya estás grabando otra reunión. Termínala primero.") }
            return
        }
        if (_state.value.ocupado != null) return
        val srv = _state.value.grabacion
        // Lo crudo de una grabación cortada se rescata antes, para que su audio no se pierda ni se pise.
        val enDisco0 = GrabacionActiva.partesPendientes(contexto, reunionId)
        val base0 = ColaPartes.base(srv?.ultima ?: 0, srv?.duracionMs ?: 0L, enDisco0)
        runCatching { CortadorPartes.recuperar(carpeta(reunionId), base0.parte, base0.ms) }
        val base = ColaPartes.base(srv?.ultima ?: 0, srv?.duracionMs ?: 0L, GrabacionActiva.partesPendientes(contexto, reunionId))
        val titulo = ReunionesRules.titulo(mx.nexara.mobile.nativeapp.data.api.ReunionDto(tipo = r.tipo, titulo = r.titulo))
        val ok = GrabacionServicio.iniciar(contexto, reunionId, titulo, base.parte, base.ms)
        _state.update { it.copy(avisoError = if (ok) null else "No se pudo iniciar la grabación. Intenta de nuevo con la app abierta.", mensaje = null) }
    }

    fun pausar() = GrabacionServicio.pausar(contexto)
    fun reanudar() = GrabacionServicio.reanudar(contexto)
    fun terminar() = GrabacionServicio.terminar(contexto)
    fun salirSinEsperar() = GrabacionServicio.salirSinEsperar(contexto)

    /** La grabación quedó a medias (la app se cerró): se sube lo del teléfono y se concluye con lo que hay. */
    fun concluirConLoGrabado() {
        val reunionId = id ?: return
        ejecutar(AccionReunion.CONCLUIR) {
            subirPendientesYEsperar(reunionId)
            val e = grabaciones.concluir(reunionId)
            _state.update { it.copy(grabacion = e, propuestas = emptyList()) }
            consultarGrabacion(reunionId)
        }
    }

    private suspend fun subirPendientesYEsperar(reunionId: Long) {
        recontarEnTelefono(reunionId)
        if (_state.value.partesEnTelefono == 0) return
        SubidorPartes(
            carpeta = carpeta(reunionId),
            subir = { parte, archivo -> grabaciones.subirParte(reunionId, parte, archivo) },
            alCambiar = { c -> _state.update { it.copy(partesEnTelefono = c.pendientes) } },
        ).subirTodo()
        recontarEnTelefono(reunionId)
    }

    /** Pasa texto pegado o dictado en lugar de audio («pegar la transcripción»). */
    fun minutaDesdeTexto(texto: String) {
        val reunionId = id ?: return
        ejecutar(AccionReunion.TEXTO, exito = "Listo, se está escribiendo la minuta") {
            val e = grabaciones.desdeTexto(reunionId, texto)
            _state.update { it.copy(grabacion = e, propuestas = emptyList(), notas = emptyList(), textos = emptyList()) }
            consultarGrabacion(reunionId)
        }
    }

    fun regenerar() {
        val reunionId = id ?: return
        ejecutar(AccionReunion.REGENERAR, exito = "Escribiendo la minuta otra vez…") {
            val e = grabaciones.regenerar(reunionId)
            _state.update { it.copy(grabacion = e, propuestas = emptyList()) }
            consultarGrabacion(reunionId)
        }
    }

    fun borrarGrabacion() {
        val reunionId = id ?: return
        ejecutar(AccionReunion.BORRAR, exito = "Grabación borrada") {
            grabaciones.borrar(reunionId)
            runCatching { carpeta(reunionId).deleteRecursively() }
            GrabacionActiva.reiniciar()
            _state.update { it.copy(grabacion = null, notas = emptyList(), textos = emptyList(), propuestas = emptyList(), partesEnTelefono = 0) }
            consultarGrabacion(reunionId, primera = true)
            refrescarReunion()
        }
    }

    // ── Minuta ───────────────────────────────────────────────────────────────────────────────────

    fun cambiarPropuesta(indice: Int, cambio: (MinutaRules.Propuesta) -> MinutaRules.Propuesta) {
        _state.update { s -> s.copy(propuestas = s.propuestas.mapIndexed { i, p -> if (i == indice) cambio(p) else p }) }
    }

    fun guardarPropuestas() {
        val reunionId = id ?: return
        val cuerpos = MinutaRules.cuerposParaGuardar(_state.value.propuestas)
        if (cuerpos.isEmpty()) {
            _state.update { it.copy(avisoError = "No hay nada marcado para guardar.") }
            return
        }
        ejecutar(AccionReunion.GUARDAR_ACUERDOS) {
            val r = grabaciones.confirmarAcuerdos(reunionId, ConfirmarAcuerdosRequest(cuerpos))
            val errores = r.errores.orEmpty()
            val texto = buildString {
                append("Se guardaron ${r.guardados ?: 0}")
                if ((r.actividades ?: 0) > 0) append(" y se crearon ${r.actividades} actividades")
                if (errores.isNotEmpty()) append(". No se pudo: ${errores.joinToString("; ")}")
            }
            _state.update { it.copy(mensaje = texto, avisoError = if (errores.isNotEmpty()) texto else null, propuestas = emptyList()) }
            consultarGrabacion(reunionId)
            refrescarReunion()
        }
    }

    fun editarMinuta(cuerpo: mx.nexara.mobile.nativeapp.data.api.EdicionMinutaRequest, alTerminar: () -> Unit) {
        val reunionId = id ?: return
        ejecutar(AccionReunion.EDITAR_MINUTA, exito = "Cambios guardados") {
            val e = grabaciones.editarMinuta(reunionId, cuerpo)
            _state.update { it.copy(grabacion = e) }
            alTerminar()
        }
    }

    fun enviarMinuta() {
        val reunionId = id ?: return
        ejecutar(AccionReunion.ENVIAR) {
            val n = grabaciones.enviar(reunionId)
            _state.update { it.copy(mensaje = if (n == 1) "Minuta enviada a 1 persona" else "Minuta enviada a $n personas") }
        }
    }

    fun verTranscripcion() {
        val reunionId = id ?: return
        ejecutar(AccionReunion.TRANSCRIPCION) {
            val t = grabaciones.transcripcion(reunionId)
            _state.update { it.copy(transcripcion = t.ifBlank { "No hay transcripción de esta reunión." }) }
        }
    }

    fun cerrarTranscripcion() = _state.update { it.copy(transcripcion = null) }

    fun verActa() {
        val r = id ?: return
        ejecutar(AccionReunion.PDF) {
            val f = repo.acta(r)
            _state.update { it.copy(pdf = f, tituloPdf = "Acta de la reunión") }
        }
    }

    fun verMinutaPdf() {
        val r = id ?: return
        ejecutar(AccionReunion.PDF) {
            val f = grabaciones.pdfMinuta(r)
            _state.update { it.copy(pdf = f, tituloPdf = "Minuta de la reunión") }
        }
    }

    fun cerrarPdf() = _state.update { it.copy(pdf = null) }

    // ── Conducir la reunión ──────────────────────────────────────────────────────────────────────

    private suspend fun refrescarReunion() {
        val r = id ?: return
        runCatching { repo.reunionActual(r) }.onSuccess { nueva -> _state.update { it.copy(reunion = nueva) } }
    }

    fun alternarVideollamada() {
        val reunionId = id ?: return
        val activa = _state.value.reunion?.videollamada == true
        ejecutar(AccionReunion.VIDEO, exito = if (activa) "Videollamada quitada" else "Videollamada lista: entra cuando quieras") {
            val v = repo.videollamada(reunionId, !activa)
            _state.update { s -> s.copy(reunion = s.reunion?.copy(videollamada = v.videollamada ?: !activa, salaCodigo = v.salaCodigo ?: s.reunion.salaCodigo)) }
        }
    }

    /** A la cuenta principal del cliente, una por una. El servidor vuelve videollamada la reunión y manda el enlace. */
    fun invitarCliente(clienteId: Long, alTerminar: () -> Unit) {
        val reunionId = id ?: return
        ejecutar(AccionReunion.CLIENTE) {
            val v = llamadas.invitarClienteAReunion(reunionId, clienteId)
            _state.update { s ->
                s.copy(invitacion = v, reunion = s.reunion?.copy(videollamada = true, salaCodigo = v.codigo ?: s.reunion.salaCodigo))
            }
            alTerminar()
            refrescarReunion()
        }
    }

    fun mandarResumen(texto: String, confirmarGuardia: Boolean, alTerminar: () -> Unit) {
        val llamadaId = _state.value.resumenCliente?.llamadaId ?: return
        ejecutar(AccionReunion.RESUMEN) {
            try {
                val r = llamadas.enviarResumen(llamadaId, texto.trim(), confirmarGuardia)
                _state.update { it.copy(resumenGuardia = null, resumenCarril = r.carril, resumenCliente = it.resumenCliente?.copy(enviadoAt = r.enviadoAt), mensaje = "Resumen mandado al cliente") }
                alTerminar()
            } catch (e: HttpException) {
                val texto409 = e.toUserMessage(mensajeDeFallo(AccionReunion.RESUMEN))
                if (ResumenClienteRules.esGuardia(e.code(), texto409)) {
                    _state.update { it.copy(resumenGuardia = texto409) }
                } else {
                    _state.update { it.copy(avisoError = texto409) }
                }
            }
        }
    }

    /** «Corregirlo»: se quita el aviso del guardia y se vuelve al texto. */
    fun corregirResumen() = _state.update { it.copy(resumenGuardia = null) }

    fun cerrarReunion(notas: String?) {
        val reunionId = id ?: return
        ejecutar(AccionReunion.CERRAR, exito = "Reunión marcada como realizada") {
            val r = repo.cerrar(reunionId, notas)
            _state.update { it.copy(reunion = r) }
        }
    }

    fun cancelarReunion() {
        val reunionId = id ?: return
        ejecutar(AccionReunion.CANCELAR, exito = "Reunión cancelada") {
            repo.cancelar(reunionId)
            refrescarReunion()
        }
    }

    fun pasarLista(asistencia: Map<Long, Boolean>) {
        val reunionId = id ?: return
        ejecutar(AccionReunion.LISTA, exito = "Lista guardada") {
            repo.pasarLista(reunionId, asistencia)
            refrescarReunion()
        }
    }

    fun guardarInvitados(invitados: List<InvitadoExternoRequest>) {
        val reunionId = id ?: return
        ejecutar(AccionReunion.INVITADOS, exito = "Invitados guardados") {
            repo.guardarInvitados(reunionId, invitados)
            refrescarReunion()
        }
    }

    fun agregarAcuerdo(cuerpo: NuevoAcuerdoRequest) {
        val reunionId = id ?: return
        ejecutar(AccionReunion.ACUERDO) {
            val a = repo.agregarAcuerdo(reunionId, cuerpo)
            val tipo = MinutaRules.TIPO_ETIQUETA[cuerpo.tipo] ?: "Acuerdo"
            _state.update {
                it.copy(
                    mensaje = "$tipo registrado" + if (a.activity?.id != null) " y asignado como actividad" else "",
                    avisoError = a.avisoActividad,
                )
            }
            refrescarReunion()
        }
    }

    fun cambiarEstadoAcuerdo(acuerdoId: Long, estado: String) {
        val reunionId = id ?: return
        ejecutar(AccionReunion.ACUERDO_ESTADO) {
            repo.editarAcuerdo(reunionId, acuerdoId, mx.nexara.mobile.nativeapp.data.api.EditarAcuerdoRequest(estado = estado))
            refrescarReunion()
        }
    }

    fun cargarPersonas() {
        if (_state.value.cargandoPersonas) return
        _state.update { it.copy(cargandoPersonas = true, errorPersonas = null) }
        viewModelScope.launch {
            runCatching { repo.personas() }
                .onSuccess { l ->
                    val yo = AuthRepository(contexto).loadSession()?.let { PersonaBreveDto(id = it.id, nombre = "${it.nombre} (yo)", email = it.email) }
                    val todas = (listOfNotNull(yo) + l.filter { p -> p.id != null && p.id != yo?.id }).sortedBy { it.nombre.orEmpty().lowercase() }
                    _state.update { it.copy(cargandoPersonas = false, personas = todas) }
                }
                .onFailure { e -> _state.update { it.copy(cargandoPersonas = false, errorPersonas = e.toUserMessage("No se pudo cargar al equipo")) } }
        }
    }

    fun descartarMensaje() = _state.update { it.copy(mensaje = null) }
    fun descartarAviso() = _state.update { it.copy(avisoError = null) }

    /** Avisa que algo impidió empezar (permiso del micrófono negado, por ejemplo). */
    fun avisar(texto: String) = _state.update { it.copy(avisoError = texto) }

    private fun mensajeDeFallo(accion: AccionReunion): String = when (accion) {
        AccionReunion.VIDEO -> "No se pudo cambiar la videollamada"
        AccionReunion.CERRAR -> "No se pudo cerrar la reunión"
        AccionReunion.CANCELAR -> "No se pudo cancelar la reunión"
        AccionReunion.LISTA -> "No se pudo guardar la lista"
        AccionReunion.ACUERDO -> "No se pudo registrar"
        AccionReunion.ACUERDO_ESTADO -> "No se pudo cambiar el acuerdo"
        AccionReunion.INVITADOS -> "No se pudieron guardar los invitados"
        AccionReunion.CONCLUIR -> "No se pudo concluir la grabación"
        AccionReunion.REGENERAR -> "No se pudo escribir la minuta otra vez"
        AccionReunion.BORRAR -> "No se pudo borrar la grabación"
        AccionReunion.ENVIAR -> "No se pudo enviar la minuta"
        AccionReunion.GUARDAR_ACUERDOS -> "No se pudieron guardar los acuerdos"
        AccionReunion.EDITAR_MINUTA -> "No se pudieron guardar los cambios"
        AccionReunion.TEXTO -> "No se pudo escribir la minuta con ese texto"
        AccionReunion.TRANSCRIPCION -> "No se pudo bajar la transcripción"
        AccionReunion.PDF -> "No se pudo bajar el PDF"
        AccionReunion.CLIENTE -> "No se pudo invitar"
        AccionReunion.RESUMEN -> "No se pudo mandar"
    }

    private fun ejecutar(accion: AccionReunion, exito: String? = null, bloque: suspend () -> Unit) {
        if (_state.value.ocupado != null) return // un solo toque a la vez
        _state.update { it.copy(ocupado = accion, avisoError = null, mensaje = null) }
        trabajo = viewModelScope.launch {
            try {
                bloque()
                _state.update { it.copy(ocupado = null, mensaje = exito ?: it.mensaje) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(ocupado = null, avisoError = e.toUserMessage(mensajeDeFallo(accion))) }
            }
        }
    }
}
