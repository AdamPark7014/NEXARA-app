package mx.nexara.mobile.nativeapp.ui.console.ventas

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.ClienteReconocidoDto
import mx.nexara.mobile.nativeapp.data.api.EmbudoDto
import mx.nexara.mobile.nativeapp.data.api.NuevoProspectoBody
import mx.nexara.mobile.nativeapp.data.api.ProspectoDto
import mx.nexara.mobile.nativeapp.data.api.ProspectoMandadoDto
import mx.nexara.mobile.nativeapp.data.api.ProspectosDto
import mx.nexara.mobile.nativeapp.data.api.ResumenVentasDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.VentasRepository

data class VentasUiState(
    val seccion: VentasRules.Seccion = VentasRules.Seccion.PROSPECTOS,
    val vista: VentasRules.Vista = VentasRules.Vista.MIOS,
    val estado: VentasRules.Estado = VentasRules.Estado.ABIERTOS,
    val buscar: String = "",
    val resumen: ResumenVentasDto? = null,
    /** null = no se ha cargado con los filtros de ahora. */
    val prospectos: ProspectosDto? = null,
    val embudo: EmbudoDto? = null,
    val cargando: Boolean = false,
    val refrescando: Boolean = false,
    val error: String? = null,
    /** Lo que salió bien o mal tras un toque: se muestra una vez y se borra. */
    val aviso: String? = null,
    /** El prospecto u oportunidad que está guardando un cambio: sus botones esperan (doble toque). */
    val ocupado: Long? = null,
    /** Una hoja (alta, convertir, motivo, mandar) guardando. */
    val guardando: Boolean = false,
    val errorHoja: String? = null,
) {
    val veEquipo: Boolean get() = resumen?.veEquipo == true || prospectos?.veEquipo == true || embudo?.veEquipo == true
}

/**
 * Ventas: prospectos (Míos, Sin dueño, Equipo) y el embudo. Cada cambio pide señal: no hay cola, porque tomar un
 * prospecto o moverlo de etapa lo decide quien llega primero al servidor.
 */
class VentasViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = VentasRepository(app.applicationContext)
    // Dirección y externas no prospectan: abren viendo al equipo (web 71740c6).
    private val _state = MutableStateFlow(
        VentasUiState(
            vista = runCatching { mx.nexara.mobile.nativeapp.data.AuthRepository(app.applicationContext).loadSession() }.getOrNull()
                .let { u -> VentasRules.vistaInicial(mx.nexara.mobile.nativeapp.access.PlatformAccounts.sinActividades(u?.email, u?.roleKey)) },
        ),
    )
    val state: StateFlow<VentasUiState> = _state
    private var arrancado = false
    private var carga: Job? = null
    private var busqueda: Job? = null

    fun arrancar() {
        if (arrancado) return
        arrancado = true
        cargarResumen()
        cargar(refresco = false)
    }

    fun refrescar() {
        cargarResumen()
        cargar(refresco = true)
    }

    fun avisoVisto() = _state.update { it.copy(aviso = null) }

    fun cambiarSeccion(s: VentasRules.Seccion) {
        if (s == _state.value.seccion) return
        _state.update { it.copy(seccion = s, error = null) }
        cargar(refresco = false)
    }

    fun cambiarVista(v: VentasRules.Vista) {
        if (v == _state.value.vista) return
        _state.update { it.copy(vista = v, prospectos = null, embudo = null, error = null) }
        cargar(refresco = false)
    }

    fun cambiarEstado(e: VentasRules.Estado) {
        if (e == _state.value.estado) return
        _state.update { it.copy(estado = e, prospectos = null, error = null) }
        cargar(refresco = false)
    }

    /** La búsqueda espera a que dejes de teclear: no un viaje al servidor por letra. */
    fun buscar(texto: String) {
        _state.update { it.copy(buscar = texto) }
        busqueda?.cancel()
        busqueda = viewModelScope.launch {
            delay(300)
            cargar(refresco = true)
        }
    }

    private fun cargarResumen() {
        viewModelScope.launch {
            // Las cifras son de adorno: si fallan, la lista dice qué pasó.
            runCatching { repo.resumen() }.getOrNull()?.let { r -> _state.update { it.copy(resumen = r) } }
        }
    }

    private fun cargar(refresco: Boolean) {
        val s = _state.value
        carga?.cancel()
        _state.update { if (refresco) it.copy(refrescando = true) else it.copy(cargando = true, error = null) }
        carga = viewModelScope.launch {
            try {
                if (s.seccion == VentasRules.Seccion.EMBUDO) {
                    val e = repo.embudo(VentasRules.vistaDelEmbudo(s.vista).api)
                    _state.update { it.copy(embudo = e) }
                } else {
                    val p = repo.prospectos(s.vista.api, s.estado.api, s.buscar)
                    _state.update { it.copy(prospectos = p) }
                }
                _state.update { it.copy(cargando = false, refrescando = false, error = null) }
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                val msg = e.toUserMessage("No se pudo cargar Ventas")
                _state.update { st ->
                    val hayDatos = if (st.seccion == VentasRules.Seccion.EMBUDO) st.embudo != null else st.prospectos != null
                    st.copy(cargando = false, refrescando = false, error = if (hayDatos) null else msg, aviso = if (hayDatos) msg else st.aviso)
                }
            }
        }
    }

    /** Un cambio de un toque sobre un prospecto u oportunidad. Si alguien se adelantó, la lista se recarga y lo dice. */
    private fun unToque(id: Long, listo: String, onOk: () -> Unit = {}, hacer: suspend () -> Unit) {
        if (_state.value.ocupado != null) return
        _state.update { it.copy(ocupado = id) }
        viewModelScope.launch {
            try {
                hacer()
                _state.update { it.copy(ocupado = null, aviso = listo) }
                onOk()
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                _state.update { it.copy(ocupado = null, aviso = e.toUserMessage("No se pudo guardar")) }
            }
            refrescar()
        }
    }

    /** Lo tomado pasa a «Míos»: ahí sigue el trabajo. */
    fun tomar(p: ProspectoDto) = unToque(p.id, "${VentasRules.quienEs(p)} queda a tu nombre.", onOk = {
        _state.update { it.copy(vista = VentasRules.Vista.MIOS, prospectos = null) }
    }) { repo.tomar(p.id) }

    fun reabrir(p: ProspectoDto) = unToque(p.id, "Prospecto reabierto.") { repo.cambiarProspecto(p.id, "reabrir") }

    fun moverOportunidad(id: Long, titulo: String?, etapa: String) =
        unToque(id, if (etapa == "WON") "Ganada: ${titulo.orEmpty()}." else "Movida a «${VentasRules.etiquetaEtapa(etapa)}».") {
            repo.moverOportunidad(id, etapa)
        }

    /** Las hojas: un toque a la vez, el error se queda en la hoja y al terminar se cierra y se recarga. */
    private fun enHoja(predeterminado: String, listo: (Any?) -> String, onListo: (Any?) -> Unit, hacer: suspend () -> Any?) {
        if (_state.value.guardando) return
        _state.update { it.copy(guardando = true, errorHoja = null) }
        viewModelScope.launch {
            try {
                val r = hacer()
                _state.update { it.copy(guardando = false, aviso = listo(r)) }
                onListo(r)
                refrescar()
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                _state.update { it.copy(guardando = false, errorHoja = e.toUserMessage(predeterminado)) }
            }
        }
    }

    fun limpiarErrorHoja() = _state.update { it.copy(errorHoja = null) }

    fun crearProspecto(datos: NuevoProspectoBody, onListo: () -> Unit) {
        VentasRules.faltaEnProspecto(datos.nombre, datos.empresa, datos.telefono, datos.correo)?.let { f ->
            _state.update { it.copy(errorHoja = f) }
            return
        }
        enHoja("No se pudo guardar el prospecto", { "Prospecto guardado a tu nombre." }, {
            _state.update { it.copy(vista = VentasRules.Vista.MIOS, estado = VentasRules.Estado.ABIERTOS, seccion = VentasRules.Seccion.PROSPECTOS, prospectos = null) }
            onListo()
        }) {
            repo.crearProspecto(
                datos.copy(
                    nombre = datos.nombre.trim(),
                    empresa = datos.empresa.trim(),
                    telefono = datos.telefono.trim(),
                    correo = datos.correo.trim(),
                    notas = datos.notas.trim(),
                ),
            )
        }
    }

    fun convertir(p: ProspectoDto, titulo: String, valor: String, cierre: String, onListo: () -> Unit) {
        VentasRules.faltaEnOportunidad(titulo, valor)?.let { f -> _state.update { it.copy(errorHoja = f) }; return }
        val monto = VentasRules.monto(valor) ?: 0.0
        enHoja("No se pudo crear la oportunidad", { "Oportunidad creada en «Primer contacto»." }, { onListo() }) {
            repo.convertir(p.id, titulo, monto, cierre)
        }
    }

    fun perderProspecto(p: ProspectoDto, motivo: String, onListo: () -> Unit) {
        VentasRules.faltaEnMotivo(motivo)?.let { f -> _state.update { it.copy(errorHoja = f) }; return }
        enHoja("No se pudo guardar", { "Prospecto marcado como perdido." }, { onListo() }) {
            repo.cambiarProspecto(p.id, "perder", motivo.trim())
        }
    }

    fun perderOportunidad(id: Long, motivo: String, onListo: () -> Unit) {
        VentasRules.faltaEnMotivo(motivo)?.let { f -> _state.update { it.copy(errorHoja = f) }; return }
        enHoja("No se pudo guardar", { "Oportunidad marcada como perdida." }, { onListo() }) {
            repo.moverOportunidad(id, "LOST", motivo.trim())
        }
    }

    fun mandar(p: ProspectoDto, c: ClienteReconocidoDto, titulo: String, onListo: (ProspectoMandadoDto) -> Unit) {
        VentasRules.faltaEnMandar(c.vertiente, titulo)?.let { f -> _state.update { it.copy(errorHoja = f) }; return }
        val clienteId = c.id ?: return
        enHoja(
            "No se pudo mandar el prospecto",
            { r -> VentasRules.avisoMandado(c.vertiente, c.nombre, (r as? ProspectoMandadoDto)?.folio) },
            { r -> (r as? ProspectoMandadoDto)?.let(onListo) },
        ) { repo.mandar(p.id, c.vertiente.orEmpty(), clienteId, titulo) }
    }
}
