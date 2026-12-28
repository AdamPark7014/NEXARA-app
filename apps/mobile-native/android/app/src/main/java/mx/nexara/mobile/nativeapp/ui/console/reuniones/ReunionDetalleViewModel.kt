package mx.nexara.mobile.nativeapp.ui.console.reuniones

import android.app.Application
import android.content.Context
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.AcuerdoDto
import mx.nexara.mobile.nativeapp.data.api.AprobarMinutaRequest
import mx.nexara.mobile.nativeapp.data.api.ClienteInvitableDto
import mx.nexara.mobile.nativeapp.data.api.ClienteInvitadoDto
import mx.nexara.mobile.nativeapp.data.api.ConfirmarAcuerdosRequest
import mx.nexara.mobile.nativeapp.data.api.EditarAcuerdoRequest
import mx.nexara.mobile.nativeapp.data.api.EstadoGrabacionDto
import mx.nexara.mobile.nativeapp.data.api.InvitadoExternoRequest
import mx.nexara.mobile.nativeapp.data.api.MinutaParaLeerDto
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
import mx.nexara.mobile.nativeapp.ui.console.PorRol
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityKinds
import retrofit2.HttpException

/** Lo que se está haciendo ahora: una sola acción a la vez (el doble toque no manda dos veces). */
enum class AccionReunion {
    VIDEO, CERRAR, CANCELAR, LISTA, ACUERDO, ACUERDO_ESTADO, ACTIVIDAD, INVITADOS, CONCLUIR, REGENERAR, BORRAR, ENVIAR,
    GUARDAR_ACUERDOS, APROBAR, DESHACER, EDITAR_MINUTA, TEXTO, TRANSCRIPCION, PDF, CLIENTE, RESUMEN;

    /** Solo se mira: la lista de reuniones no cambia. */
    val soloLee: Boolean get() = this == TRANSCRIPCION || this == PDF
}

data class ReunionDetalleUiState(
    val cargando: Boolean = true,
    val reunion: ReunionDetalleDto? = null,
    val error: String? = null,
    /** La conduce: lo dice el servidor (`acceso`); a uno anterior se le cree al rol. Aquí solo esconde botones. */
    val puedeConducir: Boolean = false,
    val miId: Long? = null,
    /** Borrar la grabación: solo las cuentas de Dirección. */
    val puedeBorrar: Boolean = false,
    /** Hoy en México. */
    val hoy: String = "",
    // La hoja en PDF
    val pdf: File? = null,
    /** La minuta para quien no conduce. */
    val leer: MinutaParaLeerDto? = null,
    /** Todavía no se sabe si hay minuta. */
    val buscandoMinuta: Boolean = true,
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
    /** Aprobada y por repartirse: los segundos que quedan para arrepentirse (0: ya se está repartiendo). */
    val quedan: Int? = null,
    val tardada: Boolean = false,
    /** Lo que impide aprobar y en cuál acuerdo. */
    val falta: Pair<Int, String>? = null,
    val transcripcion: String? = null,
    /** Personas del equipo para elegir responsables y participantes (se piden al abrir la hoja). */
    val personas: List<PersonaBreveDto> = emptyList(),
    val cargandoPersonas: Boolean = false,
    val errorPersonas: String? = null,
    // Acciones
    val ocupado: AccionReunion? = null,
    /** El acuerdo que se está moviendo. */
    val moviendo: Long? = null,
    /** Sube con cada cambio guardado: la lista de reuniones se entera. */
    val cambios: Int = 0,
    val mensaje: String? = null,
    val avisoError: String? = null,
) {
    /** Un servidor anterior al 24-12-2026: guarda los acuerdos, pero no sabe aprobar ni deshacer. */
    val servidorAnterior: Boolean get() = reunion != null && reunion.acceso == null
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
    private var cuenta: Job? = null

    // ── Carga ────────────────────────────────────────────────────────────────────────────────────

    fun cargar(reunionId: Long) {
        if (id == reunionId && _state.value.reunion != null) return
        id = reunionId
        val sesion = AuthRepository(contexto).loadSession()
        _state.update {
            ReunionDetalleUiState(cargando = true, miId = sesion?.id, puedeBorrar = PorRol.puedeBorrarDefinitivo(sesion), hoy = CoreActivityKinds.todayInMexico())
        }
        viewModelScope.launch {
            try {
                val r = repo.reunion(reunionId)
                val conduce = r.acceso?.conducir ?: puedeConducirDeSesion(contexto)
                _state.update { it.copy(cargando = false, reunion = r, puedeConducir = conduce) }
                if (conduce) cargarDeConductor(reunionId) else seguirLectura(reunionId)
                cargarLlamadas(reunionId, r)
                if (conduce) cargarPersonas()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(cargando = false, error = e.toUserMessage("No se pudo abrir la reunión")) }
            }
        }
    }

    fun reintentar() { id?.let { val r = it; id = null; cargar(r) } }

    /** Al volver de editarla, o de corregir su cierre: se relee sin vaciar la pantalla. */
    fun refrescar() {
        val reunionId = id ?: return
        viewModelScope.launch {
            refrescarReunion()
            if (_state.value.puedeConducir) consultarGrabacion(reunionId) else leerMinuta(reunionId)
            _state.value.reunion?.let { cargarLlamadas(reunionId, it) }
        }
    }

    /** Quien no conduce la lee; mientras NEXARA la escribe se vuelve a preguntar de vez en cuando. */
    private fun seguirLectura(reunionId: Long) {
        vigia?.cancel()
        vigia = viewModelScope.launch {
            leerMinuta(reunionId)
            while (isActive && _state.value.leer?.let { it.existe == true && it.estado != "LISTA" && it.estado != "ERROR" } == true) {
                delay(LEER_CADA_MS)
                leerMinuta(reunionId)
                if (_state.value.leer?.estado == "LISTA") refrescarReunion()
            }
        }
    }

    private suspend fun leerMinuta(reunionId: Long) {
        try {
            val v = repo.minutaParaLeer(reunionId)
            _state.update { it.copy(leer = v, buscandoMinuta = false, errorGrabacion = null) }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            _state.update { it.copy(buscandoMinuta = false, errorGrabacion = if (it.leer == null) e.toUserMessage("No se pudo ver la minuta") else null) }
        }
    }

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
                else -> if (r.medio != "LLAMADA") llamadas.clientesInvitables().let { c -> _state.update { it.copy(clientesInvitables = c) } }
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
            _state.update { it.copy(grabacionNegada = false, errorGrabacion = null, buscandoMinuta = false, notas = notas, textos = textos) }
            recibir(e)
            if (llegoMinuta && previo.grabacion?.estado != "LISTA" && previo.grabacion != null) {
                // La minuta se acaba de escribir: la reunión puede haber cambiado (título, estado, acuerdos).
                refrescarReunion()
                _state.update { it.copy(mensaje = "La minuta está lista", cambios = it.cambios + 1) }
            }
        } catch (e: Throwable) {
            val status = (e as? HttpException)?.code()
            if (status == 403 || status == 404) {
                _state.update { it.copy(grabacionNegada = true, errorGrabacion = null, buscandoMinuta = false) }
            } else if (primera || _state.value.grabacion == null) {
                _state.update { it.copy(errorGrabacion = e.toUserMessage("No se pudo ver la minuta"), buscandoMinuta = false) }
            }
        }
    }

    fun reintentarGrabacion() {
        val r = id ?: return
        _state.update { it.copy(errorGrabacion = null, buscandoMinuta = true) }
        viewModelScope.launch { if (_state.value.puedeConducir) consultarGrabacion(r, primera = true) else leerMinuta(r) }
    }

    /**
     * Lo que dice el servidor de la grabación. El borrador que se corrige es el de esa minuta: si se volvió a escribir, empieza
     * de nuevo; si solo se fue a ver otra reunión, sigue como se dejó.
     */
    private fun recibir(e: EstadoGrabacionDto) {
        val clave = "$id:${e.minutaAt.orEmpty()}"
        val m = e.minuta.takeIf { e.existe == true && e.estado == "LISTA" }
        val porAprobar = m != null && e.acuerdosConfirmadosAt == null
        _state.update {
            it.copy(
                grabacion = e,
                propuestas = when {
                    !porAprobar -> emptyList()
                    clave == claveBorrador && it.propuestas.isNotEmpty() -> it.propuestas
                    else -> borradores[clave] ?: MinutaRules.propuestasDe(m!!)
                },
                falta = if (porAprobar) it.falta else null,
            )
        }
        if (porAprobar) claveBorrador = clave else borradores.remove(clave)
        when {
            e.repartirAt == null && e.acuerdosConfirmadosAt == null -> dejarDeContar() // se deshizo, aquí o en otro lado
            e.repartirAt != null && cuenta?.isActive != true -> contar()
        }
    }

    private var claveBorrador: String? = null

    // ── Aprobar y repartir ───────────────────────────────────────────────────────────────────────

    /** Con algo sin asignar no se aprueba: se dice cuál y se abre. */
    fun aprobar(correo: Boolean) {
        val reunionId = id ?: return
        val lista = _state.value.propuestas
        val falta = MinutaRules.loQueFalta(lista)
        _state.update { it.copy(falta = falta) }
        if (falta != null) return
        ejecutar(AccionReunion.APROBAR) {
            try {
                recibir(grabaciones.aprobar(reunionId, AprobarMinutaRequest(MinutaRules.cuerposParaGuardar(lista), correo)))
            } catch (e: HttpException) {
                // Alguien más la aprobó mientras tanto: se enseña como quedó.
                runCatching { grabaciones.estado(reunionId) }.getOrNull()?.takeIf { it.acuerdosConfirmadosAt != null || it.repartirAt != null }?.let(::recibir)
                throw e
            }
        }
    }

    fun deshacerAprobacion() {
        val reunionId = id ?: return
        ejecutar(AccionReunion.DESHACER, exito = "Sigue por aprobar") {
            try {
                recibir(grabaciones.deshacerAprobacion(reunionId))
            } catch (e: HttpException) {
                runCatching { grabaciones.estado(reunionId) }.getOrNull()?.let(::recibir)
                throw e
            }
        }
    }

    fun descartarFalta() = _state.update { it.copy(falta = null) }

    private fun dejarDeContar() {
        cuenta?.cancel()
        cuenta = null
        _state.update { it.copy(quedan = null, tardada = false) }
    }

    /** Los segundos para arrepentirse los cuenta este teléfono (su hora puede no ser la del servidor); después se pregunta cómo salió. */
    private fun contar() {
        val reunionId = id ?: return
        cuenta?.cancel()
        cuenta = viewModelScope.launch {
            for (n in PanelReunion.SEGUNDOS_PARA_DESHACER downTo 1) {
                _state.update { it.copy(quedan = n, tardada = false) }
                delay(1_000)
            }
            _state.update { it.copy(quedan = 0) }
            var vueltas = 0
            while (isActive) {
                delay(if (vueltas < VUELTAS_SEGUIDAS) 1_500 else 5_000)
                vueltas += 1
                if (vueltas == VUELTAS_SEGUIDAS) _state.update { it.copy(tardada = true) }
                val e = runCatching { grabaciones.estado(reunionId) }.getOrNull() ?: continue
                val deshecha = e.repartirAt == null && e.acuerdosConfirmadosAt == null
                val lista = e.acuerdosConfirmadosAt != null && (e.reparto?.resultado != null || e.reparto?.incompleto == true)
                if (!deshecha && !lista) continue
                cuenta = null
                _state.update { it.copy(quedan = null, tardada = false, cambios = it.cambios + 1) }
                recibir(e)
                refrescarReunion()
                break
            }
        }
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
                val enOtroLado = !propia && _state.value.let { it.reunion?.enCurso == true && it.grabacion?.estado == "GRABANDO" }
                val cada = GrabacionRules.intervaloDeConsultaMs(grabandoAqui, concluyendo, enOtroLado) ?: continue
                val ahora = System.currentTimeMillis()
                if (ahora - ultima >= cada) {
                    ultima = ahora
                    consultarGrabacion(reunionId)
                    if (enOtroLado) refrescarReunion()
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
            recibir(grabaciones.concluir(reunionId))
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
    fun minutaDesdeTexto(texto: String, alTerminar: () -> Unit) {
        val reunionId = id ?: return
        ejecutar(AccionReunion.TEXTO, exito = "Listo, se está escribiendo la minuta") {
            recibir(grabaciones.desdeTexto(reunionId, texto))
            _state.update { it.copy(notas = emptyList(), textos = emptyList()) }
            alTerminar()
            consultarGrabacion(reunionId)
        }
    }

    fun regenerar() {
        val reunionId = id ?: return
        ejecutar(AccionReunion.REGENERAR, exito = "Escribiendo la minuta otra vez…") {
            recibir(grabaciones.regenerar(reunionId))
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
        _state.update { s -> s.copy(propuestas = s.propuestas.mapIndexed { i, p -> if (i == indice) cambio(p) else p }, falta = s.falta?.takeIf { it.first != indice }) }
        guardarBorrador()
    }

    fun agregarPropuesta(p: MinutaRules.Propuesta) {
        _state.update { it.copy(propuestas = it.propuestas + p) }
        guardarBorrador()
    }

    /** Lo corregido sin aprobar no se pierde al ver otra reunión. */
    private fun guardarBorrador() { claveBorrador?.let { borradores[it] = _state.value.propuestas } }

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
                if ((r.actividades ?: 0) > 0) append(if (r.actividades == 1) " y se creó 1 actividad" else " y se crearon ${r.actividades} actividades")
                if (errores.isNotEmpty()) append(". No se pudo: ${errores.joinToString("; ")}")
            }
            _state.update { it.copy(mensaje = texto, avisoError = if (errores.isNotEmpty()) texto else null) }
            consultarGrabacion(reunionId)
            refrescarReunion()
        }
    }

    fun editarMinuta(cuerpo: mx.nexara.mobile.nativeapp.data.api.EdicionMinutaRequest, alTerminar: () -> Unit) {
        val reunionId = id ?: return
        ejecutar(AccionReunion.EDITAR_MINUTA, exito = "Cambios guardados") {
            recibir(grabaciones.editarMinuta(reunionId, cuerpo))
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

    /** La hoja de la reunión; con [asunto], solo lo de esa empresa o proyecto. */
    fun verPdf(asunto: String? = null) {
        val r = id ?: return
        ejecutar(AccionReunion.PDF) {
            val f = repo.acta(r, asunto)
            _state.update { it.copy(pdf = f) }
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

    /** «Marcar como realizada», con las notas que ya tenga. */
    fun cerrarReunion() {
        val reunionId = id ?: return
        ejecutar(AccionReunion.CERRAR, exito = "Quedó como realizada") {
            val r = repo.cerrar(reunionId, _state.value.reunion?.notas)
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

    fun pasarLista(asistencia: Map<Long, Boolean>, alTerminar: () -> Unit) {
        val reunionId = id ?: return
        ejecutar(AccionReunion.LISTA, exito = "Lista guardada") {
            repo.pasarLista(reunionId, asistencia)
            alTerminar()
            refrescarReunion()
        }
    }

    fun guardarInvitados(invitados: List<InvitadoExternoRequest>, alTerminar: () -> Unit) {
        val reunionId = id ?: return
        ejecutar(AccionReunion.INVITADOS, exito = "Invitados guardados") {
            repo.guardarInvitados(reunionId, invitados)
            alTerminar()
            refrescarReunion()
        }
    }

    fun agregarAcuerdo(cuerpo: NuevoAcuerdoRequest, alTerminar: () -> Unit) {
        val reunionId = id ?: return
        ejecutar(AccionReunion.ACUERDO) {
            val a = repo.agregarAcuerdo(reunionId, cuerpo)
            val listo = if (a.activity?.id != null) "Acuerdo guardado y ya es actividad" else "${MinutaRules.TIPO_ETIQUETA[cuerpo.tipo] ?: "Acuerdo"} en la reunión"
            val pedida = a.avisoActividad.takeIf { a.solicitada == true }
            _state.update { it.copy(mensaje = pedida ?: listo, avisoError = a.avisoActividad.takeIf { pedida == null }) }
            alTerminar()
            refrescarReunion()
        }
    }

    /** Lo propio va por su ruta: quien no conduce solo mueve lo suyo. */
    fun moverAcuerdo(a: AcuerdoDto, o: AcuerdosRules.Opcion) {
        val reunionId = id ?: return
        val acuerdo = a.id ?: return
        val estado = o.estado ?: return
        sobreUno(acuerdo, AccionReunion.ACUERDO_ESTADO, o.listo) {
            if (_state.value.puedeConducir) repo.editarAcuerdo(reunionId, acuerdo, EditarAcuerdoRequest(estado = estado)) else repo.cambiarMiAcuerdo(acuerdo, estado)
        }
    }

    fun crearActividad(a: AcuerdoDto) {
        val reunionId = id ?: return
        val acuerdo = a.id ?: return
        sobreUno(acuerdo, AccionReunion.ACTIVIDAD) {
            val r = repo.actividadParaAcuerdo(reunionId, acuerdo)
            val aviso = r.avisoActividad
            _state.update { if (aviso == null || r.solicitada == true) it.copy(mensaje = aviso ?: "Ya es actividad") else it.copy(avisoError = aviso) }
        }
    }

    fun corregirAcuerdo(acuerdoId: Long, cuerpo: EditarAcuerdoRequest, alTerminar: () -> Unit) {
        val reunionId = id ?: return
        sobreUno(acuerdoId, AccionReunion.ACUERDO, "Quedó corregido") {
            repo.editarAcuerdo(reunionId, acuerdoId, cuerpo)
            alTerminar()
        }
    }

    private fun sobreUno(acuerdoId: Long, accion: AccionReunion, listo: String? = null, bloque: suspend () -> Unit) {
        if (_state.value.ocupado != null) return
        _state.update { it.copy(moviendo = acuerdoId) }
        ejecutar(accion, exito = listo) {
            bloque()
            refrescarReunion()
        }
    }

    fun cargarPersonas() {
        if (_state.value.cargandoPersonas) return
        _state.update { it.copy(cargandoPersonas = true, errorPersonas = null) }
        viewModelScope.launch {
            runCatching { repo.equipo(AuthRepository(contexto).loadSession()) }
                .onSuccess { l -> _state.update { it.copy(cargandoPersonas = false, personas = l) } }
                .onFailure { e -> _state.update { it.copy(cargandoPersonas = false, errorPersonas = e.toUserMessage("No se pudo cargar al equipo")) } }
        }
    }

    fun descartarMensaje() = _state.update { it.copy(mensaje = null) }
    fun descartarAviso() = _state.update { it.copy(avisoError = null) }

    /** Avisa que el teléfono no pudo con algo (no trae voz en español, por ejemplo). */
    fun avisar(texto: String) = _state.update { it.copy(avisoError = texto) }

    private fun mensajeDeFallo(accion: AccionReunion): String = when (accion) {
        AccionReunion.VIDEO -> "No se pudo cambiar la videollamada"
        AccionReunion.CERRAR -> "No se pudo cerrar la reunión"
        AccionReunion.CANCELAR -> "No se pudo cancelar la reunión"
        AccionReunion.LISTA -> "No se pudo guardar la lista"
        AccionReunion.ACUERDO -> "No se pudo registrar"
        AccionReunion.ACUERDO_ESTADO -> "No se pudo actualizar el acuerdo"
        AccionReunion.ACTIVIDAD -> "No se pudo crear la actividad"
        AccionReunion.APROBAR -> "No se pudo aprobar la minuta"
        AccionReunion.DESHACER -> "No se pudo deshacer"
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
                _state.update { it.copy(ocupado = null, moviendo = null, mensaje = exito ?: it.mensaje, cambios = if (accion.soloLee) it.cambios else it.cambios + 1) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(ocupado = null, moviendo = null, avisoError = e.toUserMessage(mensajeDeFallo(accion))) }
            }
        }
    }

    private companion object {
        const val LEER_CADA_MS = 15_000L

        /** Vueltas preguntando seguido cómo salió el reparto antes de decir que va lento. */
        const val VUELTAS_SEGUIDAS = 20

        /** Los borradores a medio corregir, por reunión y minuta. Viven mientras la app esté abierta. */
        val borradores = ConcurrentHashMap<String, List<MinutaRules.Propuesta>>()
    }
}
