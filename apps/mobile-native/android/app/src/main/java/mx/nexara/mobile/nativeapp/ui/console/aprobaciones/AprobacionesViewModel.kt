package mx.nexara.mobile.nativeapp.ui.console.aprobaciones

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.AprobarLoteRequest
import mx.nexara.mobile.nativeapp.data.api.isForbidden
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.AprobacionesRepository
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.data.console.GastosRepository
import mx.nexara.mobile.nativeapp.data.offline.NetworkMonitor
import mx.nexara.mobile.nativeapp.data.viaticos.ViaticosRepository
import mx.nexara.mobile.nativeapp.ui.console.gastos.GastosRules
import retrofit2.HttpException

/**
 * El estado de la bandeja.
 *
 * `cargando`, `error` y «no hay filas» los resuelve `nxEstadoPantalla` al
 * pintar, así que por construcción no pueden coincidir. Lo demás son avisos
 * **sobre lo que ya se ve**, no estados de pantalla: la cinta de «esto es de
 * hace un momento» y el resultado de la última decisión.
 */
data class AprobacionesUiState(
    val cargando: Boolean = true,
    val refrescando: Boolean = false,
    /** Primera carga fallida: no hay nada que enseñar. */
    val error: String? = null,
    val filas: List<AprobacionesRules.Pendiente> = emptyList(),
    /** Refresco fallido con la bandeja vieja todavía en pantalla. */
    val avisoRefresco: String? = null,
    /** La aprobación cuya decisión va en camino. Bloquea los botones de todas. */
    val decidiendo: Long? = null,
    /** El servidor NO aceptó la decisión, y dice por qué. */
    val errorDecision: String? = null,
    /** El servidor confirmó, y dice exactamente qué hizo. */
    val avisoDecision: String? = null,
    /** Evidencias en espera: lo que más le llega a dirección y a los encargados. */
    val evidencias: BandejaRules.Evidencias = BandejaRules.Evidencias(),
    /** Viáticos del equipo por autorizar; abren su pantalla. */
    val viaticos: Int = 0,
    /** Gastos por autorizar; abren su pantalla. */
    val gastos: Int = 0,
    /** Va en camino un lote. Bloquea también las decisiones sueltas. */
    val aprobandoLote: Boolean = false,
    /** «Lo que me toca decidir» (`me/decisiones`): todo lo que se aprueba menos firmas y evidencias, que tienen su sección. */
    val decisiones: List<DecisionesRules.Grupo> = emptyList(),
    /** Se pudo leer `me/decisiones`. Con una API vieja (404) o sin permiso (403) es `false` y no hay error: solo no hay grupos. */
    val decisionesDisponibles: Boolean = false,
    /** `me/decisiones` falló (red, servidor) mientras lo demás sí cargó: se dice en su sección, con Reintentar. */
    val errorDecisiones: String? = null,
    /** La `llave` del elemento cuya decisión va en camino. Bloquea los botones de todos (doble toque). */
    val decidiendoElemento: String? = null,
    /** El servidor confirmó una decisión de «Lo que me toca decidir»: la pantalla lo dice en un snackbar y lo limpia. */
    val avisoElemento: String? = null,
    /** «No cumplidas por reprogramar» (plan a 10, ola 2): vacía si no hay o la API es vieja. */
    val noCumplidas: List<NoCumplidasRules.Item> = emptyList(),
    val errorNoCumplidas: String? = null,
    val elegidasNoCumplidas: Set<Long> = emptySet(),
    val reprogramandoLote: Boolean = false,
    /** El servidor no aceptó el lote entero (red, motivo): se lee en la hoja, que sigue abierta. */
    val errorLote: String? = null,
    /** Lo que hizo el lote (cuántas y cuáles no). La pantalla lo dice en un snackbar y lo limpia. */
    val avisoLote: String? = null,
)

/**
 * Aprobaciones: cargar la bandeja y decidir.
 *
 * Dos reglas gobiernan este ViewModel, y las dos salen del mismo sitio —que
 * aquí se firma de verdad:
 *
 * 1. **Una decisión a la vez.** Mientras una viaja, los botones de toda la
 *    lista quedan bloqueados. Con dos en vuelo, la recarga de la primera
 *    reordena la lista bajo el dedo que iba a pulsar la segunda.
 * 2. **La fila sale cuando el servidor confirma, no cuando se pulsa.** Un
 *    borrado optimista aquí es peligroso: si otro director con el mismo rol ya
 *    decidió ese paso, el servidor contesta 400 y la aprobación sigue viva —
 *    pero habría desaparecido de la pantalla, y quien la pulsó se quedaría
 *    creyendo que firmó algo que no firmó.
 *
 * Y pase lo que pase, éxito o rechazo, se recarga contra el servidor: si algo
 * cambió mientras tanto, la lista no se queda mintiendo.
 */
class AprobacionesViewModel(app: Application) : AndroidViewModel(app) {

    private val repo = AprobacionesRepository(app.applicationContext)
    private val actividades = CoreActivitiesRepository(app.applicationContext)
    private val viaticosRepo = ViaticosRepository(app.applicationContext)
    private val gastosRepo = GastosRepository(app.applicationContext)

    private val _state = MutableStateFlow(AprobacionesUiState())
    val state: StateFlow<AprobacionesUiState> = _state

    private val _filtro = MutableStateFlow(AprobacionesRules.Filtro.TODAS)
    val filtro: StateFlow<AprobacionesRules.Filtro> = _filtro

    private var arrancado = false

    /** La primera carga la dispara la pantalla, y solo una vez. */
    fun arrancar() {
        if (arrancado) return
        arrancado = true
        cargar(refresco = false)
        cargarNoCumplidas()
    }

    fun refrescar() = cargar(refresco = true)

    /** En tableta, lo abierto al lado pudo decidir algo: se vuelve a leer sin la rueda de refrescar. */
    fun releerCallado() = cargar(refresco = true, callado = true)

    /** Lee «No cumplidas por reprogramar» aparte de la bandeja: si falla, solo su sección lo dice. */
    fun cargarNoCumplidas() {
        viewModelScope.launch {
            try {
                val items = NoCumplidasRules.items(repo.noCumplidas())
                _state.update { st ->
                    st.copy(
                        noCumplidas = items,
                        errorNoCumplidas = null,
                        elegidasNoCumplidas = st.elegidasNoCumplidas.filter { id -> items.any { it.id == id } }.toSet(),
                    )
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(errorNoCumplidas = e.toUserMessage("No se pudieron leer las no cumplidas")) }
            }
        }
    }

    fun alternarNoCumplida(id: Long) = _state.update {
        it.copy(elegidasNoCumplidas = if (id in it.elegidasNoCumplidas) it.elegidasNoCumplidas - id else it.elegidasNoCumplidas + id)
    }

    fun alternarTodasNoCumplidas() = _state.update {
        val todas = it.noCumplidas.map { i -> i.id }.toSet()
        it.copy(elegidasNoCumplidas = if (it.elegidasNoCumplidas.containsAll(todas)) emptySet() else todas)
    }

    fun descartarAvisoLote() = _state.update { it.copy(avisoLote = null) }

    fun descartarErrorLote() = _state.update { it.copy(errorLote = null) }

    /** Reprograma las elegidas. Devuelve por el estado: `avisoLote` si el servidor contestó (aunque alguna fallara), `errorLote` si no. */
    fun reprogramarNoCumplidas(motivo: String, onListo: () -> Unit) {
        val st = _state.value
        if (st.reprogramandoLote || st.elegidasNoCumplidas.isEmpty()) return
        if (!NoCumplidasRules.motivoValido(motivo)) {
            _state.update { it.copy(errorLote = "Escribe el motivo (mínimo ${NoCumplidasRules.MINIMO_MOTIVO} letras).") }
            return
        }
        _state.update { it.copy(reprogramandoLote = true, errorLote = null) }
        viewModelScope.launch {
            try {
                val r = repo.reprogramarNoCumplidas(st.elegidasNoCumplidas.toList(), motivo)
                _state.update {
                    it.copy(
                        reprogramandoLote = false,
                        avisoLote = NoCumplidasRules.mensajeResultado(r, it.noCumplidas),
                        elegidasNoCumplidas = NoCumplidasRules.fallidas(r),
                    )
                }
                onListo()
                cargarNoCumplidas()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(reprogramandoLote = false, errorLote = e.toUserMessage("No se pudo reprogramar")) }
            }
        }
    }

    fun reintentar() = cargar(refresco = _state.value.let { it.filas.isNotEmpty() || it.decisiones.isNotEmpty() })

    fun descartarAvisoRefresco() = _state.update { it.copy(avisoRefresco = null) }

    fun descartarAvisoDecision() =
        _state.update { it.copy(avisoDecision = null, errorDecision = null) }

    /** La pantalla ya mostró el snackbar de «Lo que me toca decidir»: no se repite al girar ni al volver. */
    fun limpiarAvisoElemento() = _state.update { it.copy(avisoElemento = null) }

    /**
     * Aprobar o rechazar un elemento de «Lo que me toca decidir» (`DecisionesRules.peticion`): aprobar es un toque, rechazar trae su
     * motivo (mínimo [DecisionesRules.MINIMO_MOTIVO] letras). Las mismas reglas que [decidir]:
     *
     * 1. **Una decisión a la vez** (también frente a las firmas del flujo y al lote): el segundo toque no hace nada.
     * 2. **Solo en línea**: sin señal no se manda ni se encola (`OfflineHttpInterceptor.esDecisionDeBandeja`), se dice.
     * 3. **El elemento sale cuando el servidor confirma**, no cuando se pulsa; y pase lo que pase se recarga.
     */
    fun decidirElemento(elemento: DecisionesRules.Elemento, aprobar: Boolean, motivo: String? = null) {
        val actual = _state.value
        if (actual.decidiendoElemento != null || actual.decidiendo != null || actual.aprobandoLote) return
        if (!elemento.aprobable) return
        if (!NetworkMonitor.isOnline.value) {
            _state.update { it.copy(errorDecision = DecisionesRules.SIN_CONEXION, avisoDecision = null) }
            return
        }
        if (!aprobar && !DecisionesRules.motivoValido(motivo)) {
            _state.update { it.copy(errorDecision = DecisionesRules.MOTIVO_CORTO, avisoDecision = null) }
            return
        }
        _state.update {
            it.copy(decidiendoElemento = elemento.llave, errorDecision = null, avisoDecision = null, avisoElemento = null)
        }
        DecisionesRules.envios.launch {
            try {
                val yaEstaba = repo.decidirElemento(elemento, aprobar, motivo)
                _state.update {
                    it.copy(
                        decidiendoElemento = null,
                        // El servidor confirmó: ahora sí sale de la lista, sin esperar la recarga.
                        decisiones = DecisionesRules.sinElemento(it.decisiones, elemento.llave),
                        avisoElemento = yaEstaba ?: DecisionesRules.mensajeDecidido(elemento, aprobar),
                    )
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update {
                    it.copy(
                        decidiendoElemento = null,
                        errorDecision = e.toUserMessage("No se pudo registrar tu decisión"),
                    )
                }
            }
            // Falle o no, se vuelve a pedir: si otro decidió mientras tanto, esa solicitud tiene que desaparecer.
            cargar(refresco = true)
        }
    }

    /**
     * Alterna el filtro: volver a tocar la celda que ya filtra la quita. Con
     * una sola mano, deshacer un filtro tiene que costar lo mismo que ponerlo.
     */
    fun alternarFiltro(opcion: AprobacionesRules.Filtro) {
        _filtro.value = if (_filtro.value == opcion) AprobacionesRules.Filtro.TODAS else opcion
    }

    fun aprobar(aprobacionId: Long) = decidir(aprobacionId, aprobar = true, motivo = null)

    fun rechazar(aprobacionId: Long, motivo: String) =
        decidir(aprobacionId, aprobar = false, motivo = motivo)

    private fun cargar(refresco: Boolean, callado: Boolean = false) {
        if (!callado) _state.update {
            if (refresco) it.copy(refrescando = true, avisoRefresco = null)
            else it.copy(cargando = true, error = null, avisoRefresco = null)
        }
        viewModelScope.launch {
            try {
                // Las tres fuentes se piden a la vez. A varios mandos el flujo de firmas les contesta 403 y aun así tienen
                // evidencias y decisiones: la bandeja solo falla si no se pudo leer ninguna.
                val (revisiones, firmas, decisiones) = coroutineScope {
                    val r = async { runCatching { actividades.revisionesPendientes() } }
                    val f = async { runCatching { repo.pendientes() } }
                    val d = async { runCatching { repo.decisiones() } }
                    Triple(r.await(), f.await(), d.await())
                }
                // `null` = API vieja (404) o sin permiso (403): sin grupos y sin error.
                val dto = decisiones.getOrNull()
                val decisionesLeidas = decisiones.isSuccess && dto != null
                if (revisiones.isFailure && firmas.isFailure && !decisionesLeidas) {
                    throw firmas.exceptionOrNull() ?: revisiones.exceptionOrNull() ?: decisiones.exceptionOrNull()
                        ?: IllegalStateException("No se pudieron cargar las aprobaciones")
                }
                // Con la API nueva los viáticos que le toca firmar salen en «Lo que me toca decidir», con sus botones. Con una anterior,
                // la fila «Viáticos» sigue; y si la API dice quién firma cada uno, solo cuenta los suyos.
                val viaticos = if (DecisionesRules.cubreViaticos(dto)) {
                    0
                } else {
                    contar(viaticosRepo.administraViaticos()) {
                        val yo = viaticosRepo.miUsuarioId()
                        viaticosRepo.lista().count { v ->
                            yo != null && v.usuarioId != null && v.usuarioId != yo && v.estaPendiente() && v.puedeDecidir?.aprobar != false
                        }
                    }
                }
                // Con la API nueva los gastos por autorizar salen en «Lo que me toca decidir», con su botón: la fila «Gastos»
                // de «Otras aprobaciones» los contaría otra vez. Solo se pide con una API que no trae `me/decisiones`.
                val gastos = if (decisionesLeidas) {
                    0
                } else {
                    contar(gastosRepo.administraGastos()) { gastosRepo.lista().count(GastosRules::puedeAutorizar) }
                }
                val falloDecisiones = decisiones.exceptionOrNull()
                // Si `me/decisiones` falló pero ya había una lista en pantalla, esa se queda (un fallo suelto no la borra).
                val grupos = if (falloDecisiones != null) _state.value.decisiones else DecisionesRules.paraBandeja(DecisionesRules.grupos(dto))
                // Sin permiso (403) o sin la ruta (404) no hay nada que leer. Otro fallo no vacía la lista: se queda la anterior y se avisa.
                val falloFirmas = firmas.exceptionOrNull()?.takeUnless(::nadaQueLeer)
                val falloRevisiones = revisiones.exceptionOrNull()?.takeUnless(::nadaQueLeer)
                val filasNuevas = if (falloFirmas != null) _state.value.filas
                    else AprobacionesRules.ordenadas(DecisionesRules.sinRepetir(firmas.getOrNull().orEmpty(), grupos))
                val evidencias = if (falloRevisiones != null) _state.value.evidencias else BandejaRules.separar(revisiones.getOrNull().orEmpty())
                val falloSuelto = falloFirmas ?: falloRevisiones
                // Si algo falló y no hay NADA más que enseñar, «No hay nada esperándote» sería mentira: error con Reintentar.
                val fallo = falloDecisiones ?: falloSuelto
                if (fallo != null &&
                    !BandejaRules.hayAlgo(filasNuevas.size, evidencias, viaticos, gastos, DecisionesRules.total(grupos))
                ) {
                    throw fallo
                }
                _state.update {
                    it.copy(
                        cargando = false,
                        refrescando = false,
                        filas = filasNuevas,
                        evidencias = evidencias,
                        viaticos = viaticos,
                        gastos = gastos,
                        decisiones = grupos,
                        decisionesDisponibles = decisionesLeidas,
                        // Un fallo suelto no borra lo que ya se veía: se conserva la lista anterior y se avisa en su sección.
                        errorDecisiones = falloDecisiones?.toUserMessage("No se pudo leer lo que te toca decidir"),
                        error = null,
                        avisoRefresco = falloSuelto?.toUserMessage("No se pudo leer todo lo que te toca aprobar"),
                    )
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                // El mensaje del servidor ya viene rescatado del cuerpo por
                // `toUserMessage`: un 403 del guard RBAC dice qué permiso falta.
                val mensaje = e.toUserMessage("No se pudieron cargar las aprobaciones")
                _state.update {
                    if (BandejaRules.hayAlgo(it.filas.size, it.evidencias, it.viaticos, it.gastos, DecisionesRules.total(it.decisiones))) {
                        it.copy(cargando = false, refrescando = false, avisoRefresco = mensaje)
                    } else {
                        it.copy(cargando = false, refrescando = false, error = mensaje)
                    }
                }
            }
        }
    }

    private fun nadaQueLeer(e: Throwable): Boolean = e.isForbidden() || (e as? HttpException)?.code() == 404

    /** Lo de otras pantallas es un extra: si falla, esa fila no sale y la bandeja sigue. */
    private suspend fun contar(aplica: Boolean, cuenta: suspend () -> Int): Int =
        if (aplica) runCatching { cuenta() }.getOrDefault(0) else 0

    /** Aprueba lo que te toca de un jalón; lo que no pasó se queda en la lista, con su motivo por separado. */
    fun aprobarLote(estrellas: Int, nota: String) {
        val estado = _state.value
        if (estado.aprobandoLote || estado.decidiendo != null || estado.decidiendoElemento != null) return
        val items = BandejaRules.loteDe(estado.evidencias)
        if (items.isEmpty() || !BandejaRules.calificacionValida(estrellas) || !BandejaRules.notaValida(nota)) return
        _state.update { it.copy(aprobandoLote = true, errorDecision = null, avisoDecision = null) }
        viewModelScope.launch {
            try {
                val r = actividades.aprobarRevisionesLote(AprobarLoteRequest(items, estrellas, nota.trim()))
                _state.update {
                    it.copy(
                        aprobandoLote = false,
                        avisoDecision = BandejaRules.mensajeLote(r.aprobadas.orEmpty().size, r.fallidas.orEmpty().size),
                    )
                }
            } catch (e: Throwable) {
                _state.update {
                    it.copy(aprobandoLote = false, errorDecision = e.toUserMessage("No se pudieron aprobar"))
                }
            }
            cargar(refresco = true)
        }
    }

    private fun decidir(aprobacionId: Long, aprobar: Boolean, motivo: String?) {
        if (_state.value.decidiendo != null || _state.value.decidiendoElemento != null) return
        if (!aprobar && !AprobacionesRules.motivoValido(motivo)) {
            _state.update { it.copy(errorDecision = "Escribe el motivo del rechazo.") }
            return
        }
        _state.update {
            it.copy(decidiendo = aprobacionId, errorDecision = null, avisoDecision = null)
        }

        viewModelScope.launch {
            try {
                val respuesta = repo.decidir(aprobacionId, aprobar, motivo)
                _state.update {
                    it.copy(
                        decidiendo = null,
                        // Ahora sí: el servidor confirmó, la fila puede irse.
                        // Se quita aquí además de recargar para que el hueco
                        // desaparezca de inmediato y no parpadee la lista.
                        filas = it.filas.filterNot { fila -> fila.aprobacionId == aprobacionId },
                        avisoDecision = AprobacionesRules.mensajeDeDecision(aprobar, respuesta),
                    )
                }
            } catch (e: Throwable) {
                _state.update {
                    it.copy(
                        decidiendo = null,
                        errorDecision = e.toUserMessage("No se pudo registrar tu aprobación"),
                    )
                }
            }
            // Falle o no, la bandeja vuelve a pedirse: si otro decidió mientras
            // tanto, esa fila tiene que desaparecer aunque tu decisión fallara.
            cargar(refresco = true)
        }
    }
}
