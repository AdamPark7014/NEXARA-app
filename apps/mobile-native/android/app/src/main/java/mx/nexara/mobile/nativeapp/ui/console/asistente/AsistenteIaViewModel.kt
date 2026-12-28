package mx.nexara.mobile.nativeapp.ui.console.asistente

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
import kotlinx.coroutines.withTimeout
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.AltasDto
import mx.nexara.mobile.nativeapp.data.api.MensajeChatIaDto
import mx.nexara.mobile.nativeapp.data.api.OpcionesAsistenteDto
import mx.nexara.mobile.nativeapp.data.api.PersonaAsignableDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoOpcionDto
import mx.nexara.mobile.nativeapp.data.api.ReferenciaDto
import mx.nexara.mobile.nativeapp.data.api.SucursalOpcionDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.AsistenteIaRepository
import mx.nexara.mobile.nativeapp.data.deshacer.Deshacer
import mx.nexara.mobile.nativeapp.ui.console.activities.CatalogoTiposDto
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityKinds
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import retrofit2.HttpException

/** En qué punto está la hoja. Las fases se excluyen: nunca dos a la vez. */
enum class FaseAsistente { VERIFICANDO, REPOSO, GRABANDO, TRANSCRIBIENDO, PENSANDO, PROPUESTAS, NO_DISPONIBLE }

data class AsistenteUiState(
    val fase: FaseAsistente = FaseAsistente.VERIFICANDO,
    val texto: String = "",
    /** Manos libres: la grabación sigue sin tener el dedo encima. */
    val bloqueado: Boolean = false,
    val ondas: List<Float> = List(AsistenteIaRules.BARRAS_ONDA) { 0.06f },
    val msGrabados: Long = 0L,
    val propuestas: List<AsistenteIaRules.Propuesta> = emptyList(),
    val aclaracion: String? = null,
    val personas: List<PersonaAsignableDto> = emptyList(),
    val clientes: List<ReferenciaDto> = emptyList(),
    val proyectos: List<ProyectoOpcionDto> = emptyList(),
    val sucursales: List<SucursalOpcionDto> = emptyList(),
    /** Qué tipos recibe cada persona, según la API; null con una API anterior. */
    val recibe: Map<String, List<String>>? = null,
    /** Si puede crear clientes y proyectos, y a quién se los pide; null con una API anterior. */
    val altas: AltasDto? = null,
    /** Los tipos por área, para cambiar por otro de la misma. */
    val catalogo: CatalogoTiposDto? = null,
    /** Lo que ya se dijo y se preguntó en este pedido, en orden. */
    val conversacion: List<MensajeChatIaDto> = emptyList(),
    /** Lo que la API preguntó en su última respuesta. */
    val preguntas: List<AsistenteIaRules.Pregunta> = emptyList(),
    /** Las opcionales que la persona se saltó ([ModulosIaRules.clave]): no se le repiten en este pedido. */
    val omitidas: Set<String> = emptySet(),
    /** La API contesta por chat: la caja sirve para responder y corregir. false = API anterior (se responde en la tarjeta). */
    val conChat: Boolean = false,
    val falla: AsistenteIaRules.Falla? = null,
    val mensajeFalla: String? = null,
    /** Mensaje de la API cuando la IA no está (se enseña tal cual). */
    val mensajeNoDisponible: String? = null,
    val microfonoNegado: Boolean = false,
    /** Quedó un audio que no pasó por la señal: se puede mandar otra vez. */
    val audioPendiente: Boolean = false,
    val creadas: Int = 0,
    /** Autoasignación con IA (3.17): todo sale a nombre de quien escribe y se crea como actividad propia. */
    val paraMi: Boolean = false,
    /** Quien escribe, según la API: también se puede asignar lo suyo. */
    val yo: PersonaAsignableDto? = null,
) {
    val hayCreacionEnCurso: Boolean get() = propuestas.any { it.creacion is AsistenteIaRules.Creacion.Creando }
    val todasCreadas: Boolean get() = propuestas.isNotEmpty() && propuestas.all { it.yaCreada }

    /** Ya hay propuestas y lo que se escriba las completa o corrige. */
    val respondiendo: Boolean get() = conChat && propuestas.isNotEmpty()

    /** A dónde se vuelve al terminar de grabar, de pensar o al fallar: las tarjetas no se pierden. */
    val faseQuieta: FaseAsistente get() = if (propuestas.isEmpty()) FaseAsistente.REPOSO else FaseAsistente.PROPUESTAS
}

/** Lo que la hoja necesita del ViewModel: la interfaz permite pintarla en la JVM con datos de ejemplo. */
interface AsistenteControl {
    fun escribir(texto: String)
    fun interpretar()
    fun empezarAGrabar(bloqueado: Boolean)
    fun bloquearGrabacion()
    fun terminarDeGrabar()
    fun cancelarGrabacion()
    fun microfonoNegado()
    fun microfonoPermitido()
    fun reintentarAudio() {}
    fun volverAEscribir()
    fun editar(indice: Int, cambio: (AsistenteIaRules.Propuesta) -> AsistenteIaRules.Propuesta)
    fun elegirPersona(indice: Int, persona: PersonaAsignableDto)
    fun elegirCliente(indice: Int, cliente: ReferenciaDto?)
    fun crear(indice: Int)
    /** Responde la duda de una propuesta: se reinterpreta solo esa, con la respuesta. */
    fun aclarar(indice: Int, respuesta: String) {}
    fun permitidosPara(p: AsistenteIaRules.Propuesta): List<String>?
    /** Los tipos que puede crear quien asigna; null = sin filtro. */
    fun tiposQueCrea(): List<String>? = null
    fun elegirProyecto(indice: Int, proyecto: ProyectoOpcionDto?) {}
    /** Una sucursal registrada o, con [sucursal] null, el lugar escrito (vacío = sin lugar). */
    fun elegirLugar(indice: Int, sucursal: SucursalOpcionDto?, escrito: String? = null) {}
    /** Contestó las preguntas de la IA; [texto] vacío = se saltó todo lo opcional. */
    fun contestar(texto: String, omitidas: List<String>) {}
    /** Borra el pedido y sus propuestas sin crear para empezar otro. */
    fun nuevoPedido() {}
    /** Crea las que ya están listas; las que les falta algo se quedan. */
    fun crearListas() {}
}

/**
 * «Asignar con IA y por voz»: dictar o escribir → transcribir → interpretar → propuestas editables → crear
 * con `POST activities` (permisos de siempre). Todo pasa por NUESTRA API; nunca por Anthropic.
 */
class AsistenteIaViewModel(app: Application) : AndroidViewModel(app), AsistenteControl {
    private val repo = AsistenteIaRepository(app.applicationContext)
    private val actividades by lazy { mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository(app.applicationContext) }
    private val grabador = GrabadorVoz(app.applicationContext)
    private val sesion = AuthRepository(app.applicationContext).loadSession()

    private val _state = MutableStateFlow(AsistenteUiState())
    val state: StateFlow<AsistenteUiState> = _state

    private var jobOndas: Job? = null
    private var jobInterpretar: Job? = null

    /** «Escribe el atajo»: la persona elegida; todo lo que se interprete sale a su nombre. Null en «Asignar con IA y por voz». */
    private var personaFija: PersonaAsignableDto? = null

    /** Cada vez que se abre la hoja: estado limpio y se pregunta si la cuenta puede usarla. */
    fun abrir(textoInicial: String = "") {
        jobInterpretar?.cancel()
        detenerOndas()
        grabador.cancelar()
        personaFija = null
        _state.value = AsistenteUiState(texto = textoInicial)
        viewModelScope.launch {
            val estado = runCatching { repo.estado() }.getOrNull()
            val modo = AsistenteIaRules.modo(estado)
            when {
                estado == null -> _state.update { it.copy(fase = FaseAsistente.REPOSO) } // sin señal: se deja intentar
                modo == AsistenteIaRules.Modo.PROPIO -> _state.update { it.copy(fase = FaseAsistente.REPOSO, paraMi = true) }
                modo == null -> _state.update {
                    it.copy(fase = FaseAsistente.NO_DISPONIBLE, mensajeNoDisponible = estado.mensaje)
                }
                else -> _state.update { it.copy(fase = FaseAsistente.REPOSO) }
            }
            if (textoInicial.isNotBlank() && (estado == null || modo != null)) interpretar()
            // Quien solo se autoasigna no reparte: no se pide la lista de personas (la API dice quién es en `yo`).
            if (modo != AsistenteIaRules.Modo.PROPIO) {
                runCatching { repo.personas() }.onSuccess { lista -> _state.update { it.copy(personas = AsistenteIaRules.conQuienEscribe(lista.filter { p -> p.nombre.isNotBlank() }, it.yo)) } }
            }
        }
    }

    fun cerrar() {
        tirarAudio()
        jobInterpretar?.cancel()
        detenerOndas()
        grabador.cancelar()
    }

    override fun escribir(texto: String) = _state.update { it.copy(texto = texto.take(2000), falla = null, mensajeFalla = null) }

    // ── Voz ─────────────────────────────────────────────────────────────────

    override fun microfonoNegado() = _state.update {
        it.copy(microfonoNegado = true, falla = AsistenteIaRules.Falla.SIN_MICROFONO, mensajeFalla = AsistenteIaRules.mensaje(AsistenteIaRules.Falla.SIN_MICROFONO))
    }

    override fun microfonoPermitido() = _state.update { it.copy(microfonoNegado = false, falla = null, mensajeFalla = null) }

    override fun empezarAGrabar(bloqueado: Boolean) {
        val s = _state.value
        if (s.fase != FaseAsistente.REPOSO && !(s.fase == FaseAsistente.PROPUESTAS && s.respondiendo)) return
        val ok = grabador.iniciar(alLlegarAlTope = { terminarDeGrabar() })
        tirarAudio()
        if (!ok) {
            _state.update { it.copy(falla = AsistenteIaRules.Falla.GRABACION, mensajeFalla = AsistenteIaRules.mensaje(AsistenteIaRules.Falla.GRABACION)) }
            return
        }
        _state.update {
            it.copy(fase = FaseAsistente.GRABANDO, bloqueado = bloqueado, msGrabados = 0, falla = null, mensajeFalla = null,
                ondas = List(AsistenteIaRules.BARRAS_ONDA) { 0.06f })
        }
        jobOndas?.cancel()
        jobOndas = viewModelScope.launch {
            while (true) {
                delay(80)
                val nivel = AsistenteIaRules.nivelDeOnda(grabador.amplitud())
                _state.update { s -> s.copy(ondas = (s.ondas.drop(1) + nivel), msGrabados = grabador.transcurridoMs()) }
            }
        }
    }

    /** El dedo pasó el umbral hacia arriba: la grabación sigue sola. */
    override fun bloquearGrabacion() = _state.update { if (it.fase == FaseAsistente.GRABANDO) it.copy(bloqueado = true) else it }

    /** Soltó (o tocó «Terminar» en manos libres): se sube y se transcribe. */
    override fun terminarDeGrabar() {
        if (_state.value.fase != FaseAsistente.GRABANDO) return
        val ms = grabador.transcurridoMs()
        detenerOndas()
        val archivo = grabador.detener()
        if (archivo == null || !AsistenteIaRules.grabacionUtil(ms)) {
            archivo?.delete()
            _state.update { it.copy(fase = it.faseQuieta, bloqueado = false) }
            return
        }
        transcribir(archivo)
    }

    private var audio: java.io.File? = null

    /** El audio que no pasó por la señal, otra vez y sin volver a hablar. */
    override fun reintentarAudio() {
        val archivo = audio ?: return
        val s = _state.value
        if (s.fase != s.faseQuieta) return
        transcribir(archivo)
    }

    private fun tirarAudio() {
        audio?.delete()
        audio = null
        _state.update { it.copy(audioPendiente = false) }
    }

    private fun transcribir(archivo: java.io.File) {
        audio = null
        _state.update { it.copy(fase = FaseAsistente.TRANSCRIBIENDO, bloqueado = false, falla = null, mensajeFalla = null, audioPendiente = false) }
        viewModelScope.launch {
            try {
                val dictado = repo.transcribir(archivo)
                _state.update {
                    // Al responder, cada cosa va en su renglón (así no se pega con una opción ya tocada).
                    val total = if (it.respondiendo) listOf(it.texto.trim(), dictado.trim()).filter { t -> t.isNotEmpty() }.joinToString("\n") else AsistenteIaRules.unirDictado(it.texto, dictado)
                    it.copy(fase = it.faseQuieta, texto = total)
                }
                if (dictado.isBlank()) {
                    _state.update { it.copy(falla = AsistenteIaRules.Falla.OTRA, mensajeFalla = "No se entendió el audio. Habla más cerca o escribe el encargo.") }
                } else {
                    interpretar()
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                val (falla, msg) = clasificar(e)
                audio = archivo.takeIf { it.exists() }
                _state.update { it.copy(fase = it.faseQuieta, falla = falla, mensajeFalla = msg, audioPendiente = audio != null) }
            }
        }
    }

    /** Deslizó a un lado o tocó «Cancelar»: se tira el audio. */
    override fun cancelarGrabacion() {
        detenerOndas()
        grabador.cancelar()
        _state.update { it.copy(fase = it.faseQuieta, bloqueado = false) }
    }

    private fun detenerOndas() {
        jobOndas?.cancel()
        jobOndas = null
    }

    // ── Interpretar ─────────────────────────────────────────────────────────

    /**
     * «Escribe el atajo» (20-12-2026): interpreta lo escrito para esa persona (`Que <nombre>: <texto>`, como la web) y deja
     * cada propuesta a su nombre. No crea nada: crear sigue siendo [crear], con el toque de «Aplicar».
     */
    fun interpretarPara(persona: PersonaAsignableDto, texto: String) {
        val frase = AtajoIaRules.textoParaPersona(persona.nombre, texto) ?: return
        // Con la hora de entrada que ya trajo `users/assignable`, si esa lista ya llegó.
        personaFija = _state.value.personas.firstOrNull { it.id == persona.id } ?: persona
        // Siempre es un pedido nuevo: no contesta ni corrige el anterior.
        _state.update { it.sinPedido().copy(texto = frase) }
        interpretar()
    }

    /**
     * Un pedido nuevo o, si ya hay propuestas, la respuesta o corrección: se manda con todo lo dicho antes y las tarjetas se
     * cambian por las que regresan ([AsistenteIaRules.reemplazar]). Si falla, las tarjetas y el texto se quedan como estaban.
     */
    override fun interpretar() {
        val antes = _state.value
        if (antes.fase == FaseAsistente.PENSANDO || antes.hayCreacionEnCurso) return
        val responde = antes.respondiendo
        val texto = AsistenteIaRules.textoParaMandar(antes.texto, responde) ?: return
        val previa = if (responde) antes.conversacion else emptyList()
        _state.update { it.copy(fase = FaseAsistente.PENSANDO, falla = null, mensajeFalla = null) }
        jobInterpretar?.cancel()
        jobInterpretar = viewModelScope.launch {
            try {
                val r = withTimeout(ESPERA_TOTAL_MS) { repo.interpretar(texto, AsistenteIaRules.conversacionParaApi(previa)) }
                val fija = personaFija
                val conChat = r.preguntas != null
                val preguntas = AsistenteIaRules.aPreguntas(r.preguntas)
                val nuevas = AsistenteIaRules.aPropuestas(r.propuestas, preguntas)
                    .map { p -> if (fija != null) AtajoIaRules.conPersona(p, fija) else p }
                if (nuevas.isEmpty()) {
                    _state.update {
                        it.copy(
                            fase = it.faseQuieta,
                            falla = AsistenteIaRules.Falla.OTRA,
                            mensajeFalla = r.aclaracion?.takeIf { a -> a.isNotBlank() } ?: "No entendí qué actividad asignar. Dime a quién, qué y cuándo.",
                        )
                    }
                    return@launch
                }
                _state.update {
                    it.copy(
                        personas = when {
                            it.paraMi -> listOfNotNull(r.yo)
                            // Para crear hace falta su correo y su hora de entrada: la persona elegida siempre está en la lista.
                            fija != null && it.personas.none { p -> p.id == fija.id } -> it.personas + fija
                            // Quien reparte también se asigna lo suyo («yo voy a…»): la API dice quién es.
                            else -> AsistenteIaRules.conQuienEscribe(it.personas, r.yo)
                        },
                        yo = r.yo ?: it.yo,
                        fase = FaseAsistente.PROPUESTAS,
                        propuestas = if (responde) AsistenteIaRules.reemplazar(it.propuestas, nuevas) else nuevas,
                        preguntas = preguntas,
                        conChat = conChat,
                        conversacion = AsistenteIaRules.conversacionTras(previa, texto, r.mensaje, preguntas),
                        // Lo dicho ya se lee arriba y la caja queda libre para contestar. Con una API anterior se queda, para corregirlo.
                        texto = if (conChat) "" else it.texto,
                        aclaracion = r.aclaracion?.takeIf { a -> a.isNotBlank() },
                        falla = null,
                        mensajeFalla = null,
                        altas = r.altas,
                    ).conOpciones(r.opciones)
                }
                if (_state.value.catalogo == null && nuevas.any { it.unico != null }) {
                    runCatching { actividades.tiposActividad() }.onSuccess { c -> _state.update { it.copy(catalogo = c) } }
                }
            } catch (e: kotlinx.coroutines.TimeoutCancellationException) {
                // Va antes que CancellationException: el tiempo agotado también es una cancelación y dejaba la hoja «Pensando…».
                _state.update { it.copy(fase = it.faseQuieta, falla = AsistenteIaRules.Falla.TARDO, mensajeFalla = AsistenteIaRules.mensaje(AsistenteIaRules.Falla.TARDO)) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                val (falla, msg) = clasificar(e)
                if (falla == AsistenteIaRules.Falla.SIN_IA && _state.value.propuestas.isEmpty()) {
                    _state.update { it.copy(fase = FaseAsistente.NO_DISPONIBLE, mensajeNoDisponible = msg) }
                } else {
                    _state.update { it.copy(fase = it.faseQuieta, falla = falla, mensajeFalla = msg) }
                }
            }
        }
    }

    /** Las listas de la tarjeta; si una respuesta no las trae, se quedan las que había. */
    private fun AsistenteUiState.conOpciones(o: OpcionesAsistenteDto?): AsistenteUiState = copy(
        clientes = o?.clientes ?: clientes,
        proyectos = o?.proyectos ?: proyectos,
        sucursales = o?.sucursales ?: sucursales,
        recibe = o?.recibe ?: recibe,
    )

    private fun AsistenteUiState.sinPedido(): AsistenteUiState = copy(
        propuestas = emptyList(), preguntas = emptyList(), omitidas = emptySet(), conversacion = emptyList(), conChat = false,
        aclaracion = null, falla = null, mensajeFalla = null,
    )

    override fun contestar(texto: String, omitidas: List<String>) {
        val s = _state.value
        if (s.fase != FaseAsistente.PROPUESTAS || s.hayCreacionEnCurso) return
        _state.update { it.copy(omitidas = it.omitidas + omitidas) }
        if (texto.isBlank()) return
        // Lo que ya había escrito en la caja se va junto. Si falla, el texto se queda ahí y reintentar no lo repite.
        escribir(ModulosIaRules.conLoEscrito(s.texto, texto))
        interpretar()
    }

    override fun nuevoPedido() {
        if (_state.value.hayCreacionEnCurso) return
        jobInterpretar?.cancel()
        _state.update { it.sinPedido().copy(fase = FaseAsistente.REPOSO, texto = "") }
    }

    // ── Responder la duda de una propuesta ─────────────────────────────────

    override fun aclarar(indice: Int, respuesta: String) {
        val p = _state.value.propuestas.firstOrNull { it.indice == indice } ?: return
        if (respuesta.isBlank() || p.aclarando || p.yaCreada) return
        val texto = AsistenteIaRules.textoAclarado(p, respuesta, _state.value.paraMi)
        editar(indice) { it.copy(aclarando = true, falloAclaracion = null) }
        viewModelScope.launch {
            try {
                val r = withTimeout(ESPERA_TOTAL_MS) { repo.interpretar(texto) }
                val nuevas = r.propuestas.orEmpty()
                if (nuevas.isEmpty()) {
                    editar(indice) { it.copy(aclarando = false, falloAclaracion = r.aclaracion ?: "Sigo sin entender de qué es. Escríbelo con otras palabras.") }
                    return@launch
                }
                _state.update { s ->
                    var siguiente = (s.propuestas.maxOfOrNull { it.indice } ?: indice) + 1
                    val extra = nuevas.drop(1).map { dto -> AsistenteIaRules.aPropuesta(dto, siguiente++) }
                    s.copy(
                        propuestas = s.propuestas.map { if (it.indice == indice) AsistenteIaRules.aPropuesta(nuevas.first(), indice) else it } + extra,
                        clientes = (s.clientes + r.opciones?.clientes.orEmpty()).distinctBy { it.id },
                        proyectos = (s.proyectos + r.opciones?.proyectos.orEmpty()).distinctBy { it.id },
                    )
                }
            } catch (e: kotlinx.coroutines.TimeoutCancellationException) {
                // Va antes que CancellationException: el tiempo agotado también es una cancelación.
                editar(indice) { it.copy(aclarando = false, falloAclaracion = AsistenteIaRules.mensaje(AsistenteIaRules.Falla.TARDO)) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                editar(indice) { it.copy(aclarando = false, falloAclaracion = clasificar(e).second) }
            }
        }
    }

    private fun clasificar(e: Exception): Pair<AsistenteIaRules.Falla, String> = when {
        e is HttpException && (e.code() == 403 || e.code() == 503) ->
            AsistenteIaRules.Falla.SIN_IA to AsistenteIaRules.mensaje(AsistenteIaRules.Falla.SIN_IA, e.toUserMessage(""))
        e is java.io.IOException && (e is java.net.SocketTimeoutException) ->
            AsistenteIaRules.Falla.TARDO to AsistenteIaRules.mensaje(AsistenteIaRules.Falla.TARDO)
        e is java.io.IOException -> AsistenteIaRules.Falla.SIN_CONEXION to AsistenteIaRules.mensaje(AsistenteIaRules.Falla.SIN_CONEXION)
        else -> AsistenteIaRules.Falla.OTRA to AsistenteIaRules.mensaje(AsistenteIaRules.Falla.OTRA, e.toUserMessage(""))
    }

    override fun volverAEscribir() = _state.update { it.sinPedido().copy(fase = FaseAsistente.REPOSO) }

    // ── Editar una propuesta ────────────────────────────────────────────────

    override fun editar(indice: Int, cambio: (AsistenteIaRules.Propuesta) -> AsistenteIaRules.Propuesta) = _state.update { s ->
        s.copy(propuestas = s.propuestas.map { if (it.indice == indice && !it.yaCreada) cambio(it) else it })
    }

    override fun elegirPersona(indice: Int, persona: PersonaAsignableDto) = editar(indice) {
        it.copy(responsableId = persona.id, responsableNombre = persona.nombre, textoResponsable = null,
            hora = if (it.horaDicha) it.hora else null)
    }

    override fun elegirCliente(indice: Int, cliente: ReferenciaDto?) = editar(indice) { AsistenteIaRules.conCliente(it, cliente) }

    override fun elegirProyecto(indice: Int, proyecto: ProyectoOpcionDto?) {
        val clientes = _state.value.clientes
        editar(indice) { AsistenteIaRules.conProyectoElegido(it, proyecto, clientes) }
    }

    override fun elegirLugar(indice: Int, sucursal: SucursalOpcionDto?, escrito: String?) {
        val clientes = _state.value.clientes
        editar(indice) { AsistenteIaRules.conLugar(it, sucursal, escrito, clientes) }
    }

    // ── Crear ───────────────────────────────────────────────────────────────

    /** Los tipos que puede recibir: los manda la API; con una API anterior, el mismo filtro del formulario normal. */
    override fun permitidosPara(p: AsistenteIaRules.Propuesta): List<String>? {
        // En la autoasignación los tipos los decide la API (`tiposParaMi`): la app no filtra.
        val s = _state.value
        if (s.paraMi) return null
        return AsistenteIaRules.tiposQueRecibe(s.recibe, p.responsableId) {
            val destino = s.personas.firstOrNull { it.id == p.responsableId }?.email
            sesion?.let { u -> AsistenteIaRules.tiposPermitidos(u.email, destino, u.roleKey, u.isSuperAdmin) }
        }
    }

    override fun tiposQueCrea(): List<String>? =
        if (_state.value.paraMi) null else sesion?.let { CoreActivityKinds.kindsForCreator(it.roleKey, it.email, it.isSuperAdmin) }

    override fun crearListas() {
        val s = _state.value
        AsistenteIaRules.resumenCrear(s.propuestas, ::permitidosPara, s.paraMi, s.proyectos, s.altas).listas.forEach { crear(it) }
    }

    override fun crear(indice: Int) {
        val p = _state.value.propuestas.firstOrNull { it.indice == indice } ?: return
        if (p.creacion is AsistenteIaRules.Creacion.Creando || p.yaCreada) return
        // Mientras la IA corrige el pedido esta tarjeta puede cambiar: no se crea la versión vieja.
        if (_state.value.fase == FaseAsistente.PENSANDO) return
        val paraMi = _state.value.paraMi
        if (AsistenteIaRules.bloqueos(p, permitidosPara(p), paraMi, altas = _state.value.altas).isNotEmpty()) return
        cambiarCreacion(indice, AsistenteIaRules.Creacion.Creando)
        viewModelScope.launch {
            try {
                val entrada = _state.value.personas.firstOrNull { it.id == p.responsableId }?.horaEntrada
                val payload = AsistenteIaRules.payloadFinal(p, entrada)
                if (AsistenteIaRules.solicitud(p, _state.value.altas) != null) {
                    val yo = _state.value.yo?.id
                    val cuerpo = if (payload["responsableId"] == null && yo != null) payload + ("responsableId" to yo) else payload
                    val destino = _state.value.personas.firstOrNull { it.id == p.responsableId && it.id != yo }?.email
                    val mensaje = repo.solicitarAlta(cuerpo, if (paraMi) emptyMap() else AsistenteIaRules.extrasDeSolicitud(p, cuerpo, destino))
                    cambiarCreacion(indice, AsistenteIaRules.Creacion.Solicitada(mensaje))
                    return@launch
                }
                val id = if (paraMi) repo.crearMia(payload) else repo.crear(payload)
                cambiarCreacion(indice, if (id != null) AsistenteIaRules.Creacion.Creada(id) else AsistenteIaRules.Creacion.EnCola)
                _state.update { it.copy(creadas = it.creadas + 1) }
                // Como la web: los puntos de foto y las herramientas que propuso la IA quedan en la OT.
                if (id != null && !paraMi) {
                    val avisos = mutableListOf<String>()
                    if (p.camposEvidencia.isNotEmpty()) {
                        try {
                            actividades.definirCamposEvidencia(id, p.camposEvidencia.map { it.nombre to it.momentos })
                        } catch (e: CancellationException) { throw e } catch (e: Exception) {
                            avisos += "no se guardaron los puntos de foto"
                        }
                    }
                    if (p.herramientasRef.isNotEmpty()) {
                        try {
                            val kit = (listOfNotNull(p.responsableId) + p.ayudantesRef.map { it.id }).filter { it > 0 }.distinct()
                            actividades.definirHerramientas(id, p.herramientasRef.map { it.descripcion to it.cantidad }, kit)
                        } catch (e: CancellationException) { throw e } catch (e: Exception) {
                            avisos += "no se guardaron las herramientas"
                        }
                    }
                    if (avisos.isNotEmpty()) _state.update { s ->
                        s.copy(propuestas = s.propuestas.map {
                            if (it.indice == indice) it.copy(avisoPosterior = "Se creó, pero ${avisos.joinToString(" ni ")}. Agrégalo desde la actividad.") else it
                        })
                    }
                }
                // Equipo: LEAD con el tiempo estimado y los ayudantes, como «Asignar actividad» y la web.
                if (id != null && !paraMi) {
                    // Lo propio se hace en persona: sin las reglas de despacho de cuando se la asigna otro.
                    val destinoEmail = _state.value.personas.firstOrNull { it.id == p.responsableId && it.id != _state.value.yo?.id }?.email
                    for (paso in AsistenteIaRules.pasosEquipo(p, payload, destinoEmail)) {
                        try {
                            actividades.addTeamMember(id, paso.userId, paso.rol, paso.indicaciones, paso.horasPlan)
                        } catch (e: CancellationException) {
                            throw e
                        } catch (e: Exception) {
                            _state.update { s ->
                                s.copy(propuestas = s.propuestas.map {
                                    if (it.indice == indice) it.copy(avisoPosterior = "Se creó, pero no se guardó el equipo: ${e.toUserMessage("sin conexión")}. Ponlo desde la actividad.") else it
                                })
                            }
                            break
                        }
                    }
                }
                // Área Comercial: se liga a su cliente final (el alta no acepta `clienteFinalId`), como en la web.
                val comercial = AsistenteIaRules.ligaComercial(p)
                if (id != null && comercial != null) {
                    try {
                        actividades.ligar(id, mx.nexara.mobile.nativeapp.data.api.LigarPedidoDto(destino = "COMERCIAL", clienteFinalId = comercial))
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        _state.update { s ->
                            s.copy(propuestas = s.propuestas.map {
                                if (it.indice == indice) it.copy(avisoPosterior = "Se creó, pero no quedó en Comercial · «${p.clienteComercial?.nombre}». Lígala desde su detalle.") else it
                            })
                        }
                    }
                }
                // «Deshacer» de 5 s, el mismo de la asignación normal (la API decide si todavía se puede).
                if (id != null) {
                    Deshacer.ofrecer(
                        mensaje = if (paraMi) "Actividad creada para ti" else "Actividad asignada",
                        tipo = Deshacer.TIPO_ACTIVIDAD,
                        ids = listOf(id),
                        detalle = AsistenteIaRules.textoCuando(p.dia, p.hora, NxFormat.hoyMexico()) + (p.responsableNombre?.let { " · $it" } ?: ""),
                    )
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                cambiarCreacion(indice, AsistenteIaRules.Creacion.Fallo(e.toUserMessage("No se pudo crear la actividad")))
            }
        }
    }

    private fun cambiarCreacion(indice: Int, c: AsistenteIaRules.Creacion) = _state.update { s ->
        s.copy(propuestas = s.propuestas.map { if (it.indice == indice) it.copy(creacion = c) else it })
    }

    override fun onCleared() {
        detenerOndas()
        grabador.cancelar()
        audio?.delete()
        super.onCleared()
    }

    @Suppress("unused")
    private fun hoy(): LocalDate = NxFormat.hoyMexico()

    private companion object {
        /** La API corta a ~10 s con un reintento; la web espera 25 s. */
        const val ESPERA_TOTAL_MS = 40_000L
    }
}
