package mx.nexara.mobile.nativeapp.ui.console.herramientas

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.time.LocalDate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.KitAsignacionDto
import mx.nexara.mobile.nativeapp.data.api.KitPiezaDto
import mx.nexara.mobile.nativeapp.data.api.PersonaParaKitDto
import mx.nexara.mobile.nativeapp.data.api.RevisionKitDto
import mx.nexara.mobile.nativeapp.data.api.PrestamoHerramientaDto
import mx.nexara.mobile.nativeapp.data.api.RenovacionPendienteDto
import mx.nexara.mobile.nativeapp.data.api.ResumenHerramientasDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.EscaneoRepository
import mx.nexara.mobile.nativeapp.data.tools.HerramientasRepository
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.console.PorRol
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

/**
 * Estado de Herramientas.
 *
 * La regla que ordena todo: **un refresco fallido no borra lo que ya se veía**.
 * La primera carga fallida sí deja [error] y pantalla de error; a partir de ahí,
 * lo que falla se cuenta en [avisoRefresco], que es una cinta encima de la lista
 * de siempre. En una bodega con media raya de señal, media lista vieja vale más
 * que una pantalla en blanco.
 *
 * [error] y «no tienes nada» nunca conviven: mientras haya [error] no se pinta
 * el estado vacío, porque no sabemos si está vacío o si no se pudo leer.
 */
data class HerramientasUiState(
    val cargando: Boolean = true,
    val refrescando: Boolean = false,
    /** Primera carga fallida: no hay nada en pantalla. */
    val error: String? = null,
    /** Refresco fallido con datos viejos todavía puestos. */
    val avisoRefresco: String? = null,
    /** Una de las dos mitades falló y la otra no: se dice, pero no tapa lo que sí llegó. */
    val avisoParcial: String? = null,
    val kit: List<KitAsignacionDto> = emptyList(),
    val prestamos: List<PrestamoHerramientaDto> = emptyList(),
    /** Dirección e Iván: lo abierto de toda la empresa. */
    val empresa: List<PrestamoHerramientaDto> = emptyList(),
    val renovaciones: List<RenovacionPendienteDto> = emptyList(),
    val inventario: List<KitPiezaDto> = emptyList(),
    /** Los kits de la empresa: quién trae cada pieza del inventario y, para quien administra, la vista «Kits». */
    val kitsEmpresa: List<KitAsignacionDto> = emptyList(),
    val kitsLeidos: Boolean = true,
    /** `false` = no se pudo leer mi kit: vacío no quiere decir que no traiga nada. */
    val kitLeido: Boolean = true,
    /** Lo que las listas no dicen: estorbos, para qué y a quién ya se le avisó. */
    val resumen: ResumenHerramientasDto? = null,
    val cargado: Boolean = false,
    /** Prórroga en curso: el diálogo se bloquea mientras tanto. */
    val enviando: Boolean = false,
    val accionError: String? = null,
    val mensaje: String? = null,
)

/**
 * Aviso cuando la prórroga salió, en una frase.
 *
 * Sigue siendo lo mismo: ya se pidió y queda pendiente de que la autoricen.
 */
internal fun avisoProrrogaSolicitada(): String =
    "Prórroga solicitada: queda pendiente de que la autoricen."

/**
 * Herramientas según quién mira ([HerramientasRules.Perfil]): «Mi kit» y «Mis préstamos» del personal,
 * y los préstamos e inventario de la empresa para dirección e Iván.
 *
 * El día de hoy se guarda en el estado del ViewModel ([hoy]) en vez de leerse en
 * cada recomposición: los plazos («vence mañana») se calculan en varios sitios
 * de la misma pantalla y dos lecturas del reloj a caballo de la medianoche
 * darían dos respuestas distintas en la misma lista.
 */
class HerramientasViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = HerramientasRepository(app.applicationContext)
    private val escaneo = EscaneoRepository(app.applicationContext)

    /** Se lee una vez: la sesión no cambia con la pantalla abierta, y el servidor decide de todos modos. */
    val perfil: HerramientasRules.Perfil = AuthRepository(app.applicationContext).loadSession().let { sesion ->
        HerramientasRules.perfil(
            esDireccion = PorRol.direccionQueConsulta(sesion),
            administra = PorRol.administraHerramientas(sesion),
            consulta = PorRol.consultaHerramientas(sesion),
        )
    }

    /** Para no ofrecerle a nadie que decida lo suyo. */
    val miId: Long? = AuthRepository(app.applicationContext).loadSession()?.id

    /** Christian, Getzemani y Adam: ven «Borrar para siempre». El servidor lo vuelve a revisar. */
    val puedeBorrar: Boolean = PorRol.puedeBorrarDefinitivo(AuthRepository(app.applicationContext).loadSession())

    private val _state = MutableStateFlow(HerramientasUiState())
    val state: StateFlow<HerramientasUiState> = _state

    private val _vista = MutableStateFlow(HerramientasRules.vistas(perfil).first())
    val vista: StateFlow<HerramientasRules.Vista> = _vista

    private val _filtroEmpresa = MutableStateFlow(HerramientasRules.FiltroEmpresa.ABIERTOS)
    val filtroEmpresa: StateFlow<HerramientasRules.FiltroEmpresa> = _filtroEmpresa

    private val _filtro = MutableStateFlow(HerramientasRules.FiltroPrestamo.ABIERTOS)
    val filtro: StateFlow<HerramientasRules.FiltroPrestamo> = _filtro

    private val _consulta = MutableStateFlow("")
    val consulta: StateFlow<String> = _consulta

    /** Qué día es hoy donde está la persona, no donde está el servidor. */
    val hoy: LocalDate = NxReloj.hoyEn(HerramientasRules.ZONA)

    private var arrancado = false

    /**
     * La primera carga la dispara la pantalla, no el constructor: girar el
     * teléfono no vuelve a pedirlo todo.
     */
    fun arrancar() {
        if (arrancado) return
        arrancado = true
        cargar(refresco = false)
    }

    fun refrescar() = cargar(refresco = true)

    fun reintentar() = cargar(refresco = _state.value.cargado)

    fun descartarAviso() = _state.update { it.copy(avisoRefresco = null) }

    /** La persona ya eligió pestaña: la carga no se la cambia. */
    private var vistaElegida = false

    fun cambiarVista(nueva: HerramientasRules.Vista) {
        vistaElegida = true
        _vista.value = nueva
        // Cada pestaña busca en lo suyo: una búsqueda vieja escondería filas sin caja a la vista.
        _consulta.value = ""
    }

    fun cambiarFiltro(nuevo: HerramientasRules.FiltroPrestamo) {
        _filtro.value = nuevo
    }

    fun cambiarFiltroEmpresa(nuevo: HerramientasRules.FiltroEmpresa) {
        _filtroEmpresa.value = nuevo
    }

    fun buscar(texto: String) {
        _consulta.value = texto
    }

    fun limpiarMensaje() = _state.update { it.copy(mensaje = null) }

    fun limpiarAccionError() = _state.update { it.copy(accionError = null) }

    private fun cargar(refresco: Boolean) {
        _state.update {
            if (refresco) it.copy(refrescando = true, avisoRefresco = null)
            else it.copy(cargando = true, error = null, avisoRefresco = null)
        }
        viewModelScope.launch {
            // Dirección no tiene kit ni préstamos propios; el personal no lee los de la empresa.
            val propios = if (perfil == HerramientasRules.Perfil.DIRECCION) null else withContext(Dispatchers.IO) { repo.cargar() }
            val empresa = if (perfil == HerramientasRules.Perfil.PERSONAL) {
                null
            } else {
                withContext(Dispatchers.IO) {
                    repo.cargarEmpresa(conRenovaciones = perfil == HerramientasRules.Perfil.ADMINISTRA)
                }
            }
            // Todo caído es lo único que cuenta como «no se pudo»: con una lista viva la pantalla
            // sigue sirviendo para algo.
            if (propios?.todoFallo != false && empresa?.todoFallo != false) {
                // Primero el de la empresa, que es lo que esa persona abrió a ver; luego los préstamos,
                // la mitad que todo el mundo tiene, así que su mensaje es el que más veces acierta.
                val mensaje = (empresa?.falloPrestamos ?: propios?.falloPrestamos ?: propios?.falloKit)
                    ?.toUserMessage("No se pudieron cargar las herramientas")
                    ?: "No se pudieron cargar las herramientas"
                _state.update {
                    if (it.cargado) it.copy(cargando = false, refrescando = false, avisoRefresco = mensaje)
                    else it.copy(cargando = false, refrescando = false, error = mensaje)
                }
                return@launch
            }
            if (propios != null && propios.falloKit == null && !vistaElegida && !_state.value.cargado) {
                _vista.value = HerramientasRules.vistaConAlgo(_vista.value, propios.kit.isEmpty(), propios.prestamos.any(HerramientasRules::estaAbierto))
            }
            _state.update {
                it.copy(
                    cargando = false,
                    refrescando = false,
                    error = null,
                    avisoRefresco = null,
                    avisoParcial = avisoParcial(propios, empresa),
                    // Lo que no se pudo leer no borra lo que ya se veía.
                    kit = if (propios?.falloKit != null) it.kit else propios?.kit.orEmpty(),
                    kitLeido = propios?.falloKit == null,
                    prestamos = if (propios?.falloPrestamos != null) it.prestamos else propios?.prestamos.orEmpty(),
                    empresa = empresa?.prestamos.orEmpty(),
                    renovaciones = empresa?.renovaciones.orEmpty(),
                    inventario = empresa?.inventario.orEmpty(),
                    kitsEmpresa = empresa?.kits.orEmpty(),
                    kitsLeidos = empresa?.falloKits == null,
                    resumen = empresa?.resumen,
                    cargado = true,
                )
            }
        }
    }

    /** Qué lista no llegó, en una línea. `null` cuando llegaron todas. */
    private fun avisoParcial(
        propios: HerramientasRepository.Datos?,
        empresa: HerramientasRepository.DatosEmpresa?,
    ): String? {
        empresa?.falloPrestamos?.let { return it.toUserMessage("No se pudieron leer los préstamos de la empresa") }
        empresa?.falloRenovaciones?.let { return it.toUserMessage("No se pudieron leer las prórrogas por aprobar") }
        empresa?.falloInventario?.let { return it.toUserMessage("No se pudo leer el inventario") }
        if (perfil == HerramientasRules.Perfil.ADMINISTRA) {
            empresa?.falloKits?.let { return it.toUserMessage("No se pudieron leer los kits") }
        }
        propios?.falloKit?.let { return it.toUserMessage("No se pudo leer tu kit") }
        propios?.falloPrestamos?.let { return it.toUserMessage("No se pudieron leer tus préstamos") }
        return null
    }

    /**
     * Pide más plazo. [onListo] solo corre si salió (o si quedó en cola): mientras
     * falle, el diálogo se queda abierto con lo que la persona eligió.
     */
    fun renovar(
        prestamo: PrestamoHerramientaDto,
        nuevaFecha: LocalDate,
        motivo: String?,
        onListo: () -> Unit,
    ) {
        if (_state.value.enviando) return
        _state.update { it.copy(enviando = true, accionError = null) }
        viewModelScope.launch {
            try {
                val encolado = withContext(Dispatchers.IO) {
                    repo.pedirRenovacion(prestamo.id, nuevaFecha, motivo)
                }
                _state.update {
                    it.copy(
                        enviando = false,
                        mensaje = if (encolado) {
                            "Sin conexión: la prórroga quedó en la cola y sale sola al volver la señal."
                        } else {
                            avisoProrrogaSolicitada()
                        },
                    )
                }
                onListo()
                cargar(refresco = true)
            } catch (e: Throwable) {
                _state.update {
                    it.copy(enviando = false, accionError = e.toUserMessage("No se pudo pedir la prórroga"))
                }
            }
        }
    }

    /**
     * El molde de lo demás que se hace aquí: bloquear mientras va, enseñar lo que diga el servidor si
     * falla y releer al terminar. Nada se pinta como hecho antes de que el servidor lo confirme.
     *
     * [bloque] devuelve el aviso a enseñar. [onListo] solo corre si salió: mientras falle, el diálogo
     * se queda abierto con lo que la persona escribió. Sin diálogo, el error sale en la cinta.
     */
    private fun accion(fallo: String, enDialogo: Boolean, onListo: () -> Unit, bloque: suspend () -> String) {
        if (_state.value.enviando) return
        _state.update { it.copy(enviando = true, accionError = null) }
        viewModelScope.launch {
            try {
                val aviso = withContext(Dispatchers.IO) { bloque() }
                _state.update { it.copy(enviando = false, mensaje = aviso) }
                onListo()
                cargar(refresco = true)
            } catch (e: Throwable) {
                val mensaje = e.toUserMessage(fallo)
                _state.update {
                    if (enDialogo) it.copy(enviando = false, accionError = mensaje)
                    else it.copy(enviando = false, mensaje = mensaje)
                }
            }
        }
    }

    // ── Personal ─────────────────────────────────────────────────────────────

    /** La búsqueda de «Agregar al kit»: la hoja se encarga del fallo. */
    suspend fun buscarInventario(consulta: String): List<KitPiezaDto> =
        withContext(Dispatchers.IO) { repo.buscarInventario(consulta) }

    /** Una hoja que guardó por su cuenta: su aviso y la lista al día. */
    fun hecho(mensaje: String, vista: HerramientasRules.Vista? = null) {
        vista?.let { _vista.value = it }
        _state.update { it.copy(mensaje = mensaje) }
        cargar(refresco = true)
    }

    fun reportarDanio(asignacion: KitAsignacionDto, descripcion: String, onListo: () -> Unit) = accion(
        fallo = "No se pudo reportar el daño",
        enDialogo = true,
        onListo = onListo,
    ) {
        if (repo.reportarDanio(asignacion.id, descripcion)) {
            HerramientasRules.AVISO_DANIO_COLA
        } else {
            HerramientasRules.AVISO_DANIO
        }
    }

    // ── Iván ─────────────────────────────────────────────────────────────────

    fun aprobarPrestamo(prestamo: PrestamoHerramientaDto, onListo: () -> Unit) = accion(
        fallo = "No se pudo aprobar el préstamo",
        enDialogo = true,
        onListo = onListo,
    ) {
        repo.aprobarPrestamo(prestamo.id)
        "Préstamo aprobado: ya tiene su código para recogerla."
    }

    fun rechazarPrestamo(prestamo: PrestamoHerramientaDto, motivo: String, onListo: () -> Unit) = accion(
        fallo = "No se pudo rechazar el préstamo",
        enDialogo = true,
        onListo = onListo,
    ) {
        repo.rechazarPrestamo(prestamo.id, motivo)
        "Préstamo rechazado."
    }

    fun cancelarPrestamo(prestamo: PrestamoHerramientaDto) = accion(
        fallo = "No se pudo cancelar la solicitud",
        enDialogo = false,
        onListo = {},
    ) {
        repo.cancelarPrestamo(prestamo.id)
        "Solicitud cancelada."
    }

    /** «Otra fecha»: cambia el día en que vuelve, sin rechazar ni volver a pedir. */
    fun moverFecha(prestamo: PrestamoHerramientaDto, dia: LocalDate, onListo: () -> Unit) = accion(
        fallo = "No se pudo cambiar la fecha",
        enDialogo = true,
        onListo = onListo,
    ) {
        repo.moverDevolucion(prestamo.id, dia)
        SeguimientoHerramientas.avisoDeFecha(prestamo, dia, hoy)
    }

    fun avisarle(prestamo: PrestamoHerramientaDto) = accion(
        fallo = "No se pudo avisar",
        enDialogo = false,
        onListo = {},
    ) {
        repo.recordarDevolucion(prestamo.id)
        "Se le avisó a ${SeguimientoHerramientas.primerNombre(prestamo)}."
    }

    fun aprobarRenovacion(renovacion: RenovacionPendienteDto, onListo: () -> Unit) {
        val id = renovacion.id ?: return
        accion(fallo = "No se pudo aprobar la prórroga", enDialogo = true, onListo = onListo) {
            repo.aprobarRenovacion(id)
            "Prórroga aprobada."
        }
    }

    fun rechazarRenovacion(renovacion: RenovacionPendienteDto, motivo: String, onListo: () -> Unit) {
        val id = renovacion.id ?: return
        accion(fallo = "No se pudo rechazar la prórroga", enDialogo = true, onListo = onListo) {
            repo.rechazarRenovacion(id, motivo)
            "Prórroga rechazada."
        }
    }

    /** Entrega con las fotos de cómo sale: son las que después dicen si volvió igual. */
    fun entregar(prestamo: PrestamoHerramientaDto, codigo: String?, fotos: List<GeoPhoto>, onListo: () -> Unit) = accion(
        fallo = "No se pudo registrar la entrega",
        enDialogo = true,
        onListo = onListo,
    ) {
        escaneo.entregarHerramienta(prestamo.id, codigo, fotos)
        "Entrega registrada."
    }

    /** Volver a aprobar es lo que el servidor entiende por «dame otro código». */
    fun generarOtroCodigo(prestamo: PrestamoHerramientaDto) = accion(
        fallo = "No se pudo generar otro código",
        enDialogo = false,
        onListo = {},
    ) {
        repo.aprobarPrestamo(prestamo.id)
        "Código nuevo generado: ya le llegó a quien la pidió."
    }

    /** Entrada diciendo cómo volvió, qué le pasó y las fotos de después. */
    fun recibir(
        prestamo: PrestamoHerramientaDto,
        condicion: EvidenciaPrestamoRules.Condicion,
        descripcion: String?,
        fotos: List<GeoPhoto>,
        onListo: () -> Unit,
    ) = accion(
        fallo = "No se pudo registrar la entrada",
        enDialogo = true,
        onListo = onListo,
    ) {
        escaneo.recibirHerramienta(prestamo.id, condicion.api, descripcion, fotos)
        EvidenciaPrestamoRules.avisoEntrada(condicion)
    }

    fun nuevaHerramienta(
        nombre: String,
        modelo: String,
        serie: String,
        panoramica: GeoPhoto,
        fotoSerie: GeoPhoto,
        onListo: () -> Unit,
    ) = accion(
        fallo = "No se pudo dar de alta la herramienta",
        enDialogo = true,
        onListo = onListo,
    ) {
        repo.nuevaHerramienta(nombre, modelo, serie, panoramica, fotoSerie)
        "Herramienta dada de alta."
    }

    // ── Kits por persona ─────────────────────────────────────────────────────

    /** La hoja se encarga del fallo: sin la lista no hay a quién asignar. */
    suspend fun personasParaKit(): List<PersonaParaKitDto> = withContext(Dispatchers.IO) { repo.personasParaKit() }

    /** El historial adorna la hoja: si no llega, se revisa igual. */
    suspend fun revisionesDeKit(id: Long): List<RevisionKitDto> =
        withContext(Dispatchers.IO) { runCatching { repo.revisionesDeKit(id) }.getOrDefault(emptyList()) }

    fun asignarKit(pieza: KitPiezaDto, persona: PersonaParaKitDto, tipo: String, cadaDias: Int, onListo: () -> Unit) {
        val piezaId = pieza.id ?: return
        val personaId = persona.id ?: return
        accion(fallo = "No se pudo asignar la herramienta", enDialogo = true, onListo = onListo) {
            repo.asignarKit(piezaId, personaId, tipo, cadaDias)
            "${HerramientasRules.tituloPieza(pieza)} ya está en el kit de ${persona.nombre?.trim().orEmpty()}."
        }
    }

    fun regresarKit(asignacion: KitAsignacionDto, onListo: () -> Unit) = accion(
        fallo = "No se pudo regresar al almacén",
        enDialogo = true,
        onListo = onListo,
    ) {
        repo.regresarKit(asignacion.id)
        "${HerramientasRules.tituloPieza(asignacion)} regresó al almacén."
    }

    fun programarRevision(asignacion: KitAsignacionDto, cadaDias: Int, onListo: () -> Unit) = accion(
        fallo = "No se pudo programar la revisión",
        enDialogo = true,
        onListo = onListo,
    ) {
        repo.programarRevision(asignacion.id, cadaDias)
        KitsDeEmpresa.avisoCadencia(cadaDias)
    }

    fun revisarKit(
        asignacion: KitAsignacionDto,
        estado: KitsDeEmpresa.Estado,
        notas: String,
        fotos: List<GeoPhoto>,
        onListo: () -> Unit,
    ) = accion(fallo = "No se pudo registrar la revisión", enDialogo = true, onListo = onListo) {
        repo.revisarKit(asignacion.id, estado.api, notas, fotos)
        "Revisión registrada."
    }

    fun resolverDanio(eventoId: Long, causa: KitsDeEmpresa.Causa, notas: String, multa: Double?, onListo: () -> Unit) = accion(
        fallo = "No se pudo resolver el daño",
        enDialogo = true,
        onListo = onListo,
    ) {
        repo.resolverDanio(eventoId, causa.api, notas, multa)
        "Daño resuelto: la herramienta quedó en reparación."
    }

    fun editarHerramienta(id: Long, nombre: String, modelo: String, serie: String, estado: String?, onListo: () -> Unit) = accion(
        fallo = "No se pudo guardar el cambio",
        enDialogo = true,
        onListo = onListo,
    ) {
        repo.editarHerramienta(id, nombre, modelo, serie, estado)
        "Herramienta actualizada."
    }

    fun reemplazarHerramienta(
        id: Long,
        nombre: String,
        modelo: String,
        serie: String,
        motivo: String,
        panoramica: GeoPhoto,
        fotoSerie: GeoPhoto,
        onListo: () -> Unit,
    ) = accion(fallo = "No se pudo reemplazar la herramienta", enDialogo = true, onListo = onListo) {
        repo.reemplazarHerramienta(id, nombre, modelo, serie, motivo, panoramica, fotoSerie)
        "Reemplazo registrado: la anterior quedó dada de baja."
    }

    /** Solo nivel alto. Si falla (prestada, sin permiso), el aviso sale en la cinta. */
    fun borrarHerramienta(pieza: KitPiezaDto) {
        val id = pieza.id ?: return
        accion(fallo = "No se pudo borrar la herramienta", enDialogo = false, onListo = {}) {
            repo.borrarHerramienta(id)
            "Herramienta borrada para siempre."
        }
    }
}
