package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.CotizacionClienteDto
import mx.nexara.mobile.nativeapp.data.api.PartidaFrecuenteDto
import mx.nexara.mobile.nativeapp.data.api.PartidaPropuestaDto
import mx.nexara.mobile.nativeapp.data.api.RevisorDto
import mx.nexara.mobile.nativeapp.data.api.VistaPreviaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.clients.ClientsRepository
import mx.nexara.mobile.nativeapp.data.console.AsistenteIaRepository
import mx.nexara.mobile.nativeapp.data.console.CotizacionesRepository
import mx.nexara.mobile.nativeapp.ui.console.asistente.AsistenteIaRules
import mx.nexara.mobile.nativeapp.ui.console.asistente.GrabadorVoz
import retrofit2.HttpException
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Borrador
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Cliente
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Partida

/** Todo lo que pinta «Nueva cotización». El borrador vive aquí (sobrevive a girar el teléfono); nada se manda hasta «Guardar». */
data class NuevaCotizacionUiState(
    val borrador: Borrador = Borrador(),
    /** El padrón de clientes; null mientras no se ha pedido. */
    val clientes: List<CotizacionClienteDto>? = null,
    val cargandoClientes: Boolean = false,
    val errorClientes: String? = null,
    /** La sesión puede dar de alta clientes (`GET ventas/clientes/permisos` → `puedeAgregar`); sin saberlo no se ofrece «Nuevo cliente». */
    val puedeCrearCliente: Boolean = false,
    val creandoCliente: Boolean = false,
    val errorCrearCliente: String? = null,
    val consultaPartida: String = "",
    val sugerencias: List<PartidaFrecuenteDto> = emptyList(),
    val buscandoPartidas: Boolean = false,
    val errorPartidas: String? = null,
    /** A quién se le puede pedir revisión; null mientras no se ha pedido. */
    val revisores: List<RevisorDto>? = null,
    val errorRevisores: String? = null,
    val guardando: Boolean = false,
    val error: String? = null,
    /** La cotización ya existe en el servidor (con folio) pero la revisión no salió: se dice y se puede reintentar. */
    val creadaId: Long? = null,
    val creadaFolio: String? = null,
    val errorRevision: String? = null,
    /** Con qué abre una cotización nueva (API v2); los de siempre mientras la API no contesta. */
    val valores: NuevaCotizacionRules.Valores = NuevaCotizacionRules.Valores.RESPALDO,
    /** Los totales que calculó el servidor para las partidas de ahora (`cotizaciones/vista-previa`); null sin partidas o antes de la primera respuesta. */
    val totales: VistaPreviaDto? = null,
    /** Se está pidiendo un cálculo nuevo: lo que se ve son los totales de antes, atenuados. */
    val calculando: Boolean = false,
    val errorTotales: String? = null,
    /** Mis actividades de cotización (Adam, 18-12-2026: se cotiza desde la actividad iniciada); null mientras no llegan. */
    val actividades: List<mx.nexara.mobile.nativeapp.data.api.ActividadParaCotizarDto>? = null,
    val errorActividades: String? = null,
    /** Crear o iniciar la actividad no se pudo. Aparte del de la lista: volver a leerla no lo borra. */
    val errorAlEmpezar: String? = null,
    /** La actividad que se está iniciando (o -1 la que se crea). */
    val iniciando: Long? = null,
    /** «Cotizar con IA»: lo que se dicta o escribe, y en qué va. */
    val ia: CotizarIaState = CotizarIaState(),
    /** Las plantillas de la empresa; vacía mientras no llegan o si no hay (entonces no se ofrecen). */
    val plantillas: List<mx.nexara.mobile.nativeapp.data.api.PlantillaCotizacionDto> = emptyList(),
    /** Editar una que ya existe: su detalle y cómo estaba al abrirla. null = es una cotización nueva. */
    val editandoId: Long? = null,
    val detalle: mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto? = null,
    val original: Borrador? = null,
    val errorEdicion: String? = null,
) {
    val editando: Boolean get() = editandoId != null
    /** Hay algo escrito que se perdería al salir. */
    val hayCambios: Boolean
        get() = ia.texto.isNotBlank() || if (editando) original?.let { EditarCotizacionRules.hayCambios(it, borrador) } == true
        else borrador.cliente != null || borrador.partidas.isNotEmpty() || borrador.plantilla != null || !TextosCotizacionRules.sinTextos(borrador.textos)
    /** Al editar sin haber cambiado nada (ni pedido revisión), guardar no tiene qué hacer. */
    val nadaQueGuardar: Boolean
        get() = editando && borrador.revisorId == null && original?.let { !EditarCotizacionRules.hayCambios(it, borrador) } != false
}

enum class FaseIa { REPOSO, GRABANDO, TRANSCRIBIENDO, PENSANDO }

data class CotizarIaState(
    val texto: String = "",
    val fase: FaseIa = FaseIa.REPOSO,
    val msGrabados: Long = 0L,
    val error: String? = null,
    /** Quedó un audio que no pasó por la señal: se puede mandar otra vez. */
    val audioPendiente: Boolean = false,
    /** No hubo permiso: se ofrece ir a Ajustes. */
    val sinMicrofono: Boolean = false,
    /** Lo que la API avisa de la propuesta («No encontré precio para…»). */
    val avisos: List<String> = emptyList(),
    /** «Ya cotizaste casi lo mismo…» y el id para abrirla. */
    val parecida: String? = null,
    val parecidaId: Long? = null,
    /** El cliente dicho se parece a varios del padrón: cuál es. */
    val confirmarCliente: NuevaCotizacionRules.ClienteIa.Confirmar? = null,
    /** El cliente dicho no está en el padrón: se usa el nombre y se ofrece darlo de alta. */
    val clienteNuevo: String? = null,
    /** «Suele ir con esto»: se ofrece, no entra solo. */
    val complementos: List<PartidaPropuestaDto> = emptyList(),
    /** Cuántas partidas agregó la última propuesta (para el aviso «Se agregaron 4 partidas»). */
    val agregadas: Int = 0,
) {
    val ocupada: Boolean get() = fase != FaseIa.REPOSO
}

class NuevaCotizacionViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = CotizacionesRepository(app.applicationContext)
    private val clientesRepo = ClientsRepository(app.applicationContext)
    private val actividadesRepo = mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository(app.applicationContext)
    private val asistenteRepo = mx.nexara.mobile.nativeapp.data.console.AsistenteIaRepository(app.applicationContext)
    private val grabador = GrabadorVoz(app.applicationContext)
    private var jobIa: Job? = null
    /** La sala desde la que se empezó; null = la sección de quien cotiza, que pone el servidor. */
    private var areaDeOrigen: CotizacionesRules.Area? = null
    private var jobReloj: Job? = null

    private val _state = MutableStateFlow(NuevaCotizacionUiState())
    val state: StateFlow<NuevaCotizacionUiState> = _state

    private var busqueda: Job? = null
    private var calculo: Job? = null

    /** Cotización nueva: con qué abre y de qué actividad puede salir. Una sola vez (girar el teléfono no la reinicia). */
    fun empezarNueva(area: CotizacionesRules.Area? = null) {
        if (_state.value.editando || empezada) return
        empezada = true
        areaDeOrigen = area
        cargarValores()
        cargarActividades()
        cargarPlantillas()
    }

    // ── Plantillas y textos de la propuesta ─────────────────────────────────

    /** Sin respuesta no se ofrecen, igual que en la web: son un atajo y no detienen la cotización. */
    private fun cargarPlantillas() {
        viewModelScope.launch {
            try {
                val l = repo.plantillas()
                _state.update { it.copy(plantillas = l) }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
            }
        }
    }

    private val abierta: Boolean get() = _state.value.let { !it.guardando && it.creadaId == null }

    /** Llena el borrador con la plantilla; si no se puede usar, lo dice quien la pidió. */
    suspend fun usarPlantilla(id: Long) {
        val p = repo.plantilla(id)
        TextosCotizacionRules.problemaDePlantilla(p)?.let { throw IllegalStateException(it) }
        if (!abierta) return
        _state.update { it.copy(borrador = TextosCotizacionRules.conPlantilla(it.borrador, p), error = null) }
        recalcular()
    }

    suspend fun quitarPlantilla(id: Long) {
        repo.archivarPlantilla(id)
        _state.update { s -> s.copy(plantillas = s.plantillas.filter { it.id != id }) }
    }

    fun cambiarTextos(t: TextosCotizacionRules.Textos) {
        if (abierta) _state.update { it.copy(borrador = it.borrador.copy(textos = t)) }
    }

    /** «Redactar con IA»; devuelve cómo salió (`ia` · `general`). No guarda nada. */
    suspend fun redactar(indicacion: String): String? {
        val b = _state.value.borrador
        val r = repo.redactar(
            mx.nexara.mobile.nativeapp.data.api.RedactarCotizacionBody(
                partidas = TextosCotizacionRules.partidasParaRedactar(b.partidas),
                segmento = b.plantilla?.segmento ?: _state.value.detalle?.segmento ?: NuevaCotizacionRules.SEGMENTO,
                indicacion = indicacion.trim().take(TextosCotizacionRules.MAX_INDICACION).takeIf { it.isNotEmpty() },
            ),
        )
        if (abierta) _state.update { it.copy(borrador = TextosCotizacionRules.conRedaccion(it.borrador, r)) }
        return r.via
    }

    fun deshacerRedaccion(antes: Borrador) {
        if (abierta) _state.update { it.copy(borrador = TextosCotizacionRules.deshacer(it.borrador, antes)) }
    }

    private var empezada = false

    /** «Editar»: abre lo guardado. Una sola vez; con [forzar], el reintento tras un error. */
    fun editar(id: Long, forzar: Boolean = false) {
        if (_state.value.editandoId == id && !forzar) return
        _state.update { it.copy(editandoId = id, errorEdicion = null) }
        viewModelScope.launch {
            try {
                val d = repo.detalle(id)
                if (!EditarCotizacionRules.puede(d)) {
                    _state.update { it.copy(errorEdicion = "Esta cotización ya no se puede cambiar desde el teléfono.") }
                    return@launch
                }
                val b = EditarCotizacionRules.borradorDe(d)
                _state.update { it.copy(detalle = d, original = b, borrador = b, valores = EditarCotizacionRules.valoresDe(d)) }
                recalcular()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(errorEdicion = e.toUserMessage("No se pudo abrir la cotización")) }
            }
        }
    }

    // ── La actividad de la que sale ─────────────────────────────────────────

    fun cargarActividades() {
        _state.update { it.copy(errorActividades = null) }
        viewModelScope.launch {
            try {
                val l = repo.paraCotizar()
                _state.update { it.copy(actividades = l) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(actividades = emptyList(), errorActividades = e.toUserMessage("No se pudieron cargar tus actividades")) }
            }
        }
    }

    /** Ya iniciada: abre el formulario con ella. */
    fun cotizarCon(id: Long) = _state.update { it.copy(borrador = it.borrador.copy(activityId = id), errorActividades = null) }

    /** Sin iniciar: la inicia (hora real; pide la entrada del día) y abre el formulario. */
    fun iniciarYCotizar(id: Long) {
        if (_state.value.iniciando != null) return
        _state.update { it.copy(iniciando = id, errorAlEmpezar = null) }
        viewModelScope.launch {
            try {
                actividadesRepo.iniciarActividad(id)
                _state.update { it.copy(iniciando = null, borrador = it.borrador.copy(activityId = id)) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(iniciando = null, errorAlEmpezar = e.toUserMessage("No se pudo iniciar la actividad")) }
            }
        }
    }

    /**
     * Lo último que se quiso crear: repetir el mismo texto tras un corte manda el mismo envío (la hora incluida), y si ya se
     * creó y solo faltó iniciarla, no se crea otra.
     */
    private class IntentoDeCrear(val texto: String, val ahora: String = java.time.Instant.now().toString(), var creada: Long? = null)
    private var intento: IntentoDeCrear? = null

    /** Ninguna sirve: crea la actividad de cotización a mi nombre, la inicia y abre el formulario. */
    fun crearEIniciar(texto: String) {
        if (_state.value.iniciando != null || !NuevaCotizacionRules.puedeCrearActividad(texto)) return
        val este = intento?.takeIf { it.texto == texto.trim() } ?: IntentoDeCrear(texto.trim()).also { intento = it }
        _state.update { it.copy(iniciando = -1L, errorAlEmpezar = null) }
        viewModelScope.launch {
            try {
                val id = este.creada ?: asistenteRepo.crearMia(NuevaCotizacionRules.cuerpoActividad(texto, este.ahora))
                if (id == null) {
                    _state.update { it.copy(iniciando = null, errorAlEmpezar = "Sin conexión: la actividad se creará al volver la señal. Cotiza desde ella entonces.") }
                    return@launch
                }
                este.creada = id
                actividadesRepo.iniciarActividad(id)
                intento = null
                _state.update { it.copy(iniciando = null, borrador = it.borrador.copy(activityId = id), ia = it.ia.copy(texto = it.ia.texto.ifBlank { texto.trim() })) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(iniciando = null, errorAlEmpezar = e.toUserMessage("No se pudo crear la actividad")) }
                cargarActividades()
            }
        }
    }

    /** Margen, anticipo, vigencia e IVA con los que abre la cotización (`valores-por-omision`). Si no contesta, valen los de siempre. */
    private fun cargarValores() {
        viewModelScope.launch {
            try {
                val v = NuevaCotizacionRules.valoresDe(repo.valoresPorOmision())
                _state.update { it.copy(valores = v) }
                // Si ya había partidas, los totales se piden otra vez con los valores buenos.
                if (_state.value.borrador.partidas.isNotEmpty()) recalcular()
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
                // Sin respuesta rigen los valores de respaldo; el servidor sigue siendo quien calcula.
            }
        }
    }

    /**
     * Pide al servidor los totales de las partidas de ahora esperando 350 ms a que la persona termine de tocar «+» o «−»; cada cambio cancela el
     * cálculo anterior, así lo que se pinta nunca es de unas partidas que ya no están. Sin partidas se limpian. Un error no tumba nada: el subtotal local
     * sigue a la vista y el total se calcula al guardar.
     */
    private fun recalcular() {
        calculo?.cancel()
        val s = _state.value
        val cuerpo = NuevaCotizacionRules.cuerpoVistaPrevia(s.borrador, s.valores)
        if (cuerpo == null) {
            _state.update { it.copy(totales = null, calculando = false, errorTotales = null) }
            return
        }
        _state.update { it.copy(calculando = true, errorTotales = null) }
        calculo = viewModelScope.launch {
            delay(350)
            try {
                val r = repo.vistaPrevia(cuerpo)
                _state.update { it.copy(totales = r, calculando = false, errorTotales = null) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(calculando = false, totales = null, errorTotales = e.toUserMessage("No se pudo calcular el total")) }
            }
        }
    }

    // ── Cliente ─────────────────────────────────────────────────────────────

    /** El padrón se pide una vez, al abrir la hoja de clientes; filtrar es en el teléfono (cabe de sobra en memoria). */
    fun cargarClientes(forzar: Boolean = false) {
        val s = _state.value
        if (s.cargandoClientes || (s.clientes != null && !forzar)) return
        _state.update { it.copy(cargandoClientes = true, errorClientes = null) }
        viewModelScope.launch {
            try {
                val lista = repo.clientes()
                // El permiso solo decide si se ofrece «Nuevo cliente»: si no se puede leer, no se ofrece (el servidor sigue mandando).
                val puede = runCatching { clientesRepo.permissions().puedeAgregar }.getOrDefault(false)
                _state.update { st ->
                    // Si la IA eligió al cliente antes de tener el padrón, se completa ahora con su razón social y correo.
                    val actual = st.borrador.cliente
                    val completo = actual?.id?.let { id -> lista.firstOrNull { it.id == id } }?.let(NuevaCotizacionRules::clienteDe)
                    st.copy(cargandoClientes = false, clientes = lista, puedeCrearCliente = puede, borrador = if (completo != null) st.borrador.copy(cliente = completo) else st.borrador)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(cargandoClientes = false, errorClientes = e.toUserMessage("No se pudieron cargar los clientes")) }
            }
        }
    }

    fun elegirCliente(c: Cliente) = _state.update { it.copy(borrador = it.borrador.copy(cliente = c), error = null, ia = it.ia.copy(confirmarCliente = null, clienteNuevo = null)) }

    /**
     * «Nuevo cliente»: lo da de alta en el padrón comercial (`POST ventas/clientes`, sector COMERCIAL, como el editor de la web) y lo deja elegido.
     * El nombre es lo único obligatorio; lo fiscal se completa en la computadora. Si falla, la hoja sigue abierta con el motivo.
     */
    fun crearCliente(nombre: String, razonSocial: String, correo: String, telefono: String, onListo: () -> Unit) {
        if (NuevaCotizacionRules.problemaDeAltaDeCliente(nombre, correo, telefono) != null) return
        val limpio = NuevaCotizacionRules.nombreDeCliente(nombre) ?: return
        if (_state.value.creandoCliente) return
        _state.update { it.copy(creandoCliente = true, errorCrearCliente = null) }
        viewModelScope.launch {
            try {
                val razon = NuevaCotizacionRules.nombreDeCliente(razonSocial)
                val creado = clientesRepo.create(
                    mx.nexara.mobile.nativeapp.data.api.CreateClientBody(
                        name = limpio,
                        legalName = razon,
                        billingEmail = NuevaCotizacionRules.correoDeCliente(correo),
                        billingPhone = NuevaCotizacionRules.telefonoDeCliente(telefono),
                        sectors = listOf(NuevaCotizacionRules.SEGMENTO),
                    ),
                )
                val cliente = Cliente(
                    id = creado.id,
                    nombre = creado.name?.trim()?.takeIf { it.isNotEmpty() } ?: limpio,
                    razonSocial = razon,
                    correo = NuevaCotizacionRules.correoDeCliente(correo),
                    telefono = NuevaCotizacionRules.telefonoDeCliente(telefono),
                )
                _state.update {
                    it.copy(
                        creandoCliente = false,
                        borrador = it.borrador.copy(cliente = cliente),
                        ia = it.ia.copy(clienteNuevo = null, confirmarCliente = null),
                        // El padrón en memoria ya no está al día: se vuelve a pedir la próxima vez que se abra la hoja.
                        clientes = null,
                        error = null,
                    )
                }
                onListo()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(creandoCliente = false, errorCrearCliente = e.toUserMessage("No se pudo dar de alta al cliente")) }
            }
        }
    }

    fun limpiarErrorCrearCliente() = _state.update { it.copy(errorCrearCliente = null) }

    fun cambiarProyecto(texto: String) = _state.update { it.copy(borrador = it.borrador.copy(proyecto = texto.take(160))) }

    // ── Partidas ────────────────────────────────────────────────────────────

    /** Busca en lo que la empresa ya cotizó (`partidas-frecuentes`) esperando a que termine de teclear; con menos de 2 letras no pide nada. */
    fun buscarPartidas(texto: String) {
        busqueda?.cancel()
        _state.update { it.copy(consultaPartida = texto, errorPartidas = null) }
        if (NuevaCotizacionRules.normalizar(texto).length < NuevaCotizacionRules.MIN_LETRAS_PARTIDA) {
            _state.update { it.copy(sugerencias = emptyList(), buscandoPartidas = false) }
            return
        }
        _state.update { it.copy(buscandoPartidas = true) }
        busqueda = viewModelScope.launch {
            delay(300)
            try {
                val r = repo.partidasFrecuentes(texto.trim(), _state.value.let { NuevaCotizacionRules.condiciones(it.borrador, it.valores).moneda })
                _state.update { it.copy(buscandoPartidas = false, sugerencias = r) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(buscandoPartidas = false, sugerencias = emptyList(), errorPartidas = e.toUserMessage("No se pudo buscar en el catálogo")) }
            }
        }
    }

    fun limpiarBusqueda() {
        busqueda?.cancel()
        _state.update { it.copy(consultaPartida = "", sugerencias = emptyList(), buscandoPartidas = false, errorPartidas = null) }
    }

    // ── Partidas ────────────────────────────────────────────────────────────

    fun agregarFrecuente(f: PartidaFrecuenteDto) = agregar { clave -> NuevaCotizacionRules.partidaDeFrecuente(f, clave) }

    /** Una partida escrita a mano; false si no se entiende (nombre vacío, cantidad o precio inválidos). */
    fun agregarManual(nombre: String, cantidad: String, precio: String): Boolean {
        val clave = NuevaCotizacionRules.siguienteClave(_state.value.borrador.partidas)
        val p = NuevaCotizacionRules.partidaManual(clave, nombre, cantidad, precio) ?: return false
        agregar { p }
        return true
    }

    private fun agregar(arma: (Long) -> Partida) {
        _state.update {
            val clave = NuevaCotizacionRules.siguienteClave(it.borrador.partidas)
            it.copy(borrador = it.borrador.copy(partidas = it.borrador.partidas + arma(clave)), error = null)
        }
        recalcular()
    }

    fun cambiarCantidad(clave: Long, cantidad: Int) {
        _state.update {
            it.copy(borrador = it.borrador.copy(partidas = NuevaCotizacionRules.conCantidad(it.borrador.partidas, clave, cantidad)))
        }
        recalcular()
    }

    /** Precio unitario escrito a mano (sobre todo en lo que la IA dejó sin precio); false si no se entiende. Cambiarlo la da por revisada. */
    fun cambiarPrecio(clave: Long, precio: String): Boolean {
        val centavos = NuevaCotizacionRules.centavosDe(precio.replace(",", "").replace("$", "")) ?: return false
        if (centavos < 0) return false
        _state.update {
            it.copy(borrador = it.borrador.copy(partidas = it.borrador.partidas.map { p -> if (p.clave == clave) p.copy(precioCentavos = centavos, revisar = false) else p }))
        }
        recalcular()
        return true
    }

    /** «Editar partida»: nombre, cantidad y precio a la vez (también lo que armó la IA). False si algo no se entiende; nada cambia. */
    fun editarPartida(clave: Long, nombre: String, cantidad: String, precio: String): Boolean {
        val limpio = nombre.trim().takeIf { it.isNotEmpty() } ?: return false
        val cant = cantidad.trim().toIntOrNull()?.takeIf { it in 1..NuevaCotizacionRules.MAX_CANTIDAD } ?: return false
        val centavos = NuevaCotizacionRules.centavosDe(precio.replace(",", "").replace("$", "").trim())?.takeIf { it >= 0 } ?: return false
        _state.update {
            it.copy(borrador = it.borrador.copy(partidas = it.borrador.partidas.map { p ->
                if (p.clave == clave) p.copy(nombre = limpio.take(2_000), cantidad = cant, precioCentavos = centavos, revisar = false) else p
            }))
        }
        recalcular()
        return true
    }

    /** «Sí es esto»: la partida que propuso la IA sí es lo que se pidió. */
    fun marcarRevisada(clave: Long) = _state.update {
        it.copy(borrador = it.borrador.copy(partidas = it.borrador.partidas.map { p -> if (p.clave == clave) p.copy(revisar = false) else p }))
    }

    fun quitar(clave: Long) {
        _state.update {
            it.copy(borrador = it.borrador.copy(partidas = NuevaCotizacionRules.sinPartida(it.borrador.partidas, clave)))
        }
        recalcular()
    }

    // ── Margen ──────────────────────────────────────────────────────────────

    /**
     * «Margen antes / después del IVA»: lo elegido queda en el borrador (sobrevive a girar el teléfono y a una vista previa fallida) y se pide el cálculo otra
     * vez por el mismo camino que las partidas, así un doble toque cancela el pedido anterior y solo sale uno. Elegir el que ya rige no hace nada. Ya
     * guardada (reintento de la revisión) o guardando, el modo ya no se puede cambiar.
     */
    fun elegirModoMargen(modo: MargenModo) {
        val s = _state.value
        if (s.guardando || s.creadaId != null) return
        if (NuevaCotizacionRules.conModoMargen(s.borrador, modo, s.valores) == null) return
        _state.update { it.copy(borrador = it.borrador.copy(modoMargen = modo)) }
        recalcular()
    }

    // ── Revisión ────────────────────────────────────────────────────────────

    fun cargarRevisores(forzar: Boolean = false) {
        val s = _state.value
        if (s.revisores != null && !forzar) return
        _state.update { it.copy(errorRevisores = null) }
        viewModelScope.launch {
            try {
                val r = repo.revisores()
                _state.update { it.copy(revisores = r) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(errorRevisores = e.toUserMessage("No se pudo cargar a quién pedir revisión")) }
            }
        }
    }

    fun elegirRevisor(id: Long?) = _state.update { it.copy(borrador = it.borrador.copy(revisorId = id)) }

    // ── Guardar ─────────────────────────────────────────────────────────────

    /**
     * Crea el borrador y, si se eligió a alguien, le pide la revisión. Sin cola sin conexión: el folio sale del servidor y sin él no hay
     * qué enseñar. Si la cotización se guardó y la revisión no, queda dicho (con el folio) y se puede reintentar sin duplicarla.
     */
    fun guardar(onListo: (Long) -> Unit) {
        val s = _state.value
        if (s.guardando) return
        // Ya existe: solo falta pedir la revisión (reintento).
        val yaCreada = s.creadaId
        if (yaCreada != null) {
            pedirRevision(yaCreada, s.borrador.revisorId, onListo)
            return
        }
        if (!NuevaCotizacionRules.puedeGuardar(s.borrador) || s.nadaQueGuardar) return
        if (s.editando && s.original == null) return
        _state.update { it.copy(guardando = true, error = null, errorRevision = null) }
        viewModelScope.launch {
            try {
                val hoy = LocalDate.now(ZoneId.of("America/Mexico_City"))
                val detalle = s.detalle
                val original = s.original
                if (s.editandoId != null && detalle != null && original != null) {
                    if (EditarCotizacionRules.hayCambios(original, s.borrador)) {
                        repo.editar(s.editandoId, EditarCotizacionRules.cuerpo(detalle, original, s.borrador, hoy))
                    }
                    _state.update { it.copy(creadaId = s.editandoId, creadaFolio = detalle.folio) }
                    pedirRevision(s.editandoId, s.borrador.revisorId, onListo)
                    return@launch
                }
                val creada = repo.crear(NuevaCotizacionRules.cuerpo(s.borrador, hoy, s.valores).copy(area = areaDeOrigen?.name))
                val id = creada.id
                if (id == null || id <= 0L) {
                    _state.update { it.copy(guardando = false, error = "El servidor no devolvió la cotización. Revisa la lista antes de volver a intentar.") }
                    return@launch
                }
                _state.update { it.copy(creadaId = id, creadaFolio = creada.quoteNumber) }
                pedirRevision(id, s.borrador.revisorId, onListo)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(guardando = false, error = e.toUserMessage("No se pudo guardar la cotización")) }
            }
        }
    }

    private fun pedirRevision(id: Long, revisorId: Long?, onListo: (Long) -> Unit) {
        _state.update { it.copy(guardando = true, errorRevision = null) }
        viewModelScope.launch {
            try {
                if (revisorId != null) repo.pedirRevision(id, revisorId)
                _state.update { it.copy(guardando = false) }
                onListo(id)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(guardando = false, errorRevision = e.toUserMessage("No se pudo pedir la revisión")) }
            }
        }
    }

    // ── Condiciones (margen, anticipo, vigencia, IVA) ─────────────────────────

    /** Cada cambio pide otra vez los totales; null = volver al de la empresa. Ya guardada no se cambia. */
    private fun conCondicion(cambio: (Borrador) -> Borrador) {
        val s = _state.value
        if (s.guardando || s.creadaId != null) return
        _state.update { it.copy(borrador = cambio(it.borrador)) }
        recalcular()
    }

    fun cambiarMargen(pct: Double?) = conCondicion { it.copy(margenPct = pct) }
    fun cambiarAnticipo(pct: Int?) = conCondicion { it.copy(anticipoPct = pct) }
    fun cambiarVigencia(dias: Long?) = conCondicion { it.copy(vigenciaDias = dias) }
    fun cambiarIva(conIva: Boolean) = conCondicion { it.copy(conIva = conIva) }
    fun cambiarDolares(si: Boolean) = conCondicion { NuevaCotizacionRules.conDolares(it, si, _state.value.valores) }
    fun cambiarTipoCambio(nota: String) = conCondicion { NuevaCotizacionRules.conTipoCambio(it, nota) }
    fun restablecerCondiciones() = conCondicion { it.copy(margenPct = null, anticipoPct = null, vigenciaDias = null, conIva = null) }

    // ── Cotizar con IA (dictar o escribir) ─────────────────────────────────

    private fun ia(cambio: (CotizarIaState) -> CotizarIaState) = _state.update { it.copy(ia = cambio(it.ia)) }

    fun escribirIa(texto: String) = ia { it.copy(texto = texto.take(6_000), error = null, sinMicrofono = false) }

    fun microfonoNegado() = ia { it.copy(error = "Sin permiso del micrófono. Escribe lo que necesitas o actívalo en Ajustes.", sinMicrofono = true) }

    private var audioPendiente: java.io.File? = null

    /** Toca el micrófono: empieza a grabar. Se detiene con otro toque o solo a los 2 minutos. */
    fun empezarAGrabar() {
        if (_state.value.ia.ocupada) return
        if (!grabador.iniciar(alLlegarAlTope = { terminarDeGrabar() })) {
            ia { it.copy(error = "No se pudo usar el micrófono. Ciérralo en otra app o escribe lo que necesitas.") }
            return
        }
        tirarAudio()
        ia { it.copy(fase = FaseIa.GRABANDO, msGrabados = 0L, error = null, sinMicrofono = false) }
        jobReloj?.cancel()
        jobReloj = viewModelScope.launch {
            while (true) {
                delay(250)
                ia { it.copy(msGrabados = grabador.transcurridoMs()) }
            }
        }
    }

    /** Segundo toque: se sube, se transcribe y, si se entendió algo, se cotiza solo. */
    fun terminarDeGrabar() {
        if (_state.value.ia.fase != FaseIa.GRABANDO) return
        val ms = grabador.transcurridoMs()
        jobReloj?.cancel()
        val archivo = grabador.detener()
        if (archivo == null || !AsistenteIaRules.grabacionUtil(ms)) {
            archivo?.delete()
            ia { it.copy(fase = FaseIa.REPOSO, error = "Fue muy corto. Mantén el micrófono abierto mientras hablas.") }
            return
        }
        transcribir(archivo)
    }

    /** El audio que no pasó por la señal, otra vez y sin volver a hablar. */
    fun reintentarAudio() {
        val archivo = audioPendiente ?: return
        if (_state.value.ia.ocupada) return
        transcribir(archivo)
    }

    private fun tirarAudio() {
        audioPendiente?.delete()
        audioPendiente = null
        ia { it.copy(audioPendiente = false) }
    }

    private fun transcribir(archivo: java.io.File) {
        audioPendiente = null
        ia { it.copy(fase = FaseIa.TRANSCRIBIENDO, error = null, audioPendiente = false) }
        jobIa = viewModelScope.launch {
            try {
                val dictado = asistenteRepo.transcribir(archivo)
                if (dictado.isBlank()) {
                    ia { it.copy(fase = FaseIa.REPOSO, error = "No se entendió el audio. Habla más cerca o escríbelo.") }
                    return@launch
                }
                ia { it.copy(fase = FaseIa.REPOSO, texto = NuevaCotizacionRules.unirDictado(it.texto, dictado)) }
                cotizarConIa()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                audioPendiente = archivo.takeIf { it.exists() }
                ia { it.copy(fase = FaseIa.REPOSO, error = mensajeIa(e, "No se pudo pasar el audio a texto"), audioPendiente = audioPendiente != null) }
            }
        }
    }

    fun cancelarGrabacion() {
        jobReloj?.cancel()
        grabador.cancelar()
        ia { it.copy(fase = FaseIa.REPOSO, msGrabados = 0L) }
    }

    /**
     * Manda lo dictado o escrito a `cotizaciones/interpretar` y aplica la propuesta al borrador: suma las partidas (marcadas «Revisa» si la IA no estaba segura o
     * no trae precio), llena el proyecto si estaba vacío, toma el margen o el «sin IVA» dichos y resuelve el cliente. Nada se guarda hasta «Guardar».
     */
    fun cotizarConIa() {
        val s = _state.value
        if (s.ia.ocupada || s.guardando || s.creadaId != null) return
        val texto = NuevaCotizacionRules.textoParaCotizar(s.ia.texto) ?: run {
            ia { it.copy(error = "Dicta o escribe qué necesita el cliente (por ejemplo: 4 cámaras 4 MP y un NVR para Bodega Norte).") }
            return
        }
        ia { it.copy(fase = FaseIa.PENSANDO, error = null) }
        jobIa?.cancel()
        jobIa = viewModelScope.launch {
            try {
                val r = repo.interpretar(texto, NuevaCotizacionRules.condiciones(s.borrador, s.valores).moneda)
                val antes = _state.value.borrador
                val conPartidas = NuevaCotizacionRules.conPropuesta(antes, r)
                val agregadas = conPartidas.partidas.size - antes.partidas.size
                val clienteIa = NuevaCotizacionRules.clienteDePropuesta(r)
                val borrador = when (clienteIa) {
                    is NuevaCotizacionRules.ClienteIa.Elegido -> conPartidas.copy(cliente = enriquecido(clienteIa.cliente))
                    is NuevaCotizacionRules.ClienteIa.Nuevo -> if (antes.cliente == null) conPartidas.copy(cliente = NuevaCotizacionRules.clienteSoloNombre(clienteIa.nombre)) else conPartidas
                    else -> conPartidas
                }
                _state.update {
                    it.copy(
                        borrador = borrador,
                        error = null,
                        ia = it.ia.copy(
                            fase = FaseIa.REPOSO,
                            texto = if (agregadas > 0) "" else it.ia.texto,
                            avisos = r.avisos.orEmpty().map(String::trim).filter(String::isNotEmpty).take(4),
                            parecida = NuevaCotizacionRules.textoParecida(r),
                            parecidaId = r.parecida?.id,
                            confirmarCliente = clienteIa as? NuevaCotizacionRules.ClienteIa.Confirmar,
                            clienteNuevo = (clienteIa as? NuevaCotizacionRules.ClienteIa.Nuevo)?.nombre?.takeIf { antes.cliente == null },
                            complementos = NuevaCotizacionRules.complementosDe(r, borrador),
                            agregadas = agregadas,
                            error = if (agregadas == 0 && clienteIa == NuevaCotizacionRules.ClienteIa.SinCambio)
                                "No encontré qué cotizar en eso. Di cantidades y equipos, por ejemplo: «6 cámaras bala 4 MP, 1 NVR de 8 canales y 300 m de cable»." else null,
                        ),
                    )
                }
                if (agregadas > 0) recalcular()
                // Con el cliente elegido por la IA, el padrón se pide para completar su correo y razón social.
                if (clienteIa is NuevaCotizacionRules.ClienteIa.Elegido && _state.value.clientes == null) cargarClientes()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                ia { it.copy(fase = FaseIa.REPOSO, error = mensajeIa(e, "No se pudo cotizar con IA")) }
            }
        }
    }

    /** El cliente del padrón completo (razón social, correo, teléfono) si ya está en memoria. */
    private fun enriquecido(c: Cliente): Cliente {
        val dto = c.id?.let { id -> _state.value.clientes?.firstOrNull { it.id == id } } ?: return c
        return NuevaCotizacionRules.clienteDe(dto)
    }

    /** La persona eligió cuál de los parecidos es (o null = el nombre tal cual, sin dar de alta). */
    fun confirmarClienteIa(c: Cliente?) {
        val pregunta = _state.value.ia.confirmarCliente ?: return
        val elegido = c?.let(::enriquecido) ?: NuevaCotizacionRules.clienteSoloNombre(pregunta.dicho)
        _state.update { it.copy(borrador = it.borrador.copy(cliente = elegido), ia = it.ia.copy(confirmarCliente = null, clienteNuevo = if (c == null) pregunta.dicho else null)) }
        if (c != null && _state.value.clientes == null) cargarClientes()
    }

    fun agregarComplemento(p: PartidaPropuestaDto) {
        val clave = NuevaCotizacionRules.siguienteClave(_state.value.borrador.partidas)
        val partida = NuevaCotizacionRules.partidaDePropuesta(p, clave) ?: return
        _state.update { it.copy(borrador = it.borrador.copy(partidas = it.borrador.partidas + partida), ia = it.ia.copy(complementos = it.ia.complementos - p)) }
        recalcular()
    }

    fun descartarAvisosIa() = ia { it.copy(avisos = emptyList(), parecida = null, parecidaId = null, complementos = emptyList(), clienteNuevo = null, agregadas = 0) }

    private fun mensajeIa(e: Throwable, siNo: String): String = when {
        e is HttpException && (e.code() == 403) -> "Tu rol no puede cotizar con IA. Agrega las partidas a mano."
        e is HttpException && (e.code() == 503 || e.code() == 429) -> "La IA no está disponible en este momento. Agrega las partidas a mano o inténtalo en un rato."
        e is java.net.SocketTimeoutException -> "La IA tardó demasiado. Inténtalo otra vez con menos cosas a la vez."
        e is java.io.IOException -> "Sin conexión. Revisa la señal e inténtalo otra vez."
        else -> e.toUserMessage(siNo)
    }

    override fun onCleared() {
        jobReloj?.cancel()
        grabador.cancelar()
        audioPendiente?.delete()
        super.onCleared()
    }

    /** Se queda con el borrador guardado sin pedir la revisión: abre la cotización tal cual. */
    fun abrirSinRevision(onListo: (Long) -> Unit) {
        _state.value.creadaId?.let(onListo)
    }
}
