package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.console.util.NxRenglonFicha
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import mx.nexara.mobile.nativeapp.ui.console.util.con
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.Icons
import androidx.compose.material3.IconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.DropdownMenu
import androidx.compose.foundation.layout.Spacer
import android.app.Application
import android.widget.Toast
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.platform.LocalContext
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.ProyectoDocumentoDto
import mx.nexara.mobile.nativeapp.ui.common.DocumentoDialog
import mx.nexara.mobile.nativeapp.ui.common.mimeDeArchivo
import mx.nexara.mobile.nativeapp.ui.util.downloadAuthedToCache
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ProyectoDetalleDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.clients.ClientsRepository
import mx.nexara.mobile.nativeapp.data.console.CoreExtrasRepository
import mx.nexara.mobile.nativeapp.data.console.NuevoProyectoRepository
import mx.nexara.mobile.nativeapp.ui.console.historial.HistorialRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterBar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.NxUi
import mx.nexara.mobile.nativeapp.data.api.ProyectoExpedienteDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoPlaneacionDto

data class ProyectoDetalleUiState(
    val cargando: Boolean = true,
    val refrescando: Boolean = false,
    val error: String? = null,
    val proyecto: ProyectoDetalleDto? = null,
    val cambiando: Boolean = false,
    val errorCambio: String? = null,
    /** Fecha esperada (3.11) y reparto por persona (3.5). Se lee aparte: si falla, la ficha sigue. */
    val planeacion: ProyectoPlaneacionDto? = null,
    /** Flujo del prospecto al cierre (3.1) y diseños con su actividad (3.16). Igual: opcional. */
    val expediente: ProyectoExpedienteDto? = null,
    /** «Dinero del proyecto»: solo si la API deja ver costos (si contesta 403, la tarjeta no sale). */
    val dinero: mx.nexara.mobile.nativeapp.data.api.CostosProyectoDto? = null,
    /** «Pasar a Comercial»: solo dirección general (el mismo permiso que eliminar); sin respuesta no se ofrece. */
    val puedePasarAComercial: Boolean = false,
    /** Ya pasó: lo que se dice antes de salir de la ficha. */
    val pasado: String? = null,
)

class ProyectoDetalleViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = CoreExtrasRepository(app.applicationContext)
    private val auth = AuthRepository(app.applicationContext)
    private val altas = NuevoProyectoRepository(app.applicationContext)

    private val _state = MutableStateFlow(ProyectoDetalleUiState())
    val state: StateFlow<ProyectoDetalleUiState> = _state

    /** Lo mismo que pide el servidor para cambiarlo; si no le toca, ni se ofrece. */
    fun puedeCambiar(p: ProyectoDetalleDto): Boolean =
        auth.loadSession()?.let { u -> QuienMueveProyectosRules.loCambia(u.isSuperAdmin, u.permissions, p.miPapel?.gestiona) } ?: false

    /** Quien mira: en «Lo que le toca a cada quien» va primero y se llama «Tú». */
    val yo: Long? get() = auth.loadSession()?.id

    fun cargar(id: Long, refresco: Boolean = false) {
        _state.update { if (refresco) it.copy(refrescando = true) else it.copy(cargando = true, error = null) }
        // En paralelo con la ficha y sin tumbarla: una API vieja o sin permiso de consola solo no los pinta.
        viewModelScope.launch {
            runCatching { repo.planeacionProyecto(id) }.onSuccess { r -> _state.update { it.copy(planeacion = r) } }
        }
        viewModelScope.launch {
            runCatching { repo.expedienteProyecto(id) }.onSuccess { r -> _state.update { it.copy(expediente = r) } }
        }
        viewModelScope.launch {
            runCatching { ClientsRepository(getApplication()).permissions() }
                .onSuccess { r -> _state.update { it.copy(puedePasarAComercial = r.puedeEliminar) } }
        }
        viewModelScope.launch {
            runCatching { repo.costosProyecto(id) }.onSuccess { r -> _state.update { it.copy(dinero = r) } }
        }
        viewModelScope.launch {
            try {
                val p = repo.proyecto(id)
                _state.update { it.copy(cargando = false, refrescando = false, proyecto = p, error = null) }
            } catch (e: Throwable) {
                _state.update {
                    it.copy(cargando = false, refrescando = false, error = e.toUserMessage("No se pudo abrir el proyecto"))
                }
            }
        }
    }

    /** Lo que devolvió «Editar el plan»: la ficha se pinta con eso, sin otra vuelta al servidor. */
    fun actualizado(p: ProyectoDetalleDto) = _state.update { it.copy(proyecto = p) }

    fun planeacionGuardada(p: ProyectoPlaneacionDto) = _state.update { it.copy(planeacion = p) }

    fun pasarAComercial(id: Long) {
        if (_state.value.cambiando) return
        _state.update { it.copy(cambiando = true, errorCambio = null) }
        viewModelScope.launch {
            try {
                val r = altas.pasarAComercial(id)
                _state.update { it.copy(cambiando = false, pasado = ProyectoDetalleRules.avisoDeComercial(r)) }
            } catch (e: Throwable) {
                _state.update { it.copy(cambiando = false, errorCambio = e.toUserMessage("No se pudo pasar el proyecto a Comercial")) }
            }
        }
    }

    fun cambiarEstado(id: Long, estado: String, motivo: String?, fechaDeEntrega: String? = null) {
        if (_state.value.cambiando) return
        _state.update { it.copy(cambiando = true, errorCambio = null) }
        viewModelScope.launch {
            try {
                val p = repo.cambiarEstadoProyecto(id, estado, motivo, fechaDeEntrega)
                _state.update { it.copy(cambiando = false, proyecto = p) }
            } catch (e: Throwable) {
                _state.update { it.copy(cambiando = false, errorCambio = e.toUserMessage("No se pudo cambiar el estado")) }
            }
        }
    }
}

/**
 * Un proyecto completo. Cada actividad abre su detalle.
 *
 * @param onOpenHistorial abre el Historial del proyecto (quién cambió qué y las notas del equipo)
 *   con el título como referencia; `null` = no se ofrece.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ProyectoDetalleScreen(
    proyectoId: Long,
    onOpenActivity: (Long, String?) -> Unit,
    onOpenHistorial: ((String?) -> Unit)? = null,
    /** «Nueva actividad» del siguiente paso, con el proyecto ya elegido; `null` = no se ofrece. */
    onNuevaActividad: (() -> Unit)? = null,
    /** «Siguiente paso: facturar» abre la cotización; `null` = no se ofrece. */
    onAbrirCotizacion: ((Long) -> Unit)? = null,
    /** El proyecto ya no existe como tal: regresa a la lista. */
    onSalir: () -> Unit = {},
    vm: ProyectoDetalleViewModel = viewModel(),
) {
    val state by vm.state.collectAsState()
    var seccionNombre by rememberSaveable { mutableStateOf(ProyectoDetalleRules.Seccion.RESUMEN.name) }
    var accionPedida by remember { mutableStateOf<ProyectoDetalleRules.AccionDeEstado?>(null) }
    var preguntaComercial by remember { mutableStateOf(false) }
    /** «Asignar <paso>» abierto (levantamiento, planos…), o null. */
    var pasoAsignando by remember { mutableStateOf<String?>(null) }
    var nuevaActividad by remember { mutableStateOf(false) }
    /** «Editar el plan» abierto: entero o en un solo grupo (como la página del proyecto en la web). */
    var editando by rememberSaveable { mutableStateOf(false) }
    var seccionAEditar by rememberSaveable { mutableStateOf<EdicionProyectoRules.Seccion?>(null) }
    var planeando by rememberSaveable { mutableStateOf(false) }
    val hoy = remember { NxFormat.hoyMexico().toString() }
    val hoyFecha = remember { NxFormat.hoyMexico() }

    // Documentos del proyecto: se bajan con la sesión a la caché y se ven en el visor de la app.
    val contexto = LocalContext.current
    val scope = rememberCoroutineScope()
    var docAbriendoId by remember { mutableStateOf<Long?>(null) }
    var docAbierto by remember { mutableStateOf<Pair<ProyectoDocumentoDto, File>?>(null) }
    fun abrirDocumento(d: ProyectoDocumentoDto) {
        val url = d.fileUrl?.takeIf { it.isNotBlank() } ?: return
        if (docAbriendoId != null) return
        scope.launch {
            docAbriendoId = d.id ?: -1L
            try {
                val archivo = withContext(Dispatchers.IO) { downloadAuthedToCache(contexto, url, ProyectoDetalleRules.nombreDeArchivo(d)) }
                docAbierto = d to archivo
            } catch (e: Exception) {
                Toast.makeText(contexto, e.toUserMessage("No se pudo abrir el documento"), Toast.LENGTH_SHORT).show()
            } finally {
                docAbriendoId = null
            }
        }
    }
    docAbierto?.let { (d, archivo) ->
        DocumentoDialog(
            archivo = archivo,
            titulo = d.nombre?.trim().orEmpty().ifEmpty { "Documento" },
            mime = mimeDeArchivo(archivo.name),
            onClose = { docAbierto = null },
        )
    }

    LaunchedEffect(proyectoId) { vm.cargar(proyectoId) }
    if (nuevaActividad || pasoAsignando != null) {
        HojaAsignarPaso(
            proyectoId = proyectoId,
            proyecto = state.proyecto?.title,
            paso = pasoAsignando,
            onCerrar = {
                pasoAsignando = null
                nuevaActividad = false
            },
            onAsignado = {
                pasoAsignando = null
                nuevaActividad = false
                vm.cargar(proyectoId, refresco = true)
            },
        )
    }

    state.proyecto?.takeIf { editando }?.let { p ->
        EdicionProyectoHoja(
            proyecto = p,
            seccion = seccionAEditar,
            onCambio = vm::actualizado,
            onCerrar = { editando = false },
        )
    }

    state.planeacion?.takeIf { planeando }?.let { plan ->
        PlaneacionHoja(proyectoId, plan, onCambio = vm::planeacionGuardada, onCerrar = { planeando = false })
    }

    NxScreenScaffold(isRefreshing = state.refrescando, onRefresh = { vm.cargar(proyectoId, refresco = true) }) {
        val p = state.proyecto
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            when {
                p == null && state.cargando -> item(key = "esqueleto") { NxSkeletonList(itemCount = 4) }
                p == null -> item(key = "error") {
                    NxErrorBlock(state.error ?: "No se pudo abrir el proyecto", onRetry = { vm.cargar(proyectoId) })
                }
                else -> {
                    val secciones = ProyectoDetalleRules.secciones(p)
                    val gestiona = ProyectoDetalleRules.gestiona(p)
                    val veDinero = ProyectoDetalleRules.veDinero(p)
                    // Editar pide lo mismo que cambiar el estado, y además llevar el proyecto.
                    val puedeEditar = vm.puedeCambiar(p)
                    val seccion = secciones.firstOrNull { it.name == seccionNombre } ?: ProyectoDetalleRules.Seccion.RESUMEN
                    // Un solo botón lleno en la ficha: el del paso que toca.
                    val hayPasoAsignable = gestiona && PasoAsignableRules.pasoActual(state.expediente?.flujo, p.activities.orEmpty().size) != null
                    item(key = "cabecera") {
                        Cabecera(
                            p = p,
                            hoy = hoy,
                            acciones = if (puedeEditar) ProyectoDetalleRules.accionesDeEstado(p.status) else emptyList(),
                            ocupado = state.cambiando,
                            error = state.errorCambio,
                            onAccion = { accionPedida = it },
                            onComercial = if (state.puedePasarAComercial) ({ preguntaComercial = true }) else null,
                            onEditar = if (puedeEditar) ({ seccionAEditar = null; editando = true }) else null,
                            discreta = hayPasoAsignable,
                        )
                    }
                    // Con el paso que toca abajo («Asignar levantamiento»), «programar el trabajo» pedía lo mismo dos veces.
                    ProyectoDetalleRules.siguientePaso(p)?.takeIf { gestiona && !(hayPasoAsignable && it.accion == ProyectoDetalleRules.AccionDePaso.ACTIVIDAD) }?.let { paso ->
                        item(key = "siguiente") {
                            val cotizacionId = p.cotizacion?.id
                            SiguientePasoTarjeta(
                                paso = paso,
                                discreta = hayPasoAsignable,
                                onAccion = when (paso.accion) {
                                    ProyectoDetalleRules.AccionDePaso.ACTIVIDAD -> onNuevaActividad
                                    ProyectoDetalleRules.AccionDePaso.FACTURAR ->
                                        if (cotizacionId != null && onAbrirCotizacion != null) ({ onAbrirCotizacion(cotizacionId) }) else null
                                    null -> null
                                },
                            )
                        }
                    }
                    // El paso que toca se asigna como actividad con gente e indicaciones (web 89e736cc4, 18-12-2026).
                    PasoAsignableRules.pasoActual(state.expediente?.flujo, p.activities.orEmpty().size)?.takeIf { gestiona }?.let { paso ->
                        item(key = "asignar-paso") {
                            val nombre = PasoAsignableRules.NOMBRE[paso].orEmpty().lowercase()
                            MoreTarjeta {
                                Column(
                                    Modifier.fillMaxWidth().padding(14.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Text("Toca: $nombre", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Slate)
                                    Text("Asigna a la gente y diles qué documentar; la IA te ayuda a redactarlo.", fontSize = 14.sp, color = NxUi.Fg2)
                                    NxPrimaryButton(text = "Asignar $nombre", onClick = { pasoAsignando = paso }, modifier = Modifier.padding(top = 4.dp))
                                }
                            }
                        }
                    }
                    item(key = "secciones") {
                        NxFilterBar(contentPadding = PaddingValues(horizontal = 0.dp)) {
                            secciones.forEach { s ->
                                NxFilterPill(
                                    label = s.etiqueta,
                                    // «Equipo 0» con gente trabajando sonaba a error; vacía, la pestaña ya dice qué falta. Como en iPhone.
                                    count = ProyectoDetalleRules.conteo(p, s)?.takeIf { it > 0 },
                                    selected = s == seccion,
                                    onClick = { seccionNombre = s.name },
                                )
                            }
                            onOpenHistorial?.takeIf { gestiona }?.let { abrir ->
                                NxFilterPill(
                                    label = "Historial",
                                    count = null,
                                    selected = false,
                                    onClick = { abrir(HistorialRules.referencia(null, p.title)) },
                                )
                            }
                        }
                    }
                    val conDisenos = seccion == ProyectoDetalleRules.Seccion.DOCUMENTOS &&
                        !state.expediente?.disenos.isNullOrEmpty()
                    if (ProyectoDetalleRules.conteo(p, seccion) == 0 && !conDisenos) {
                        item(key = "vacio-${seccion.name}") {
                            MoreTarjeta {
                                Text(ProyectoDetalleRules.vacio(seccion), fontSize = 14.sp, color = NxUi.Fg2)
                                EdicionProyectoRules.seccionDe(seccion)?.takeIf { puedeEditar }?.let { s ->
                                    NxSecondaryButton(
                                        text = s.agregar,
                                        onClick = { seccionAEditar = s; editando = true },
                                        modifier = Modifier.fillMaxWidth(),
                                    )
                                }
                            }
                        }
                    }
                    when (seccion) {
                        ProyectoDetalleRules.Seccion.RESUMEN -> {
                            val faltan = ProyectoPlanRules.faltantes(p)
                            if (faltan.isNotEmpty() && gestiona) {
                                item(key = "falta") {
                                    MoreTarjeta {
                                        Text(
                                            if (faltan.size == 1) "Al plan le falta 1 cosa" else "Al plan le faltan ${faltan.size} cosas",
                                            fontSize = 14.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = NxColors.Slate,
                                        )
                                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                            faltan.forEach { f ->
                                                NxFilterPill(
                                                    label = f.etiqueta,
                                                    count = null,
                                                    selected = false,
                                                    onClick = { seccionNombre = f.seccion.name },
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                            item(key = "resumen") { Resumen(p, veDinero) }
                            // Tarjetas de la maqueta (tanda 2): cronología por día, para cerrar, equipo y dinero.
                            val diaHoy = java.time.LocalDate.parse(hoy)
                            val crono = ProyectoResumenRules.cronologia(p.activities.orEmpty(), diaHoy, p.title)
                            if (crono.dias.isNotEmpty()) {
                                item(key = "cronologia-dia") {
                                    CronologiaPorDia(
                                        crono = crono,
                                        hoy = diaHoy,
                                        onVerTodos = { seccionNombre = ProyectoDetalleRules.Seccion.ACTIVIDADES.name },
                                        onAbrir = { onOpenActivity(it, null) },
                                    )
                                }
                            }
                            if (!ProyectoDetalleRules.cerrado(p.status)) {
                                item(key = "para-cerrar") {
                                    ParaCerrarTarjeta(ProyectoResumenRules.paraCerrar(p, diaHoy)) { ir ->
                                        seccionNombre = when (ir) {
                                            ProyectoResumenRules.Ir.REQUERIMIENTOS -> ProyectoDetalleRules.Seccion.REQUERIMIENTOS
                                            ProyectoResumenRules.Ir.ACTIVIDADES -> ProyectoDetalleRules.Seccion.ACTIVIDADES
                                            ProyectoResumenRules.Ir.DOCUMENTOS -> ProyectoDetalleRules.Seccion.DOCUMENTOS
                                        }.name
                                    }
                                }
                            }
                            if (gestiona) {
                                item(key = "equipo-papel") {
                                    EquipoYSuPapel(ProyectoResumenRules.equipo(p))
                                }
                            }
                            state.dinero?.takeIf { veDinero }?.let { d ->
                                item(key = "dinero") { DineroDelProyecto(ProyectoResumenRules.dinero(d)) }
                            }
                            // Con `tienePlan` la API manda la planeación completa; sin él, es una vieja y no se ofrece.
                            state.planeacion?.takeIf { puedeEditar && it.tienePlan != null && !ProyectoDetalleRules.cerrado(p.status) }?.let { plan ->
                                item(key = "planeacion") {
                                    NxGrupo {
                                        NxFila(
                                            principal = "Planeación",
                                            secundario = PlaneacionRules.detalleDeFila(plan),
                                            onClick = { planeando = true },
                                            separador = false,
                                        )
                                    }
                                }
                            }
                            ProyectoPlanRules.textoFechaEsperada(state.planeacion?.fechaEsperada)?.let { texto ->
                                item(key = "fecha-esperada") {
                                    MoreTarjeta { Text(texto, fontSize = 14.sp, color = NxUi.Fg2) }
                                }
                            }
                            val flujo = ProyectoPlanRules.pasosDelFlujo(state.expediente?.flujo)
                            if (flujo.isNotEmpty()) {
                                item(key = "flujo") {
                                    MoreTarjeta {
                                        Text("Del prospecto al cierre", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Slate)
                                        Cronologia(flujo)
                                    }
                                }
                            }
                        }
                        ProyectoDetalleRules.Seccion.CRONOGRAMA ->
                            items(ProyectoDetalleRules.etapasVivas(p.milestones), key = { "etapa-${it.id}" }) { e ->
                                Renglon(
                                    titulo = e.name.orEmpty(),
                                    detalle = listOfNotNull(
                                        ProyectosRules.fechaCorta(e.actualDate ?: e.plannedDate)?.let {
                                            if (ProyectoDetalleRules.etapaVencida(e.status, e.plannedDate, hoy)) "Venció el $it" else it
                                        },
                                        e.responsable?.nombre,
                                    ).joinToString(" · "),
                                    estado = ProyectoDetalleRules.etiquetaEtapa(e.status, e.plannedDate, hoy),
                                )
                            }
                        ProyectoDetalleRules.Seccion.ALCANCE ->
                            ProyectoDetalleRules.alcancePorTipo(p.scopeItems).forEach { (titulo, renglones) ->
                                item(key = "alcance-$titulo") { Subtitulo(titulo) }
                                items(renglones, key = { "alcance-${it.id}" }) { r ->
                                    Renglon(titulo = r.titulo.orEmpty(), detalle = r.detalle.orEmpty())
                                }
                            }
                        ProyectoDetalleRules.Seccion.REQUERIMIENTOS ->
                            items(p.requirements.orEmpty(), key = { "req-${it.id}" }) { r ->
                                Renglon(
                                    titulo = r.titulo.orEmpty(),
                                    detalle = listOfNotNull(ProyectosRules.fechaCorta(r.dueDate), r.responsable?.nombre).joinToString(" · "),
                                    estado = ProyectoDetalleRules.etiquetaRequerimiento(r.status),
                                )
                            }
                        ProyectoDetalleRules.Seccion.EQUIPO -> {
                            items(p.members.orEmpty(), key = { "miembro-${it.id}" }) { m ->
                                Renglon(
                                    titulo = m.user?.nombre.orEmpty(),
                                    detalle = ProyectoDetalleRules.etiquetaRol(m.rolEtiqueta, m.role),
                                )
                            }
                            // 3.5: lo que le toca a cada quien del plan y cuánto por día.
                            val reparto = state.planeacion?.reparto
                            val yo = vm.yo
                            val deCadaQuien = ProyectoPlanRules.repartoVisible(reparto, yo)
                            if (reparto != null && deCadaQuien.isNotEmpty() && !ProyectoDetalleRules.cerrado(p.status)) {
                                item(key = "reparto-titulo") {
                                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Subtitulo("Lo que le toca a cada quien")
                                        Text(ProyectoPlanRules.pieDelReparto(reparto), fontSize = 13.sp, color = NxUi.Fg2)
                                    }
                                }
                                items(deCadaQuien, key = { "reparto-${it.userId}" }) { x ->
                                    Renglon(
                                        titulo = if (x.userId == yo) "Tú" else x.nombre?.trim().orEmpty().ifEmpty { "Persona" },
                                        detalle = listOf(ProyectoPlanRules.horasDe(x), ProyectoPlanRules.partidasDe(x))
                                            .filter { it.isNotBlank() }
                                            .joinToString(" · "),
                                        estado = if (x.pasaLaJornada == true) "No cabe en su jornada" else null,
                                    )
                                }
                            }
                        }
                        ProyectoDetalleRules.Seccion.DOCUMENTOS -> {
                            items(p.documents.orEmpty(), key = { "doc-${it.id}" }) { d ->
                                // Un toque lo abre aquí mismo (visor con Guardar, Compartir y Abrir con…), sin ir a la computadora.
                                val abriendo = docAbriendoId != null && docAbriendoId == d.id
                                Renglon(
                                    titulo = d.nombre.orEmpty(),
                                    detalle = ProyectoDetalleRules.detalleDeDocumento(d, hoy = hoyFecha),
                                    estado = if (abriendo) "Abriendo…" else null,
                                    onClick = if (ProyectoDetalleRules.puedeAbrirDocumento(d) && docAbriendoId == null) {
                                        { abrirDocumento(d) }
                                    } else {
                                        null
                                    },
                                )
                            }
                            // 3.16: cada diseño de cámaras junto a la actividad de la que sale y su tiempo.
                            val disenos = state.expediente?.disenos.orEmpty().filter { it.id != null }
                            if (disenos.isNotEmpty()) {
                                item(key = "disenos-titulo") { Subtitulo("Planos y diseños") }
                                items(disenos, key = { "diseno-${it.id}" }) { d ->
                                    Renglon(
                                        titulo = d.nombre?.trim().orEmpty().ifEmpty { "Diseño ${d.id}" },
                                        detalle = listOfNotNull(
                                            ProyectoPlanRules.fraseActividadDelDiseno(d.actividad),
                                            d.hechoPor?.trim()?.ifEmpty { null }?.let { "Lo armó $it" },
                                        ).joinToString(" · "),
                                        onClick = d.actividad?.id?.let { id -> { onOpenActivity(id, null) } },
                                    )
                                }
                            }
                        }
                        ProyectoDetalleRules.Seccion.ACTIVIDADES -> {
                            if (gestiona) {
                                item(key = "act-nueva") {
                                    NxSecondaryButton(text = "Nueva actividad", onClick = { nuevaActividad = true }, modifier = Modifier.fillMaxWidth())
                                }
                            }
                            items(p.activities.orEmpty(), key = { "act-${it.id}" }) { a ->
                                Renglon(
                                    titulo = a.titulo?.trim()?.ifEmpty { null } ?: a.anNumber.orEmpty(),
                                    detalle = listOfNotNull(a.responsable?.nombre, a.branchName, ProyectosRules.fechaCorta(a.fechaEntregaEsperada)).joinToString(" · "),
                                    estado = a.estatus,
                                    onClick = a.id?.let { id -> { onOpenActivity(id, null) } },
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (preguntaComercial) {
        AlertDialog(
            onDismissRequest = { preguntaComercial = false },
            title = { Text("¿Pasar a Comercial?") },
            text = { Text(ProyectoDetalleRules.preguntaComercial(state.proyecto?.client?.name)) },
            confirmButton = {
                TextButton(
                    onClick = {
                        preguntaComercial = false
                        vm.pasarAComercial(proyectoId)
                    },
                    modifier = Modifier.heightIn(min = NxMedidas.Tactil),
                ) { Text("Pasar") }
            },
            dismissButton = {
                TextButton(onClick = { preguntaComercial = false }, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) { Text("Volver") }
            },
        )
    }
    state.pasado?.let { aviso ->
        AlertDialog(
            onDismissRequest = onSalir,
            title = { Text("Ya está en Comercial") },
            text = { Text(aviso) },
            confirmButton = {
                TextButton(onClick = onSalir, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) { Text("Listo") }
            },
        )
    }

    accionPedida?.let { accion ->
        DialogoAccion(
            accion = accion,
            hoy = hoy,
            onCancelar = { accionPedida = null },
            onConfirmar = { motivo, fecha ->
                accionPedida = null
                vm.cambiarEstado(proyectoId, accion.hacia, motivo, fecha)
            },
        )
    }
}

/** Estado, nombre, quién lo lleva, cliente, botones de estado y la cronología de etapas (como la cabecera de la web). */
@Composable
private fun Cabecera(
    p: ProyectoDetalleDto,
    hoy: String,
    acciones: List<ProyectoDetalleRules.AccionDeEstado>,
    ocupado: Boolean,
    error: String?,
    onAccion: (ProyectoDetalleRules.AccionDeEstado) -> Unit,
    /** «Pasar a Comercial»; `null` = quien mira no puede. */
    onComercial: (() -> Unit)? = null,
    /** «Editar el plan»; `null` = quien mira no lo lleva. */
    onEditar: (() -> Unit)? = null,
    /** Ya hay un botón lleno abajo, el del paso que toca. */
    discreta: Boolean = false,
) {
    MoreTarjeta {
        val principal = ProyectoDetalleRules.accionPrincipal(acciones, p.status, hayPaso = discreta)
        val enMenu = acciones.filter { it != principal }
        var menuAbierto by remember { mutableStateOf(false) }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            NxStatusChip(ProyectoDetalleRules.etiquetaEstado(p.status), tonoDeEstado(p.status))
            // El mismo atraso que dice la lista («Retrasado 6 días»): antes la ficha solo decía «En curso».
            ProyectoDetalleRules.chipDeSalud(p.status, p.resumen)?.let { (texto, tono) -> NxStatusChip(texto, tono) }
            Spacer(Modifier.weight(1f))
            if (enMenu.isNotEmpty() || onComercial != null) {
                Box {
                    IconButton(onClick = { menuAbierto = true }, enabled = !ocupado) {
                        Icon(Icons.Outlined.MoreHoriz, contentDescription = "Cambiar el estado del proyecto", tint = NxColors.BrandDark)
                    }
                    DropdownMenu(expanded = menuAbierto, onDismissRequest = { menuAbierto = false }) {
                        enMenu.forEach { a ->
                            DropdownMenuItem(
                                text = { Text(a.etiqueta, color = if (a.peligro) NxColors.DangerText else NxColors.Slate) },
                                onClick = { menuAbierto = false; onAccion(a) },
                            )
                        }
                        onComercial?.let {
                            DropdownMenuItem(
                                text = { Text("Pasar a Comercial", color = NxColors.Slate) },
                                onClick = { menuAbierto = false; it() },
                            )
                        }
                    }
                }
            }
        }
        Text(
            p.title?.trim()?.ifEmpty { null } ?: "Proyecto sin título",
            style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold),
            color = NxColors.Slate,
        )
        p.responsable?.nombre?.let { Text("$it · Responsable", fontSize = 14.sp, color = NxUi.Fg2) }
        p.client?.name?.takeIf { it.isNotBlank() }?.let { cliente ->
            val abrir = LocalAbrirFicha.current.clienteComercial.con(p.client?.salesClients?.firstOrNull()?.id)
            if (abrir != null) NxRenglonFicha("Cliente", cliente, onClick = abrir) else Text(cliente, fontSize = 14.sp, color = NxUi.Fg2)
        }
        principal?.let { a ->
            if (discreta) NxSecondaryButton(text = a.etiqueta, onClick = { onAccion(a) }, enabled = !ocupado, modifier = Modifier.fillMaxWidth())
            else NxPrimaryButton(text = a.etiqueta, onClick = { onAccion(a) }, enabled = !ocupado, loading = ocupado)
        }
        onEditar?.let {
            NxSecondaryButton(text = "Editar el plan", onClick = it, icon = Icons.Outlined.Edit, modifier = Modifier.fillMaxWidth())
        }
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 13.sp, color = NxColors.DangerText) }
        if (ProyectoDetalleRules.tieneCronologia(p.milestones)) {
            Cronologia(ProyectoDetalleRules.cronologia(p.milestones, hoy, ProyectoDetalleRules.cerrado(p.status)))
        }
    }
}

private fun tonoDeEstado(status: String?): NxTone = when (status) {
    "ACTIVE" -> NxTone.Success
    "ON_HOLD" -> NxTone.Warning
    "CANCELLED" -> NxTone.Danger
    "COMPLETED" -> NxTone.Neutral
    else -> NxTone.Info
}

/** Las etapas como pasos numerados que se deslizan de lado: hecha con palomita, la actual resaltada. */
@Composable
private fun Cronologia(pasos: List<ProyectoDetalleRules.PasoCronologia>) {
    // Vertical (capataz, 13-12): en horizontal los nombres de etapa se cortaban y la tercera quedaba fuera de pantalla.
    Column(Modifier.fillMaxWidth().padding(top = 4.dp)) {
        pasos.forEachIndexed { i, paso ->
            val actual = paso.estado == ProyectoDetalleRules.EstadoPaso.ACTUAL
            val hecho = paso.estado == ProyectoDetalleRules.EstadoPaso.HECHO
            val ultimo = i == pasos.lastIndex
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(IntrinsicSize.Min)
                    .semantics(mergeDescendants = true) {
                        contentDescription = "Etapa ${i + 1}, ${paso.etiqueta}, ${paso.pista}" + if (actual) ", actual" else ""
                    },
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Box(
                        modifier = Modifier
                            .size(28.dp)
                            .background(
                                when {
                                    actual -> NxColors.Brand
                                    hecho -> NxColors.BrandSoft
                                    else -> NxColors.Card
                                },
                                CircleShape,
                            )
                            .border(1.dp, if (actual || hecho) NxColors.Brand else NxColors.BorderStrong, CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            if (hecho) "✓" else "${i + 1}",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = if (actual) androidx.compose.ui.graphics.Color.White else if (hecho) NxColors.BrandDark else NxUi.Fg2,
                        )
                    }
                    if (!ultimo) {
                        Box(
                            Modifier
                                .width(2.dp)
                                .weight(1f)
                                .heightIn(min = 14.dp)
                                .background(if (hecho) NxColors.Brand else NxColors.BorderStrong),
                        )
                    }
                }
                Column(Modifier.weight(1f).padding(top = 3.dp, bottom = if (ultimo) 0.dp else 12.dp)) {
                    Text(
                        paso.etiqueta,
                        fontSize = 14.sp,
                        fontWeight = if (actual) FontWeight.SemiBold else FontWeight.Normal,
                        color = NxColors.Slate,
                    )
                    Text(paso.pista, fontSize = 13.sp, color = if (paso.pista.startsWith("Venció")) NxColors.DangerText else NxUi.Fg2)
                }
            }
        }
    }
}

@Composable
private fun SiguientePasoTarjeta(paso: ProyectoDetalleRules.SiguientePaso, discreta: Boolean, onAccion: (() -> Unit)?) {
    MoreTarjeta {
        Column(
            Modifier.fillMaxWidth().background(NxColors.BrandTint, RoundedCornerShape(12.dp)).padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(paso.titulo, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Slate)
            Text(paso.texto, fontSize = 14.sp, color = NxUi.Fg2)
            if (onAccion != null) {
                val etiqueta = when (paso.accion) {
                    ProyectoDetalleRules.AccionDePaso.FACTURAR -> "Abrir cotización"
                    else -> "Nueva actividad"
                }
                if (discreta) NxSecondaryButton(text = etiqueta, onClick = onAccion, modifier = Modifier.fillMaxWidth().padding(top = 4.dp))
                else NxPrimaryButton(text = etiqueta, onClick = onAccion, modifier = Modifier.padding(top = 4.dp))
            }
        }
    }
}

@Composable
private fun Subtitulo(texto: String) {
    Text(texto, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = NxUi.Fg2)
}

@Composable
private fun Resumen(p: ProyectoDetalleDto, veDinero: Boolean) {
    MoreTarjeta {
        p.resumen?.avance?.porcentaje?.let { Dato("Avance", "$it %") }
        ProyectoDetalleRules.nombreDeEtapaActual(p.milestones)?.let { Dato("Etapa actual", it) }
        ProyectoDetalleRules.conteoDeEtapas(p.milestones)?.let { Dato("Etapas", it) }
        ProyectosRules.fechaCorta(p.startDate)?.let { Dato("Inicio", it) }
        Dato("Entrega", ProyectosRules.fechaCorta(p.actualEndDate ?: p.endDate) ?: "Sin fecha")
        p.cotizacion?.quoteNumber?.trim()?.takeIf { it.isNotEmpty() && veDinero }?.let {
            Dato("Cotización", it, onClick = LocalAbrirFicha.current.cotizacion.con(p.cotizacion?.id))
        }
        p.objective?.trim()?.takeIf { it.isNotEmpty() }?.let { Dato("Objetivo", it) }
        p.description?.trim()?.takeIf { it.isNotEmpty() }?.let { Dato("Descripción", it) }
        p.cancelReason?.trim()?.takeIf { it.isNotEmpty() }?.let { Dato("Por qué se canceló", it) }
    }
}

@Composable
private fun Dato(etiqueta: String, valor: String, onClick: (() -> Unit)? = null) {
    Row(
        modifier = if (onClick != null) {
            Modifier.fillMaxWidth().heightIn(min = 48.dp)
                .clickable(role = androidx.compose.ui.semantics.Role.Button, onClickLabel = "Abrir $etiqueta", onClick = onClick)
        } else {
            Modifier.fillMaxWidth()
        },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(etiqueta, fontSize = 13.sp, color = NxUi.Fg2)
            Text(valor, fontSize = 14.sp, color = NxColors.Slate)
        }
        if (onClick != null) {
            Icon(androidx.compose.material.icons.Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(20.dp))
        }
    }
}

@Composable
private fun Renglon(titulo: String, detalle: String = "", estado: String? = null, onClick: (() -> Unit)? = null) {
    MoreTarjeta(onClick = onClick) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.Top,
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(titulo, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Slate)
                if (detalle.isNotBlank()) Text(detalle, fontSize = 13.sp, color = NxUi.Fg2)
            }
            estado?.takeIf { it.isNotBlank() }?.let { Text(it, fontSize = 13.sp, color = NxUi.Fg2) }
        }
    }
}

/** Confirma el cambio de estado; cancelar pide el motivo y terminar, el día de entrega (hoy por omisión). */
@Composable
private fun DialogoAccion(
    accion: ProyectoDetalleRules.AccionDeEstado,
    hoy: String,
    onCancelar: () -> Unit,
    onConfirmar: (String?, String?) -> Unit,
) {
    var motivo by remember { mutableStateOf("") }
    val valido = !accion.pideMotivo || ProyectoDetalleRules.motivoValido(accion.hacia, motivo)

    AlertDialog(
        onDismissRequest = onCancelar,
        title = { Text(accion.etiqueta) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    when {
                        accion.pideMotivo -> "Escribe por qué se cancela. Queda en el historial del proyecto."
                        accion.pideFechaDeEntrega -> "Se anota hoy como día de entrega."
                        else -> "El proyecto pasa a «${ProyectoDetalleRules.etiquetaEstado(accion.hacia)}»."
                    },
                    fontSize = 14.sp,
                    color = NxUi.Fg2,
                )
                if (accion.pideMotivo) {
                    OutlinedTextField(
                        value = motivo,
                        onValueChange = { motivo = it },
                        label = { Text("Motivo") },
                        minLines = 2,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = { onConfirmar(motivo.takeIf { accion.pideMotivo }, hoy.takeIf { accion.pideFechaDeEntrega }) },
                enabled = valido,
                modifier = Modifier.heightIn(min = NxMedidas.Tactil),
            ) {
                Text(
                    accion.etiqueta,
                    fontWeight = FontWeight.SemiBold,
                    color = when {
                        !valido -> NxColors.Muted
                        accion.peligro -> NxColors.DangerText
                        else -> NxColors.BrandDark
                    },
                )
            }
        },
        dismissButton = {
            TextButton(onClick = onCancelar, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) { Text("Volver", color = NxUi.Fg2) }
        },
        containerColor = NxColors.Card,
    )
}
