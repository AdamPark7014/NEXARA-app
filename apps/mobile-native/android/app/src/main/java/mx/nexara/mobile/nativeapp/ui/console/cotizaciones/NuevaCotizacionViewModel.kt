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
import mx.nexara.mobile.nativeapp.data.api.RevisorDto
import mx.nexara.mobile.nativeapp.data.api.VistaPreviaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.clients.ClientsRepository
import mx.nexara.mobile.nativeapp.data.console.CotizacionesRepository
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
    /** La actividad que se está iniciando (o -1 la que se crea). */
    val iniciando: Long? = null,
    /** «Cotizar con IA»: la frase (escrita o dictada), si está pensando, y lo que resultó. */
    val textoIa: String = "",
    val pensandoIa: Boolean = false,
    val resumenIa: String? = null,
    val errorIa: String? = null,
    /** El cliente que dijo y que se parece a alguno del padrón: se pregunta «¿Es …?» en vez de elegirlo solo. */
    val clientesParecidosIa: List<Cliente> = emptyList(),
)

class NuevaCotizacionViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = CotizacionesRepository(app.applicationContext)
    private val clientesRepo = ClientsRepository(app.applicationContext)
    private val actividadesRepo = mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository(app.applicationContext)
    private val asistenteRepo = mx.nexara.mobile.nativeapp.data.console.AsistenteIaRepository(app.applicationContext)

    private val _state = MutableStateFlow(NuevaCotizacionUiState())
    val state: StateFlow<NuevaCotizacionUiState> = _state

    private var busqueda: Job? = null
    private var calculo: Job? = null

    init {
        cargarValores()
        cargarActividades()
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
        _state.update { it.copy(iniciando = id, errorActividades = null) }
        viewModelScope.launch {
            try {
                actividadesRepo.iniciarActividad(id)
                _state.update { it.copy(iniciando = null, borrador = it.borrador.copy(activityId = id)) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(iniciando = null, errorActividades = e.toUserMessage("No se pudo iniciar la actividad")) }
            }
        }
    }

    /** Ninguna sirve: crea la actividad de cotización a mi nombre, la inicia y abre el formulario. */
    fun crearEIniciar(texto: String) {
        if (_state.value.iniciando != null || !NuevaCotizacionRules.puedeCrearActividad(texto)) return
        _state.update { it.copy(iniciando = -1L, errorActividades = null) }
        viewModelScope.launch {
            try {
                val id = asistenteRepo.crearMia(NuevaCotizacionRules.cuerpoActividad(texto, java.time.Instant.now().toString()))
                if (id == null) {
                    _state.update { it.copy(iniciando = null, errorActividades = "Sin conexión: la actividad se creará al volver la señal. Cotiza desde ella entonces.") }
                    return@launch
                }
                actividadesRepo.iniciarActividad(id)
                _state.update { it.copy(iniciando = null, borrador = it.borrador.copy(activityId = id, proyecto = it.borrador.proyecto.ifBlank { texto.trim().take(160) })) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(iniciando = null, errorActividades = e.toUserMessage("No se pudo crear la actividad")) }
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
                _state.update { it.copy(cargandoClientes = false, clientes = lista, puedeCrearCliente = puede) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(cargandoClientes = false, errorClientes = e.toUserMessage("No se pudieron cargar los clientes")) }
            }
        }
    }

    fun elegirCliente(c: Cliente) = _state.update { it.copy(borrador = it.borrador.copy(cliente = c), error = null) }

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
                val r = repo.partidasFrecuentes(texto.trim())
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

    // ── Cotizar con IA ──────────────────────────────────────────────────────

    fun cambiarTextoIa(texto: String) = _state.update { it.copy(textoIa = texto.take(NuevaCotizacionRules.MAX_TEXTO_IA), errorIa = null) }

    /**
     * Lo dicho se vuelve partidas del borrador (la misma lectura que la web: primero el código, la IA solo si hace falta). Nada se guarda: quien
     * cotiza revisa lo marcado y guarda. El cliente se elige solo si es seguro; si se parece a alguno se pregunta; el proyecto solo si estaba vacío.
     */
    fun cotizarConIa() {
        val texto = _state.value.textoIa.trim()
        if (texto.length < 2 || _state.value.pensandoIa) return
        _state.update { it.copy(pensandoIa = true, errorIa = null, resumenIa = null, clientesParecidosIa = emptyList()) }
        viewModelScope.launch {
            try {
                val r = repo.interpretar(texto)
                _state.update { s ->
                    var partidas = s.borrador.partidas
                    var agregadas = 0
                    var porRevisar = 0
                    r.partidas.forEach { p ->
                        NuevaCotizacionRules.partidaDePropuesta(p, NuevaCotizacionRules.siguienteClave(partidas))?.let {
                            partidas = partidas + it
                            agregadas++
                            if (it.revisar) porRevisar++
                        }
                    }
                    val c = r.cliente
                    val clienteSeguro = if (s.borrador.cliente == null && c?.seguridad == "alta" && c.salesClientId != null) {
                        Cliente(id = c.salesClientId, nombre = c.nombre?.trim().orEmpty().ifEmpty { "Cliente" })
                    } else null
                    val parecidos = if (s.borrador.cliente == null && clienteSeguro == null && c?.seguridad == "media") {
                        c.parecidos.take(3).map { Cliente(id = it.id, nombre = it.nombre?.trim().orEmpty()) }.filter { it.nombre.isNotEmpty() }
                    } else emptyList()
                    val avisoCliente = if (s.borrador.cliente == null && clienteSeguro == null && c?.seguridad == "nuevo" && !c.nombre.isNullOrBlank()) {
                        " «${c.nombre.trim()}» no está en tu padrón: dalo de alta en Cliente."
                    } else ""
                    s.copy(
                        pensandoIa = false,
                        textoIa = if (agregadas > 0) "" else s.textoIa,
                        resumenIa = NuevaCotizacionRules.resumenDeIa(agregadas, porRevisar) + avisoCliente,
                        clientesParecidosIa = parecidos,
                        borrador = s.borrador.copy(
                            partidas = partidas,
                            cliente = s.borrador.cliente ?: clienteSeguro,
                            proyecto = s.borrador.proyecto.ifBlank { r.proyecto?.trim().orEmpty().take(160) },
                        ),
                        error = null,
                    )
                }
                recalcular()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(pensandoIa = false, errorIa = e.toUserMessage("No se pudo armar la cotización; agrega las partidas a mano")) }
            }
        }
    }

    fun elegirClienteDeIa(c: Cliente) = _state.update { it.copy(borrador = it.borrador.copy(cliente = c), clientesParecidosIa = emptyList(), error = null) }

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
                if (p.clave == clave) p.copy(nombre = limpio.take(200), cantidad = cant, precioCentavos = centavos, revisar = false) else p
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
        if (!NuevaCotizacionRules.puedeGuardar(s.borrador)) return
        _state.update { it.copy(guardando = true, error = null, errorRevision = null) }
        viewModelScope.launch {
            try {
                val hoy = LocalDate.now(ZoneId.of("America/Mexico_City"))
                val creada = repo.crear(NuevaCotizacionRules.cuerpo(s.borrador, hoy, s.valores))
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

    /** Se queda con el borrador guardado sin pedir la revisión: abre la cotización tal cual. */
    fun abrirSinRevision(onListo: (Long) -> Unit) {
        _state.value.creadaId?.let(onListo)
    }
}
