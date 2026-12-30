package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionResumenDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.CotizacionesRepository
import mx.nexara.mobile.nativeapp.ui.common.guardarEnCache
import mx.nexara.mobile.nativeapp.ui.console.more.CargaUiState

/**
 * La lista de cotizaciones.
 *
 * Reutiliza [CargaUiState] —el estado de las pantallas de consulta de «Más»—
 * porque la regla que ordena todo es la misma: **un fallo al refrescar no borra
 * lo que ya se veía**. La primera carga fallida va a `error` (no hay nada que
 * enseñar); un refresco fallido deja los datos viejos en pantalla y avisa en una
 * cinta. En campo, leer un dato de hace dos minutos es mucho mejor que quedarse
 * con la pantalla en blanco.
 *
 * El filtro y la búsqueda no vuelven a pedir nada al servidor: la lista de Core
 * llega entera y `CotizacionesRules` la filtra en memoria.
 */
class CotizacionesViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = CotizacionesRepository(app.applicationContext)

    private val _state = MutableStateFlow(CargaUiState<List<CotizacionResumenDto>>())
    val state: StateFlow<CargaUiState<List<CotizacionResumenDto>>> = _state

    private val _filtro = MutableStateFlow(CotizacionesRules.Filtro.TODAS)
    val filtro: StateFlow<CotizacionesRules.Filtro> = _filtro

    /** La sección elegida en el módulo; null = todas. En una sala la fija la pantalla. */
    private val _area = MutableStateFlow<CotizacionesRules.Area?>(null)
    val area: StateFlow<CotizacionesRules.Area?> = _area

    private val _consulta = MutableStateFlow("")
    val consulta: StateFlow<String> = _consulta

    private var arrancado = false

    /**
     * La primera carga la dispara la pantalla, y solo una vez: girar el
     * teléfono no vuelve a pedirlo todo.
     */
    fun arrancar() {
        if (arrancado) return
        arrancado = true
        lanzar(refresco = false)
    }

    fun refrescar() = lanzar(refresco = true)

    fun reintentar() = lanzar(refresco = _state.value.hayDatos)

    fun descartarAviso() = _state.update { it.copy(avisoRefresco = null) }

    fun cambiarFiltro(nuevo: CotizacionesRules.Filtro) { _filtro.value = nuevo }

    fun cambiarArea(nueva: CotizacionesRules.Area?) { _area.value = nueva }

    fun buscar(texto: String) { _consulta.value = texto }

    private fun lanzar(refresco: Boolean) {
        _state.update {
            if (refresco) it.copy(refrescando = true, avisoRefresco = null)
            else it.copy(cargando = true, error = null, avisoRefresco = null)
        }
        viewModelScope.launch {
            try {
                val datos = repo.todas()
                _state.update {
                    it.copy(
                        cargando = false,
                        refrescando = false,
                        datos = datos,
                        error = null,
                        avisoRefresco = null,
                    )
                }
            } catch (e: Throwable) {
                val mensaje = e.toUserMessage("No se pudieron cargar las cotizaciones")
                _state.update {
                    if (it.hayDatos) {
                        it.copy(cargando = false, refrescando = false, avisoRefresco = mensaje)
                    } else {
                        it.copy(cargando = false, refrescando = false, error = mensaje)
                    }
                }
            }
        }
    }
}

/**
 * Una cotización por dentro: cliente, importes, partidas agrupadas, términos y
 * quién intervino. Más el PDF, decir que ya salió y, a dirección, aprobarla.
 */
data class CotizacionDetalleUiState(
    val cargando: Boolean = true,
    val refrescando: Boolean = false,
    /** Primera carga fallida: no hay nada que enseñar. */
    val error: String? = null,
    val cotizacion: CotizacionDetalleDto? = null,
    /** Refresco fallido con el detalle viejo todavía en pantalla. */
    val avisoRefresco: String? = null,
    val descargandoPdf: Boolean = false,
    val errorPdf: String? = null,
    /** El PDF ya bajado, abierto dentro de la app (Guardar · Compartir · Abrir con…). */
    val pdfAbierto: PdfDeCotizacion? = null,
    val enviandoAccion: Boolean = false,
    /** Lo que contestó el servidor: el diálogo se queda abierto para que se lea. */
    val errorAccion: String? = null,
    val avisoAccion: String? = null,
    /** «¿Para qué es?» (8.2): null mientras carga; solo se pide si el servidor dice `faltaDestino`. */
    val opcionesDestino: OpcionesMandarA? = null,
    val errorOpcionesDestino: String? = null,
    /** A quién se la puedes pasar: null mientras carga; se pide al abrir esa hoja. */
    val companeros: List<mx.nexara.mobile.nativeapp.data.api.CotizacionCompaneroDto>? = null,
    val errorCompaneros: String? = null,
    /** A quién se le puede pedir apoyo: null mientras carga. */
    val asignables: List<mx.nexara.mobile.nativeapp.data.api.PersonaAsignableDto>? = null,
    val errorAsignables: String? = null,
) {
    val hayDatos: Boolean get() = cotizacion != null
}

/** El PDF en la caché, con el folio por nombre de archivo y por título del visor. */
data class PdfDeCotizacion(val archivo: File, val titulo: String)

class CotizacionDetalleViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = CotizacionesRepository(app.applicationContext)

    /** Quien no reparte trabajo no ve «Pedirle apoyo a alguien»: el servidor le contestaría que no. */
    val puedeAsignar: Boolean = mx.nexara.mobile.nativeapp.data.AuthRepository(app.applicationContext).loadSession()
        ?.let { CotizacionSeguimientoRules.puedeAsignar(it.isSuperAdmin, it.permissions, it.roleKey) } ?: false

    private val _state = MutableStateFlow(CotizacionDetalleUiState())
    val state: StateFlow<CotizacionDetalleUiState> = _state

    private var cotizacionId: Long = 0L

    fun cargar(id: Long, refresco: Boolean = false) {
        cotizacionId = id
        _state.update {
            if (refresco) it.copy(refrescando = true, avisoRefresco = null)
            else it.copy(cargando = true, error = null, avisoRefresco = null)
        }
        viewModelScope.launch {
            try {
                val detalle = repo.detalle(id)
                _state.update {
                    it.copy(
                        cargando = false,
                        refrescando = false,
                        cotizacion = detalle,
                        error = null,
                        avisoRefresco = null,
                    )
                }
            } catch (e: Throwable) {
                val mensaje = e.toUserMessage("No se pudo abrir la cotización")
                _state.update {
                    if (it.hayDatos) {
                        it.copy(cargando = false, refrescando = false, avisoRefresco = mensaje)
                    } else {
                        it.copy(cargando = false, refrescando = false, error = mensaje)
                    }
                }
            }
        }
    }

    fun refrescar() {
        if (cotizacionId > 0L) cargar(cotizacionId, refresco = true)
    }

    fun descartarAviso() = _state.update { it.copy(avisoRefresco = null) }

    fun limpiarErrorPdf() = _state.update { it.copy(errorPdf = null) }

    fun cerrarPdf() = _state.update { it.copy(pdfAbierto = null) }

    fun limpiarAccion() = _state.update { it.copy(errorAccion = null, avisoAccion = null) }

    /** Se piden una vez y solo si hacen falta; un fallo se dice y se puede reintentar. */
    fun cargarOpcionesDestino() {
        if (_state.value.opcionesDestino != null) return
        _state.update { it.copy(errorOpcionesDestino = null) }
        viewModelScope.launch {
            try {
                val opciones = repo.opcionesDestino()
                _state.update { it.copy(opcionesDestino = opciones) }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(errorOpcionesDestino = e.toUserMessage("No se pudieron cargar los proyectos")) }
            }
        }
    }

    /**
     * Con [destino] (8.2), primero la manda a su proyecto o cliente y luego la marca. Si lo segundo falla, el
     * destino ya quedó: al releer el servidor ya no lo pide y basta con volver a intentar.
     */
    fun marcarEnviada(medio: CotizacionesRules.MedioEnvio, destino: DestinoCotizacionElegido?, onListo: () -> Unit) = accion(
        hecho = CotizacionesRules.AVISO_ENVIADA,
        fallo = "No se pudo marcar como enviada",
        onListo = onListo,
    ) {
        destino?.let { repo.mandarA(cotizacionId, it) }
        repo.marcarEnviada(cotizacionId, medio.clave)
    }

    /** Si el correo no sale, el servidor no cambia el estado: se lee el motivo y se vuelve a intentar. */
    fun enviarPorCorreo(para: String, copias: String, mensaje: String, destino: DestinoCotizacionElegido?, onListo: () -> Unit) = accion(
        hecho = CotizacionesRules.AVISO_CORREO,
        fallo = "No se pudo enviar el correo",
        onListo = onListo,
    ) {
        destino?.let { repo.mandarA(cotizacionId, it) }
        repo.enviarPorCorreo(
            cotizacionId,
            mx.nexara.mobile.nativeapp.data.api.EnviarCotizacionBody(
                email = para.trim(),
                cc = EditarCotizacionRules.copias(copias).validas.takeIf { it.isNotEmpty() },
                message = mensaje.trim().takeIf { it.isNotEmpty() },
            ),
        )
    }

    /** Como la web: queda ganada y se crea su proyecto. Si el proyecto no se pudo crear, el aviso dice por qué. */
    fun ganar(medio: CotizacionesRules.MedioAceptacion, destino: DestinoCotizacionElegido?, onListo: () -> Unit) = accionConAviso(
        fallo = "No se pudo marcar la cotización como ganada",
        onListo = onListo,
    ) {
        destino?.let { repo.mandarA(cotizacionId, it) }
        CotizacionesRules.avisoDeGanada(repo.ganar(cotizacionId, medio.clave))
    }

    /** La ganada que se quedó sin proyecto: el mismo `ganar`, que si ya existe lo devuelve en vez de duplicarlo. */
    fun crearProyecto(onListo: () -> Unit) = accionConAviso("No se pudo crear el proyecto", onListo) {
        CotizacionSeguimientoRules.avisoDeProyecto(repo.ganar(cotizacionId))
    }

    fun cambiarSeccion(area: CotizacionesRules.Area, onListo: () -> Unit) =
        accion(CotizacionesRules.avisoDeArea(area), "No se pudo cambiar la sección", onListo) { repo.cambiarArea(cotizacionId, area) }

    fun perder(motivo: String, onListo: () -> Unit) =
        accion(CotizacionSeguimientoRules.AVISO_PERDIDA, "No se pudo marcar como perdida", onListo) { repo.rechazar(cotizacionId, motivo) }

    fun descartar(motivo: String, onListo: () -> Unit) =
        accion(CotizacionSeguimientoRules.AVISO_DESCARTADA, "No se pudo descartar", onListo) { repo.rechazar(cotizacionId, motivo) }

    fun revisar(onListo: () -> Unit) =
        accion(CotizacionSeguimientoRules.AVISO_REVISADA, "No se pudo marcar como revisada", onListo) { repo.revisar(cotizacionId) }

    fun retomar(onListo: () -> Unit) =
        accion(CotizacionSeguimientoRules.AVISO_RETOMADA, "No se pudo retomar", onListo) { repo.retomar(cotizacionId) }

    fun pasar(destinatarioId: Long, nota: String, onListo: () -> Unit) =
        accion(CotizacionSeguimientoRules.AVISO_PASADA, "No se pudo pasar a tu compañero", onListo) {
            repo.pasar(cotizacionId, destinatarioId, nota)
        }

    fun pedirAprobacion() = accionConAviso("No se pudo pedir la aprobación", onListo = {}) {
        CotizacionAprobacionRules.aviso(repo.pedirAprobacion(cotizacionId))
    }

    fun pedirApoyo(userId: Long, nota: String, onListo: () -> Unit) =
        accion(CotizacionSeguimientoRules.AVISO_APOYO, "No se pudo pedir el apoyo", onListo) { repo.pedirApoyo(cotizacionId, userId, nota) }

    fun cargarAsignables() {
        _state.update { it.copy(asignables = null, errorAsignables = null) }
        viewModelScope.launch {
            try {
                val lista = repo.asignables().sortedBy { it.nombre.lowercase() }
                _state.update { it.copy(asignables = lista) }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(errorAsignables = e.toUserMessage("No se pudo traer a tu gente")) }
            }
        }
    }

    fun cargarCompaneros() {
        _state.update { it.copy(companeros = null, errorCompaneros = null) }
        viewModelScope.launch {
            try {
                val lista = repo.companeros()
                _state.update { it.copy(companeros = lista) }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(errorCompaneros = e.toUserMessage("No se pudo leer a quién se la puedes pasar")) }
            }
        }
    }

    /** El estado lo decide el servidor: se relee en vez de adivinarlo, y un error deja todo como estaba. */
    private fun accion(hecho: String, fallo: String, onListo: () -> Unit, bloque: suspend () -> Unit) =
        accionConAviso(fallo, onListo) { bloque(); hecho }

    /** [bloque] devuelve el aviso de lo que quedó hecho. */
    private fun accionConAviso(fallo: String, onListo: () -> Unit, bloque: suspend () -> String) {
        if (cotizacionId <= 0L || _state.value.enviandoAccion) return
        _state.update { it.copy(enviandoAccion = true, errorAccion = null) }
        viewModelScope.launch {
            try {
                val hecho = bloque()
                _state.update { it.copy(enviandoAccion = false, avisoAccion = hecho) }
                onListo()
                cargar(cotizacionId, refresco = true)
            } catch (e: Throwable) {
                _state.update { it.copy(enviandoAccion = false, errorAccion = e.toUserMessage(fallo)) }
            }
        }
    }

    /**
     * Descarga el PDF y lo abre **dentro de la app** (`DocumentoDialog`), con
     * Guardar, Compartir y Abrir con….
     *
     * Antes se mandaba a otra app con `ACTION_VIEW`: sin lector de PDF instalado
     * no pasaba nada y no había forma de guardarla ni de mandarla por WhatsApp
     * (Adam, 07-10). El archivo se llama como el folio, con `.pdf` forzado
     * aunque el folio lleve punto («NEX-1-JA.CE-R2.pdf»): en Descargas o en un
     * chat, «NEX-LJ75100126-0007.pdf» dice qué es, y «cotizacion-482.pdf» no.
     *
     * Un fallo aquí no toca el detalle que está en pantalla: se avisa aparte,
     * porque no poder bajar el PDF no invalida lo que se está leyendo.
     */
    fun abrirPdf() = bajarPdf(interno = false)

    /** Costo, markup y precio. La API responde 403 si el rol no ve costos. */
    fun abrirPdfInterno() = bajarPdf(interno = true)

    private fun bajarPdf(interno: Boolean) {
        val id = cotizacionId
        if (id <= 0L || _state.value.descargandoPdf) return
        _state.update { it.copy(descargandoPdf = true, errorPdf = null) }
        viewModelScope.launch {
            try {
                val bytes = if (interno) repo.pdfInterno(id) else repo.pdf(id)
                val app = getApplication<Application>()
                val folio = _state.value.cotizacion?.folio
                val nombre = CotizacionesRules.nombreArchivoPdf(id, folio, interno)
                val archivo = withContext(Dispatchers.IO) { guardarEnCache(app, nombre, bytes, "pdf") }
                val titulo = CotizacionesRules.tituloPdf(folio, interno)
                _state.update { it.copy(descargandoPdf = false, pdfAbierto = PdfDeCotizacion(archivo, titulo)) }
            } catch (e: Throwable) {
                _state.update {
                    it.copy(
                        descargandoPdf = false,
                        errorPdf = e.toUserMessage(
                            if (interno) "No se pudo abrir el PDF interno" else "No se pudo abrir el PDF de la cotización",
                        ),
                    )
                }
            }
        }
    }
}
