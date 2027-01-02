package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import mx.nexara.mobile.nativeapp.ui.console.util.con
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import android.app.Application
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowLeft
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.ZoneId
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.FichaDireccionDto
import mx.nexara.mobile.nativeapp.data.api.FlotillaMesDto
import mx.nexara.mobile.nativeapp.data.api.SolicitudVehiculoDto
import mx.nexara.mobile.nativeapp.data.api.VehiculoDelMesDto
import mx.nexara.mobile.nativeapp.data.api.VehiculoFlotaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.vehicles.VehiclesRepository
import mx.nexara.mobile.nativeapp.ui.console.historial.HistorialEntrada
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBoton
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonContorno
import mx.nexara.mobile.nativeapp.ui.console.util.BuscarRules
import mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxEnPanelDerecho
import mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxMuelle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAbrirPrimero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonDeFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCampoBusqueda
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEnMuelle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLupa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPeriodNavigator
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSoloLista
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.nxRenglonAbierto
import mx.nexara.mobile.nativeapp.ui.enterprise.punto

private val ZONA_MEXICO: ZoneId = ZoneId.of("America/Mexico_City")

private fun mesDeHoy(): String {
    val hoy = NxReloj.hoyEn(ZONA_MEXICO)
    return "%04d-%02d".format(hoy.year, hoy.monthValue)
}

data class FlotillaDireccionUi(
    val mes: String = mesDeHoy(),
    val vehiculos: List<VehiculoFlotaDto> = emptyList(),
    val datos: FlotillaMesDto? = null,
    val cargando: Boolean = true,
    val error: String? = null,
    val abierto: VehiculoFlotaDto? = null,
    val ficha: FichaDireccionDto? = null,
    val cargandoFicha: Boolean = false,
    val errorFicha: String? = null,
    /** Solo lo pendiente: si no hay nada, la sección no sale. */
    val solicitudes: List<SolicitudVehiculoDto> = emptyList(),
    val decidiendo: Boolean = false,
    val errorDecision: String? = null,
    val aviso: String? = null,
)

class FlotillaDireccionViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = VehiclesRepository(app.applicationContext)
    private val _state = MutableStateFlow(FlotillaDireccionUi())
    val state: StateFlow<FlotillaDireccionUi> = _state

    init {
        cargar()
    }

    fun cargar() {
        val mes = _state.value.mes
        _state.update { it.copy(cargando = true, error = null) }
        viewModelScope.launch {
            // Van aparte: si falla el mes, la lista de quién trae qué se sigue viendo.
            val lista = withContext(Dispatchers.IO) { intento { repo.flotilla().vehiculos.orEmpty() } }
            val datos = withContext(Dispatchers.IO) { intento { repo.flotillaMes(mes) } }
            val solicitudes = withContext(Dispatchers.IO) { intento { repo.solicitudes() } }
            _state.update { s ->
                s.copy(
                    cargando = false,
                    vehiculos = lista.getOrNull() ?: s.vehiculos,
                    datos = datos.getOrNull(),
                    solicitudes = solicitudes.getOrNull()?.let(FlotillaRules::porAprobar) ?: s.solicitudes,
                    error = (lista.exceptionOrNull() ?: datos.exceptionOrNull() ?: solicitudes.exceptionOrNull())
                        ?.toUserMessage("No se pudo cargar la flotilla"),
                )
            }
        }
    }

    /** Lo decide el servidor: se relee al terminar, y si contesta error se enseña su mensaje. */
    fun decidir(solicitud: SolicitudVehiculoDto, aprobar: Boolean, nota: String?, onListo: () -> Unit) {
        val id = solicitud.id ?: return
        if (_state.value.decidiendo) return
        _state.update { it.copy(decidiendo = true, errorDecision = null) }
        viewModelScope.launch {
            val r = withContext(Dispatchers.IO) { intento { repo.decidirSolicitud(id, aprobar, nota) } }
            r.fold(
                onSuccess = { hecha ->
                    _state.update {
                        it.copy(decidiendo = false, aviso = FlotillaRules.avisoDecision(aprobar, hecha.estatusAprobacion))
                    }
                    onListo()
                    cargar()
                },
                onFailure = { e ->
                    _state.update {
                        it.copy(decidiendo = false, errorDecision = e.toUserMessage("No se pudo aprobar la solicitud"))
                    }
                },
            )
        }
    }

    fun limpiarDecision() = _state.update { it.copy(errorDecision = null) }

    fun limpiarAviso() = _state.update { it.copy(aviso = null) }

    fun cambiarMes(mes: String) {
        _state.update { it.copy(mes = mes, datos = null) }
        cargar()
    }

    fun abrir(v: VehiculoFlotaDto) {
        _state.update { it.copy(abierto = v, ficha = null, cargandoFicha = true, errorFicha = null) }
        cargarFicha()
    }

    fun cargarFicha() {
        val id = _state.value.abierto?.id ?: return
        _state.update { it.copy(cargandoFicha = true, errorFicha = null) }
        viewModelScope.launch {
            val r = withContext(Dispatchers.IO) { intento { repo.fichaDireccion(id) } }
            _state.update { s ->
                // Ya se tocó otra unidad: esta respuesta llegó tarde y no es de la que se está viendo.
                if (s.abierto?.id != id) s else s.copy(
                    cargandoFicha = false,
                    ficha = r.getOrNull(),
                    errorFicha = r.exceptionOrNull()?.toUserMessage("No se pudo abrir la ficha del vehículo"),
                )
            }
        }
    }

    fun cerrar() = _state.update { it.copy(abierto = null, ficha = null, errorFicha = null) }

    private inline fun <T> intento(bloque: () -> T): Result<T> = try {
        Result.success(bloque())
    } catch (e: CancellationException) {
        throw e
    } catch (e: Throwable) {
        Result.failure(e)
    }
}

/**
 * Vehículos para el CEO. [encabezado] es la tarjeta de lo que él traiga, si trae algo; [onAviso] lleva
 * a la cinta de la pantalla el resultado de decidir una solicitud.
 */
@Composable
internal fun FlotillaDireccionScreen(
    encabezado: (@Composable () -> Unit)? = null,
    onAviso: (String) -> Unit = {},
    /** Abre el Historial de un vehículo (su id y su nombre como referencia); `null` = no se ofrece. */
    onAbrirHistorial: ((Long, String?) -> Unit)? = null,
    /** Sube cada vez que la pantalla relee (asignar, prestar, regresar): la flotilla se lee por su cuenta y seguía diciendo «Disponible». */
    vuelta: Int = 0,
    /** Lo de arriba ([encabezado]) todavía no termina de leer: se espera para pintar la pantalla de una vez. */
    esperando: Boolean = false,
) {
    val vm: FlotillaDireccionViewModel = viewModel()
    val state by vm.state.collectAsState()
    var vista by remember { mutableStateOf(vuelta) }
    LaunchedEffect(vuelta) {
        // La primera lectura de la pantalla coincide con la que la flotilla ya hizo al abrir.
        if (vuelta != vista && vista > 0) vm.cargar()
        vista = vuelta
    }
    var rechazando by remember { mutableStateOf<SolicitudVehiculoDto?>(null) }

    LaunchedEffect(state.aviso) {
        val aviso = state.aviso ?: return@LaunchedEffect
        vm.limpiarAviso()
        onAviso(aviso)
    }

    rechazando?.let { solicitud ->
        DialogoRechazarSolicitud(
            solicitud = solicitud,
            enviando = state.decidiendo,
            error = state.errorDecision,
            onCerrar = {
                rechazando = null
                vm.limpiarDecision()
            },
            onConfirmar = { nota -> vm.decidir(solicitud, aprobar = false, nota = nota) { rechazando = null } },
        )
    }

    val muelle = LocalNxMuelle.current
    val abierto = state.abierto
    val ficha: @Composable (VehiculoFlotaDto) -> Unit = { v ->
        var unidad by remember(v.id) { mutableStateOf(false) }
        val idDeUnidad = v.id?.takeIf { it > 0L }
        if (unidad && idDeUnidad != null) {
            HojaDeLaUnidad(
                id = idDeUnidad,
                onCambio = { aviso ->
                    onAviso(aviso)
                    vm.cargarFicha()
                    vm.cargar()
                },
                onCerrar = { unidad = false },
            )
        }
        FichaDireccionContenido(
            vehiculo = v,
            ficha = state.ficha,
            cargando = state.cargandoFicha,
            error = state.errorFicha,
            onVolver = vm::cerrar,
            onReintentar = vm::cargarFicha,
            onAbrirHistorial = idDeUnidad?.let { id ->
                onAbrirHistorial?.let { abrir -> { abrir(id, FlotillaRules.nombre(v)) } }
            },
            onUnidad = idDeUnidad?.let { { unidad = true } },
        )
    }
    if (abierto != null) {
        val id = abierto.id
        if (muelle == null || id == null) {
            BackHandler(onBack = vm::cerrar)
            ficha(abierto)
            return
        }
        // En tableta acostada la flotilla se queda a la izquierda y la unidad abre a su derecha.
        NxEnMuelle(muelle, id, onCerrar = vm::cerrar) { ficha(abierto) }
    }
    NxAbrirPrimero(state.vehiculos.firstOrNull()?.id) { id -> state.vehiculos.firstOrNull { it.id == id }?.let(vm::abrir) }
    NxSoloLista(!state.cargando && state.vehiculos.isEmpty())
    FlotillaDireccionContenido(
        mes = state.mes,
        puedeAvanzar = state.mes < mesDeHoy(),
        vehiculos = state.vehiculos,
        datos = state.datos,
        cargando = state.cargando,
        error = state.error,
        encabezado = encabezado,
        enEspera = esperando || (state.cargando && state.vehiculos.isEmpty()),
        onMes = vm::cambiarMes,
        // Con un préstamo encima, tocar una unidad lo cierra: si no, la ficha quedaba debajo.
        onAbrir = { v ->
            muelle?.puesta?.cerrar?.invoke()
            vm.abrir(v)
        },
        onReintentar = vm::cargar,
        solicitudes = state.solicitudes,
        decidiendo = state.decidiendo,
        errorDecision = state.errorDecision.takeIf { rechazando == null },
        onAprobar = { vm.decidir(it, aprobar = true, nota = null) {} },
        onRechazar = {
            vm.limpiarDecision()
            rechazando = it
        },
    )
}

/** Lo que pintan las capturas: sin red ni ViewModel. */
@Composable
internal fun FlotillaDireccionContenido(
    mes: String,
    puedeAvanzar: Boolean,
    vehiculos: List<VehiculoFlotaDto>,
    datos: FlotillaMesDto?,
    cargando: Boolean,
    error: String?,
    encabezado: (@Composable () -> Unit)?,
    onMes: (String) -> Unit,
    onAbrir: (VehiculoFlotaDto) -> Unit,
    onReintentar: () -> Unit,
    solicitudes: List<SolicitudVehiculoDto> = emptyList(),
    decidiendo: Boolean = false,
    errorDecision: String? = null,
    onAprobar: (SolicitudVehiculoDto) -> Unit = {},
    onRechazar: (SolicitudVehiculoDto) -> Unit = {},
    /** Todavía falta algo por leer: nada se pinta hasta tenerlo todo, para que ninguna sección llegue después y recorra a las demás. */
    enEspera: Boolean = false,
) {
    val delMes = datos?.vehiculos.orEmpty().associateBy { it.id }
    val reparto = FlotillaRules.repartoDelMes(datos?.reparto)
    val ocupados = vehiculos.count { !it.conductor?.nombre.isNullOrBlank() }
    var consulta by rememberSaveable { mutableStateOf("") }
    var buscando by rememberSaveable { mutableStateOf(false) }
    val buscandoAbierto = buscando || consulta.isNotEmpty()
    val ofreceBuscar = VehiculosBuscarRules.ofreceBuscar(vehiculos.size)
    val vistos = remember(vehiculos, consulta) { VehiculosBuscarRules.buscar(vehiculos, consulta) }
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(NxMedidas.MargenLateral),
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
    ) {
        if (enEspera) {
            item { NxSkeletonList(itemCount = 4, itemHeight = 96.dp) }
            return@LazyColumn
        }
        // Primero lo que se decide y lo que está afuera; el mes va pegado a las cifras que mueve.
        if (solicitudes.isNotEmpty()) {
            // La cuenta va dentro del título, no suelta a la derecha: un grupo, una fila por solicitud (como en iOS).
            item(key = "solicitudes") {
                NxGrupo(titulo = "Solicitudes por aprobar · ${solicitudes.size}", pie = errorDecision) {
                    solicitudes.forEachIndexed { i, solicitud ->
                        FilaSolicitud(
                            solicitud = solicitud,
                            decidiendo = decidiendo,
                            separador = i < solicitudes.lastIndex,
                            onAprobar = { onAprobar(solicitud) },
                            onRechazar = { onRechazar(solicitud) },
                        )
                    }
                }
            }
        }
        encabezado?.let { tarjeta -> item { tarjeta() } }
        item {
            // Navegador de periodo único: «‹ Diciembre 2026 ›»; la flecha del mes de hoy queda visible en
            // gris y dice por qué no se toca.
            NxPeriodNavigator(
                etiqueta = FlotillaRules.nombreMes(mes),
                onAnterior = { onMes(FlotillaRules.mesAnterior(mes)) },
                onSiguiente = { onMes(FlotillaRules.mesSiguiente(mes)) },
                siguienteHabilitado = puedeAvanzar,
                motivoSiguiente = "este es el mes actual",
            )
        }
        if (cargando && vehiculos.isEmpty()) {
            item { NxSkeletonList(itemCount = 3, itemHeight = 96.dp) }
        }
        error?.let { item { NxErrorBlock(it, onRetry = onReintentar) } }
        datos?.resumen?.let { r ->
            // Solo las cifras que ya existen: a principio de mes eran cuatro renglones de rayas.
            val cifras = listOfNotNull(
                r.costoMes?.takeIf { it > 0 }?.let { Triple("Costo del mes", FlotillaRules.pesos(it), null) },
                r.km?.takeIf { it > 0 }?.let { Triple("Recorridos", FlotillaRules.km(it), null) },
                r.porKm?.let { Triple("Por kilómetro", FlotillaRules.pesos2(it), null) },
                r.aIndirectos?.takeIf { it > 0 }?.let {
                    Triple("Gastos generales", FlotillaRules.pesos(it), "La parte del costo que no es de un proyecto: oficina y vehículos parados.")
                },
            )
            item(key = "este-mes") {
                NxGrupo(titulo = "Este mes") {
                    if (cifras.isEmpty()) NxFila(principal = "Todavía no hay gastos ni recorridos", negrita = false, flecha = false, separador = false)
                    cifras.forEachIndexed { i, (etiqueta, valor, nota) -> FilaCifra(etiqueta, valor, nota = nota, separador = i < cifras.lastIndex) }
                }
            }
        }
        val avisos = datos?.avisos.orEmpty()
        if (avisos.isNotEmpty()) {
            // Todos los avisos juntos en un grupo: el punto de color dice cuánto urge cada uno.
            item(key = "por-atender") {
                NxGrupo(titulo = "Por atender · ${avisos.size}") {
                    avisos.forEachIndexed { i, aviso ->
                        val tono = when (aviso.tono) {
                            "danger" -> NxTone.Danger
                            "warning" -> NxTone.Warning
                            else -> NxTone.Info
                        }
                        NxFila(
                            principal = aviso.titulo.orEmpty(),
                            secundario = aviso.texto,
                            inicio = { Box(Modifier.size(10.dp).background(tono.punto(), CircleShape)) },
                            sangriaSeparador = 38.dp,
                            onClick = vehiculos.firstOrNull { it.id != null && it.id == aviso.vehicleId }?.let { v -> { onAbrir(v) } },
                            separador = i < avisos.lastIndex,
                        )
                    }
                }
            }
        }
        if (reparto.isNotEmpty()) {
            item(key = "reparto") {
                NxGrupo(titulo = "A dónde se fue") {
                    reparto.forEachIndexed { i, r ->
                        FilaImporte(
                            titulo = r.nombre,
                            detalle = r.nota,
                            importe = FlotillaRules.pesos(r.importe),
                            extra = listOfNotNull(
                                r.km?.takeIf { it > 0 }?.let(FlotillaRules::km),
                                "${r.pct} %",
                            ).joinToString(" · "),
                            separador = i < reparto.lastIndex,
                        )
                    }
                }
            }
        }
        if (vehiculos.isNotEmpty()) {
            item(key = "flotilla-titulo") {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    NxSectionTitle(
                        title = "Flotilla",
                        subtitle = "${vehiculos.size} en total, $ocupados afuera",
                        // Con muchas unidades el título lleva la lupa; el campo se abre debajo.
                        trailing = if (!ofreceBuscar) null else ({
                            NxLupa(
                                abierta = buscandoAbierto,
                                conTexto = consulta.isNotEmpty(),
                                onClick = { if (buscandoAbierto) { consulta = ""; buscando = false } else buscando = true },
                            )
                        }),
                    )
                    if (ofreceBuscar && buscandoAbierto) {
                        NxCampoBusqueda(consulta = consulta, onConsulta = { consulta = it }, placeholder = "Buscar por nombre, placas o conductor")
                    }
                }
            }
            if (vistos.isEmpty()) {
                item(key = "flotilla-sin-resultados") {
                    NxEmptyState(
                        title = BuscarRules.sinResultados(consulta),
                        subtitle = "Prueba con otro nombre o con las placas.",
                        actionLabel = "Quitar búsqueda",
                        onAction = { consulta = ""; buscando = false },
                        icon = IconosModulo.Vehiculos,
                    )
                }
            } else {
                item(key = "flotilla") {
                    NxGrupo {
                        vistos.forEachIndexed { i, v ->
                            FilaVehiculo(v, delMes[v.id], separador = i < vistos.lastIndex, onClick = { onAbrir(v) })
                        }
                    }
                }
            }
        }
        if (!cargando && error == null && vehiculos.isEmpty()) {
            item {
                NxEmptyState(
                    title = "Sin vehículos",
                    subtitle = "Todavía no hay vehículos dados de alta.",
                    icon = IconosModulo.Vehiculos,
                )
            }
        }
        item { Spacer(Modifier.height(16.dp)) }
    }
}

/** Una solicitud de otra persona: el vehículo, quién lo pide, cuándo y para qué; Rechazar y Aprobar en la misma fila. */
@Composable
private fun FilaSolicitud(
    solicitud: SolicitudVehiculoDto,
    decidiendo: Boolean,
    separador: Boolean,
    onAprobar: () -> Unit,
    onRechazar: () -> Unit,
) {
    // Las mismas palabras que «Mis solicitudes» y que Aprobaciones: «Mañana, de 07:00 a 18:00».
    val fechas = PrestamosRules.periodo(solicitud.fechaInicioSolicitada, solicitud.fechaFinSolicitada, NxReloj.ahora())
        .takeIf { PrestamosRules.instante(solicitud.fechaInicioSolicitada) != null || PrestamosRules.instante(solicitud.fechaFinSolicitada) != null }
        ?.replaceFirstChar { it.uppercase() }.orEmpty()
    val faltaLaFinal = (solicitud.approvalStep ?: 0) > 0
    val detalle = listOfNotNull(
        "Ya tiene la primera firma: falta la final".takeIf { faltaLaFinal },
        FlotillaRules.quienPide(solicitud),
        fechas.takeIf { it.isNotBlank() },
        solicitud.actividad?.titulo?.takeIf { it.isNotBlank() },
        solicitud.motivoUso?.takeIf { it.isNotBlank() }?.let { "«$it»" },
    ).joinToString("\n")
    Column(Modifier.fillMaxWidth()) {
        NxFila(
            principal = FlotillaRules.nombreSolicitud(solicitud),
            secundario = detalle,
            maxLineasSecundario = 6,
            separador = false,
        )
        // En ámbar, como en Inicio y en Aprobaciones: es lo que cambia la decisión.
        FlotillaRules.fechasVencidas(solicitud.fechaInicioSolicitada, solicitud.fechaFinSolicitada, NxReloj.ahora())?.let {
            Text(it, style = MaterialTheme.typography.labelMedium, color = NxColors.WarningText, modifier = Modifier.padding(horizontal = NxMedidas.MargenLateral))
        }
        Row(
            Modifier.fillMaxWidth().padding(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, bottom = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.End),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TextButton(onClick = onRechazar, enabled = !decidiendo) {
                Text("Rechazar", color = if (decidiendo) NxColors.Muted else NxColors.DangerText)
            }
            FlotillaRules.textoAprobar(solicitud.fechaInicioSolicitada, solicitud.fechaFinSolicitada, NxReloj.ahora(), faltaLaFinal)?.let {
                NxBotonDeFila(if (decidiendo) "Enviando…" else it, onClick = onAprobar, habilitado = !decidiendo)
            }
        }
        if (separador) HorizontalDivider(modifier = Modifier.padding(start = NxMedidas.MargenLateral), color = NxColors.BorderSubtle, thickness = 0.5.dp)
    }
}

@Composable
private fun DialogoRechazarSolicitud(
    solicitud: SolicitudVehiculoDto,
    enviando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onConfirmar: (String) -> Unit,
) {
    var nota by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = { if (!enviando) onCerrar() },
        title = { Text("Rechazar solicitud", fontWeight = FontWeight.SemiBold, color = NxColors.Slate) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "${FlotillaRules.nombreSolicitud(solicitud)} para ${FlotillaRules.quienPide(solicitud)}.",
                    fontSize = 15.sp,
                    color = NxColors.Slate,
                )
                NxFormTextField(
                    value = nota,
                    onValueChange = { nota = it.take(300) },
                    label = "¿Por qué?",
                    singleLine = false,
                    minLines = 2,
                )
                error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 13.sp, color = NxColors.DangerText) }
            }
        },
        confirmButton = {
            MoreBoton(
                onClick = { onConfirmar(nota) },
                enabled = !enviando && nota.isNotBlank(),
            ) { Text(if (enviando) "Enviando…" else "Rechazar") }
        },
        dismissButton = {
            TextButton(onClick = onCerrar, enabled = !enviando) { Text("Mejor no") }
        },
    )
}

@Composable
private fun FilaVehiculo(v: VehiculoFlotaDto, delMes: VehiculoDelMesDto?, separador: Boolean, onClick: () -> Unit) {
    val servicio = delMes?.proximoServicio
    // Cada fila lleva SU chip: el servicio si pide atención; si no, «En uso» (quién la trae) o «Disponible» (glosario de Vehículos).
    val (chip, tono) = when {
        servicio?.estado == "VENCIDO" -> "Servicio vencido" to NxTone.Danger
        servicio?.estado == "PRONTO" -> "Servicio pronto" to NxTone.Warning
        FlotillaRules.atraso(v) != null -> FlotillaRules.atraso(v)!! to NxTone.Warning
        !v.conductor?.nombre.isNullOrBlank() -> "En uso" to NxTone.Brand
        !v.apartadaPara.isNullOrBlank() -> "Por recoger" to NxTone.Info
        !v.pedidaPor.isNullOrBlank() -> "Por aprobar" to NxTone.Warning
        else -> "Disponible" to NxTone.Neutral
    }
    val delMesTexto = listOfNotNull(
        delMes?.kmDelMes?.takeIf { it > 0 }?.let { "${FlotillaRules.km(it)} este mes" },
        delMes?.porKm?.let { "${FlotillaRules.pesos2(it)} por km" },
    ).joinToString(" · ").ifBlank { null }
    val pedidaVencida = FlotillaRules.avisoDePedida(v)
    NxFila(
        principal = FlotillaRules.nombre(v),
        modifier = Modifier.nxRenglonAbierto(v.id),
        secundario = listOfNotNull(FlotillaRules.quienLoTrae(v).takeIf { it != "Libre" || chip != "Disponible" }, delMesTexto).joinToString("\n"),
        fin = { NxStatusChip(chip, tono) },
        flecha = true,
        separador = separador,
        onClick = onClick,
        // La pidieron para una hora que ya pasó: se dice aquí, no solo en su solicitud.
        extra = if (pedidaVencida != null) {
            { Text(pedidaVencida, style = MaterialTheme.typography.bodyMedium, color = mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme.colors.warningText) }
        } else {
            null
        },
    )
}

/** Una cifra del mes: la etiqueta a la izquierda y la cifra tabular a la derecha. */
@Composable
private fun FilaCifra(etiqueta: String, valor: String, nota: String? = null, separador: Boolean = true) {
    NxFila(
        principal = etiqueta,
        secundario = nota,
        negrita = false,
        fin = {
            Text(
                valor,
                style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"),
                color = NxColors.Slate,
                maxLines = 1,
            )
        },
        flecha = false,
        separador = separador,
    )
}

/** Un renglón con su importe a la derecha. El nombre va en su propia línea, como en toda la app. */
@Composable
private fun FilaImporte(titulo: String, detalle: String?, importe: String, extra: String? = null, separador: Boolean = true, onClick: (() -> Unit)? = null) {
    NxFila(
        principal = titulo,
        secundario = detalle,
        fin = {
            Column(horizontalAlignment = Alignment.End) {
                Text(
                    importe,
                    style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"),
                    color = NxColors.Slate,
                    maxLines = 1,
                )
                if (!extra.isNullOrBlank()) {
                    Text(extra, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, textAlign = TextAlign.End, maxLines = 1)
                }
            }
        },
        onClick = onClick,
        flecha = onClick != null,
        separador = separador,
    )
}

/** La ficha de un vehículo para el CEO; sus datos, servicios y papeles se corrigen en la hoja de la unidad. */
@Composable
internal fun FichaDireccionContenido(
    vehiculo: VehiculoFlotaDto,
    ficha: FichaDireccionDto?,
    cargando: Boolean,
    error: String?,
    onVolver: () -> Unit,
    onReintentar: () -> Unit,
    /** Abre el Historial del vehículo (quién cambió qué y las notas del equipo); `null` = no se ofrece. */
    onAbrirHistorial: (() -> Unit)? = null,
    onUnidad: (() -> Unit)? = null,
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(NxMedidas.MargenLateral),
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
    ) {
        item {
            if (!LocalNxEnPanelDerecho.current) TextButton(onClick = onVolver, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                Icon(Icons.AutoMirrored.Outlined.KeyboardArrowLeft, contentDescription = null, tint = NxColors.BrandDark)
                Text("Flotilla", color = NxColors.BrandDark)
            }
            NxSectionHeader(title = FlotillaRules.nombre(vehiculo), subtitle = FlotillaRules.quienLoTrae(vehiculo))
            FlotillaRules.avisoDePedida(vehiculo)?.let {
                Text(
                    it,
                    style = MaterialTheme.typography.bodyMedium,
                    color = mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme.colors.warningText,
                    modifier = Modifier.padding(horizontal = 4.dp),
                )
            }
        }
        onUnidad?.let { abrir -> item(key = "unidad") { NxSecondaryButton("Datos, servicios y papeles", onClick = abrir) } }
        if (cargando && ficha == null) {
            item { NxSkeletonList(itemCount = 3, itemHeight = 96.dp) }
        }
        error?.let { item { NxErrorBlock(it, onRetry = onReintentar) } }
        ficha?.let { f ->
            item(key = "cifras") {
                NxGrupo(titulo = "Este vehículo") {
                    // Lo que no se sabe no se pinta: tres rayas seguidas no dicen nada.
                    f.costos?.porKm?.let { FilaCifra("Cada kilómetro", FlotillaRules.pesos2(it)) }
                    f.rendimiento?.usado?.let { FilaCifra("Rendimiento", FlotillaRules.kmPorLitro(it)) }
                    f.odometro?.km?.let { FilaCifra("Odómetro", FlotillaRules.km(it.toDouble())) }
                    FilaCifra("Próximo servicio", FlotillaRules.textoServicio(f.proximoServicio), separador = false)
                }
            }
            f.costos?.desglose?.takeIf { it.isNotEmpty() }?.let { partes ->
                item(key = "por-km") {
                    NxGrupo(titulo = "En qué se va cada kilómetro") {
                        partes.forEachIndexed { i, p ->
                            FilaImporte(titulo = p.nombre.orEmpty(), detalle = null, importe = FlotillaRules.pesos2(p.importe), separador = i < partes.lastIndex)
                        }
                    }
                }
            }
            item(key = "gasolina") {
                val cargas = f.cargas.orEmpty()
                NxGrupo(titulo = "Gasolina") {
                    // 7.5: cuánto gastó contra lo que habría gastado al rendimiento oficial (solo llega a quien ve costos).
                    FlotillaRules.gastoContraOficial(f.gasolina)?.let { linea ->
                        NxFila(
                            principal = linea,
                            negrita = false,
                            flecha = false,
                            maxLineasPrincipal = 4,
                            separador = cargas.isNotEmpty(),
                        )
                    }
                    if (cargas.isEmpty()) FilaVacia("Sin cargas todavía.")
                    cargas.forEachIndexed { i, c ->
                        FilaImporte(
                            titulo = FlotillaRules.fechaCorta(c.fecha),
                            detalle = listOf(
                                FlotillaRules.litros(c.litros),
                                FlotillaRules.km(c.odometro?.toDouble()),
                                if (c.tanqueLleno == true) "Lleno" else "Parcial",
                            ).joinToString(" · "),
                            importe = FlotillaRules.pesos2(c.importe),
                            separador = i < cargas.lastIndex,
                        )
                    }
                }
            }
            item(key = "viajes") {
                val viajes = f.viajes.orEmpty()
                val abrirActividad = LocalAbrirFicha.current.actividad
                NxGrupo(titulo = "Viajes") {
                    if (viajes.isEmpty()) FilaVacia("Sin viajes registrados.")
                    viajes.forEachIndexed { i, t ->
                        FilaImporte(
                            titulo = t.destino?.nombre ?: t.actividad?.titulo ?: "Sin ligar",
                            detalle = listOfNotNull(
                                FlotillaRules.fechaCorta(t.fecha),
                                FlotillaRules.km(t.km),
                                "Sin foto".takeIf { t.sinFoto == true },
                            ).joinToString(" · "),
                            importe = FlotillaRules.pesos(t.importe),
                            separador = i < viajes.lastIndex,
                            onClick = abrirActividad.con(t.actividad?.id),
                        )
                    }
                }
            }
            item(key = "mantenimiento") {
                val servicios = f.servicios.orEmpty()
                val gastado = f.costos?.mantenimiento
                NxGrupo(titulo = "Mantenimiento") {
                    gastado?.let { m ->
                        FilaImporte(
                            titulo = "Gastado",
                            detalle = "Apartado ${FlotillaRules.pesos(m.apartado)}",
                            importe = FlotillaRules.pesos(m.gastado),
                            separador = servicios.isNotEmpty(),
                        )
                    }
                    if (servicios.isEmpty()) FilaVacia("Sin servicios registrados.")
                    servicios.forEachIndexed { i, s ->
                        FilaImporte(
                            titulo = s.concepto.orEmpty(),
                            detalle = listOfNotNull(FlotillaRules.fechaCorta(s.fecha), s.proveedor?.takeIf { it.isNotBlank() })
                                .joinToString(" · "),
                            importe = FlotillaRules.pesos(s.costo),
                            separador = i < servicios.lastIndex,
                        )
                    }
                }
            }
            if (f.costos == null) {
                item {
                    Text(
                        "Falta su precio de compra para calcular lo que cuesta: ponlo en «Datos, servicios y papeles».",
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                    )
                }
            }
        }
        // Al final: primero cómo está la unidad. No depende de que la ficha de costos haya cargado.
        onAbrirHistorial?.let { abrir -> item(key = "historial") { HistorialEntrada(onAbrir = abrir) } }
        item { Spacer(Modifier.height(16.dp)) }
    }
}

@Composable
private fun FilaVacia(texto: String) {
    NxFila(principal = texto, negrita = false, flecha = false, separador = false)
}
