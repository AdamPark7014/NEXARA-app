package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import androidx.compose.runtime.produceState
import mx.nexara.mobile.nativeapp.data.viaticos.ViaticosRepository
import mx.nexara.mobile.nativeapp.ui.console.viaticos.DestinoElegido
import mx.nexara.mobile.nativeapp.ui.console.viaticos.DestinoGasto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.DestinoGastoRules
import mx.nexara.mobile.nativeapp.ui.console.viaticos.OpcionesDestino
import mx.nexara.mobile.nativeapp.ui.console.viaticos.SeccionDestinoGasto

import mx.nexara.mobile.nativeapp.ui.console.more.MoreBoton
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonContorno
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonSuave
import androidx.activity.compose.BackHandler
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DirectionsCar
import androidx.compose.material.icons.outlined.LocalGasStation
import androidx.compose.material3.Icon
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.style.TextAlign
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.AsignacionActivaDto
import mx.nexara.mobile.nativeapp.data.api.SolicitudResumenDto
import mx.nexara.mobile.nativeapp.data.api.VehiculoFlotaDto
import mx.nexara.mobile.nativeapp.ui.console.PorRol
import mx.nexara.mobile.nativeapp.ui.console.activities.DateTimePickerField
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxListRow
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.NxRefreshErrorBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusLabels
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState

/**
 * «Vehículos» de Core en la app: lo que traigo asignado, mis solicitudes y la
 * flota libre. El CEO no pide vehículos: él ve [FlotillaDireccionScreen]. Salida y regreso pasan por [ChecklistVehiculoFlow] — siete fotos
 * con cámara en vivo, nunca galería. Quien lleva el inventario (Iván) además da de alta unidades.
 */
@Composable
fun VehiculosScreen(
    /** Abre el Historial de un vehículo desde su ficha (solo la de dirección); `null` = no se ofrece. */
    onOpenHistorial: ((Long, String?) -> Unit)? = null,
    /** Abre la bandeja «Revisión» (daños de la IA e incidencias); solo se ofrece a quien tiene `vehicles.review`. */
    onOpenRevision: (() -> Unit)? = null,
    /**
     * «Registrar regreso» desde la tarjeta «Ahora» o desde la actividad: al cargar, abre directo el checklist de regreso de lo que traigo
     * (un toque menos que buscar «Regreso» en la ficha). [onRegresoAbierto] apaga la bandera: se abrió o no había nada que regresar.
     */
    abrirRegreso: Boolean = false,
    onRegresoAbierto: () -> Unit = {},
) {
    val vm: VehiculosViewModel = viewModel()
    val state by vm.state.collectAsState()
    val snackbar = rememberNxSnackbarHostState()
    var solicitando by remember { mutableStateOf<VehiculoFlotaDto?>(null) }
    val context = LocalContext.current
    val esDireccion = remember(context) {
        AuthRepository(context).loadSession()?.let { u ->
            FlotillaRules.esDireccion(u.email, u.roleKey, u.orgRoleKey, u.role, u.isSuperAdmin)
        } == true
    }
    val daDeAlta = remember(context) { PorRol.daDeAltaUnidades(AuthRepository(context).loadSession()) }
    // Quien tiene `vehicles.review` (la gestora de vehículos y dirección) ve el acceso a «Revisión» con su recuento.
    val puedeRevisar = remember(context) {
        AuthRepository(context).loadSession()?.let { RevisionVehiculosRules.puedeRevisar(it.isSuperAdmin, it.permissions) } == true
    }
    val porRevisar by androidx.compose.runtime.produceState<Int?>(initialValue = null, puedeRevisar) {
        if (puedeRevisar) {
            value = runCatching {
                mx.nexara.mobile.nativeapp.data.vehicles.CapturaGuiadaRepository(context.applicationContext).danos("PROPUESTO").size
            }.getOrNull()
        }
    }
    val accesoRevision: (@Composable () -> Unit)? = if (puedeRevisar && onOpenRevision != null) {
        { RevisionVehiculosAcceso(porRevisar = porRevisar, onClick = onOpenRevision) }
    } else {
        null
    }
    var dandoDeAlta by remember { mutableStateOf(false) }

    LaunchedEffect(abrirRegreso, state.loading, state.activa) {
        if (!abrirRegreso || state.loading) return@LaunchedEffect
        val activa = state.activa
        if (activa != null && activa.pideDevolucion) {
            vm.abrirChecklist(activa.flujoDeRegreso())
        } else {
            vm.avisar("No tienes ninguna unidad por regresar")
        }
        onRegresoAbierto()
    }

    LaunchedEffect(state.mensaje) {
        val msg = state.mensaje ?: return@LaunchedEffect
        vm.limpiarMensaje()
        snackbar.showSnackbar(msg)
    }

    // Captura guiada de 5 pasos (solo con el interruptor prendido en la API): la vuelta en video, tres fotos y km/gasolina.
    val guiado = state.guiado
    if (guiado != null) {
        val kmAnterior = state.guiadoInfo?.takeIf { it.esExigida }?.ultimoRegistro?.km
        NxScreenScaffold {
            CapturaGuiadaFlow(
                titulo = guiado.titulo,
                vehiculo = guiado.vehiculo,
                info = state.guiadoInfo,
                enviando = state.enviando,
                error = state.accionError,
                onCancelar = vm::cerrarChecklist,
                onEnviar = vm::enviarCapturaGuiada,
                kmAnterior = kmAnterior,
                // Sacar una unidad del inventario pide actividad (lo exige la API con el interruptor prendido).
                actividades = state.actividades.takeIf { guiado.inventario && !guiado.devolucion },
                leerTablero = { foto -> vm.leerTablero(foto, kmAnterior ?: guiado.kmInicio) },
            )
        }
        return
    }

    val flujo = state.flujo
    if (flujo != null) {
        NxScreenScaffold {
            ChecklistVehiculoFlow(
                titulo = flujo.titulo,
                vehiculo = flujo.vehiculo,
                kmInicio = flujo.kmInicio,
                enviando = state.enviando,
                error = state.accionError,
                onCancelar = vm::cerrarChecklist,
                onEnviar = vm::enviarChecklist,
                encabezadoRegreso = flujo.encabezadoRegreso,
                leerTablero = { foto -> vm.leerTablero(foto, flujo.kmInicio) },
            )
        }
        return
    }

    val gasolina = state.gasolina
    if (gasolina != null) {
        NxScreenScaffold {
            val ficha = gasolina.ficha
            when {
                ficha != null -> CargarGasolinaFlow(
                    vehiculo = gasolina.vehiculo,
                    ficha = ficha,
                    enviando = state.enviando,
                    error = state.accionError,
                    onCancelar = vm::cerrarGasolina,
                    pideFoto = gasolina.prestamoId != null,
                    onGuardar = vm::guardarCarga,
                    leerTicket = vm::leerTicket,
                    leerTablero = { foto -> vm.leerTablero(foto, ficha.odometro?.km) },
                )
                gasolina.cargando -> Column(Modifier.padding(16.dp)) {
                    NxSkeletonList(itemCount = 3, itemHeight = 120.dp)
                }
                else -> Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    BackHandler(onBack = vm::cerrarGasolina)
                    NxErrorBlock(
                        gasolina.errorFicha ?: "No se pudo abrir la ficha del vehículo",
                        onRetry = vm::cargarFichaDeGasolina,
                    )
                    TextButton(onClick = vm::cerrarGasolina) { Text("Volver") }
                }
            }
        }
        return
    }

    if (esDireccion) {
        NxScreenScaffold {
            FlotillaDireccionScreen(
                encabezado = if (state.activa != null || accesoRevision != null) {
                    {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            accesoRevision?.invoke()
                            state.activa?.let { activa ->
                                AsignacionActivaCard(activa = activa, onAccion = vm::abrirChecklist, onGasolina = vm::abrirGasolina)
                            }
                        }
                    }
                } else {
                    null
                },
                onAviso = vm::avisar,
                onAbrirHistorial = onOpenHistorial,
            )
            NxSnackbarHost(snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
        return
    }

    NxScreenScaffold(isRefreshing = state.refreshing, onRefresh = { vm.load(refresh = true) }) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            accesoRevision?.let { acceso -> item(key = "revision") { acceso() } }
            if (state.loading) {
                item { NxSkeletonList(itemCount = 3, itemHeight = 96.dp) }
            }
            state.error?.let { msg ->
                item {
                    if (state.vacio) {
                        NxErrorBlock(msg, onRetry = { vm.load(refresh = true) })
                    } else {
                        NxRefreshErrorBanner(msg, onRetry = { vm.load(refresh = true) })
                    }
                }
            }
            state.activa?.let { activa ->
                item {
                    AsignacionActivaCard(
                        activa = activa,
                        onAccion = vm::abrirChecklist,
                        onGasolina = vm::abrirGasolina,
                    )
                }
            }
            if (state.solicitudes.isNotEmpty()) {
                item { NxSectionHeader(title = "Mis solicitudes") }
                items(state.solicitudes, key = { it.id ?: 0L }) { s -> SolicitudRow(s) }
            }
            if (state.disponibles.isNotEmpty()) {
                item { NxSectionHeader(title = "Disponibles") }
                items(state.disponibles, key = { it.id ?: 0L }) { v ->
                    DisponibleRow(
                        vehiculo = v,
                        onSolicitar = { solicitando = v },
                        onSalida = {
                            vm.abrirChecklist(
                                FlujoChecklist(
                                    id = v.id ?: 0L,
                                    vehiculo = v.etiqueta(),
                                    devolucion = false,
                                    inventario = true,
                                ),
                            )
                        },
                    )
                }
            }
            if (!state.loading && state.error == null && state.vacio) {
                item {
                    NxEmptyState(
                        title = "Sin vehículos",
                        subtitle = FlotillaRules.vacioVehiculos(daDeAlta),
                        actionLabel = "Dar de alta unidad".takeIf { daDeAlta },
                        onAction = { dandoDeAlta = true }.takeIf { daDeAlta },
                        icon = IconosModulo.Vehiculos,
                    )
                }
            }
            // Con la lista vacía el botón ya viene en el mensaje de arriba.
            if (daDeAlta && !state.vacio) {
                item(key = "dar-de-alta") {
                    MoreBotonContorno(
                        onClick = { dandoDeAlta = true },
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Dar de alta unidad") }
                }
            }
            item { Spacer(Modifier.height(16.dp)) }
        }
        NxSnackbarHost(snackbar, modifier = Modifier.align(Alignment.BottomCenter))
    }

    solicitando?.let { vehiculo ->
        SolicitarDialog(
            vehiculo = vehiculo,
            state = state,
            enviando = state.enviando,
            error = state.accionError,
            onCerrar = {
                solicitando = null
                vm.limpiarAccionError()
            },
            onSolicitar = { destino, motivo, inicio, fin ->
                vm.solicitar(
                    destino = destino,
                    vehicleId = vehiculo.id ?: 0L,
                    motivoUso = motivo,
                    fechaInicio = inicio,
                    fechaFin = fin,
                    onListo = { solicitando = null },
                )
            },
        )
    }

    if (dandoDeAlta) {
        DialogoAltaUnidad(
            enviando = state.enviando,
            error = state.accionError,
            onCerrar = {
                dandoDeAlta = false
                vm.limpiarAccionError()
            },
            onGuardar = { nombre, placas, notas -> vm.altaUnidad(nombre, placas, notas) { dandoDeAlta = false } },
        )
    }
}

@Composable
private fun DialogoAltaUnidad(
    enviando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onGuardar: (nombre: String, placas: String, notas: String) -> Unit,
) {
    var nombre by remember { mutableStateOf("") }
    var placas by remember { mutableStateOf("") }
    var notas by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = { if (!enviando) onCerrar() },
        title = { Text("Dar de alta unidad") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                NxFormTextField(value = nombre, onValueChange = { nombre = it.take(120) }, label = "Nombre")
                NxFormTextField(value = placas, onValueChange = { placas = it.take(20) }, label = "Placas (opcional)")
                NxFormTextField(
                    value = notas,
                    onValueChange = { notas = it.take(300) },
                    label = "Notas (opcional)",
                    singleLine = false,
                    minLines = 2,
                )
                error?.let { Text(it, color = NxColors.DangerText, fontSize = 13.sp) }
            }
        },
        confirmButton = {
            MoreBoton(
                onClick = { onGuardar(nombre, placas, notas) },
                enabled = nombre.isNotBlank() && !enviando,
            ) { Text(if (enviando) "Enviando…" else "Dar de alta") }
        },
        dismissButton = {
            TextButton(onClick = onCerrar, enabled = !enviando) { Text("Cancelar") }
        },
    )
}

internal fun VehiculoFlotaDto.etiqueta(): String =
    listOfNotNull(nombre?.takeIf { it.isNotBlank() }, placas?.takeIf { it.isNotBlank() })
        .joinToString(" · ")
        .ifBlank { "Vehículo" }

@Composable
internal fun AsignacionActivaCard(
    activa: AsignacionActivaDto,
    onAccion: (FlujoChecklist) -> Unit,
    onGasolina: (vehicleId: Long, vehiculo: String, prestamoId: Long?) -> Unit,
) {
    val nombre = listOfNotNull(
        activa.vehiculo?.nombre?.takeIf { it.isNotBlank() },
        activa.vehiculo?.placas?.takeIf { it.isNotBlank() },
    ).joinToString(" · ").ifBlank { "Vehículo asignado" }

    NxPanelShell {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            MosaicoVehiculo()
            Text(
                nombre,
                style = MaterialTheme.typography.titleSmall,
                color = NxColors.Slate,
                modifier = Modifier.weight(1f),
            )
            // El chip dice en qué está el vehículo, no de dónde salió (antes decía «Solicitud» aun en uso).
            NxStatusChip(FlotillaRules.estadoDeAsignacion(activa.pideSalida, activa.pideDevolucion), NxTone.Brand)
        }
        // La actividad a la que va la unidad (folio, título y cliente): sin ella el técnico no sabe para qué trabajo salió.
        activa.actividad?.let { act ->
            val linea = listOfNotNull(
                act.folio?.takeIf { it.isNotBlank() },
                act.titulo?.takeIf { it.isNotBlank() },
                act.proyecto?.takeIf { it.isNotBlank() },
            ).joinToString(" · ")
            if (linea.isNotBlank()) Text(linea, fontSize = 13.sp, color = NxColors.Fg2, maxLines = 2, modifier = SangriaMosaico)
        }
        val fechas = listOfNotNull(
            activa.inicio?.takeIf { it.isNotBlank() }?.let(NxFormat::dateTime),
            activa.fin?.takeIf { it.isNotBlank() }?.let(NxFormat::dateTime),
        ).joinToString(" → ")
        if (fechas.isNotBlank()) {
            Text(fechas, fontSize = 13.sp, color = NxColors.Muted, modifier = SangriaMosaico)
        }
        activa.odometroInicio?.let { Text("Salió con ${NxFormatoCampo.km(it.toDouble())}", fontSize = 13.sp, color = NxColors.Muted, modifier = SangriaMosaico) }
        // El combustible con el que salió, como medidor (rojo con ¼ o menos): se lee de un vistazo, no hay que leer «75 %».
        activa.combustibleInicioPct?.let { MedidorCombustible(it, SangriaMosaico) }
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (activa.pideSalida) {
                MoreBoton(
                    onClick = {
                        onAccion(
                            FlujoChecklist(
                                id = activa.id ?: 0L,
                                vehiculo = nombre,
                                devolucion = false,
                                inventario = activa.esInventario,
                            ),
                        )
                    },
                    modifier = Modifier.weight(1f),
                ) { Text("Registrar salida") }
            }
            if (activa.pideDevolucion) {
                MoreBoton(
                    onClick = { onAccion(activa.flujoDeRegreso()) },
                    modifier = Modifier.weight(1f),
                ) { Text("Registrar regreso") }
            }
        }
        // Solo con el vehículo afuera, y sin id (una solicitud sin inventario) no hay ficha que abrir.
        val vehicleId = activa.vehiculo?.id?.takeIf { it > 0 }
        if (activa.pideDevolucion && vehicleId != null) {
            // 8 dp como mínimo entre un botón y el siguiente (antes iban pegados).
            Spacer(Modifier.height(8.dp))
            MoreBotonContorno(
                // Un préstamo (no inventario) carga la gasolina a su proyecto, servicio u operativo.
                onClick = { onGasolina(vehicleId, nombre, activa.id?.takeIf { !activa.esInventario && it > 0 }) },
                modifier = Modifier.fillMaxWidth(),
            ) { Text("Cargar gasolina") }
        }
    }
}

/** Los datos bajo el nombre empiezan donde empieza el nombre (mosaico de 40 dp + 12 dp), no debajo del mosaico. */
private val SangriaMosaico = Modifier.padding(start = 52.dp)

/** El mosaico de Vehículos (la misma tinta que en Módulos e Inicio): la tarjeta se reconoce como un vehículo sin leerla. */
@Composable
private fun MosaicoVehiculo() {
    NxMosaico(ModulosRules.tintaDe(CoreExtraModule.VEHICULOS.key, NxTheme.colors.isDark), Icons.Outlined.DirectionsCar, lado = 40.dp)
}

/**
 * Medidor de combustible: bomba, barra y el porcentaje. Rojo con ¼ o menos, ámbar hasta ½, verde arriba
 * ([FlotillaRules.nivelCombustible]); TalkBack lee una sola frase y, si está bajo, qué hacer.
 */
@Composable
internal fun MedidorCombustible(pct: Int, modifier: Modifier = Modifier) {
    val p = pct.coerceIn(0, 100)
    val (relleno, texto) = when (FlotillaRules.nivelCombustible(p)) {
        FlotillaRules.NivelCombustible.BAJO -> NxColors.Danger to NxColors.DangerText
        FlotillaRules.NivelCombustible.MEDIO -> NxColors.Warning to NxColors.WarningText
        FlotillaRules.NivelCombustible.BIEN -> NxColors.Success to NxColors.SuccessText
    }
    val descripcion = FlotillaRules.descripcionCombustible(p)
    Row(
        modifier
            .fillMaxWidth()
            .padding(top = 4.dp)
            .clearAndSetSemantics { contentDescription = descripcion },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(Icons.Outlined.LocalGasStation, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(18.dp))
        Box(
            Modifier
                .weight(1f)
                .height(8.dp)
                .clip(RoundedCornerShape(4.dp))
                .background(NxColors.Border),
        ) {
            if (p > 0) {
                Box(
                    Modifier
                        .fillMaxHeight()
                        .fillMaxWidth(p / 100f)
                        .clip(RoundedCornerShape(4.dp))
                        .background(relleno),
                )
            }
        }
        Text(
            NxFormatoCampo.porcentaje(p),
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = texto,
            textAlign = TextAlign.End,
            modifier = Modifier.widthIn(min = 44.dp),
        )
    }
}

@Composable
internal fun SolicitudRow(solicitud: SolicitudResumenDto) {
    val estatus = solicitud.estatusAprobacion.orEmpty()
    val tono = when (estatus.uppercase()) {
        "APROBADA", "APROBADO" -> NxTone.Success
        "RECHAZADA", "RECHAZADO" -> NxTone.Danger
        else -> NxTone.Warning
    }
    NxListRow(
        title = listOfNotNull(
            solicitud.nombreVehiculo?.takeIf { it.isNotBlank() },
            solicitud.placasVehiculo?.takeIf { it.isNotBlank() },
        ).joinToString(" · ").ifBlank { "Solicitud" },
        subtitle = listOfNotNull(
            solicitud.fechaInicioSolicitada?.takeIf { it.isNotBlank() }?.let(NxFormat::dateTime),
            solicitud.fechaFinSolicitada?.takeIf { it.isNotBlank() }?.let(NxFormat::dateTime),
        ).joinToString(" → ").ifBlank { null },
        meta = solicitud.entregaEstatus?.takeIf { it.isNotBlank() }?.let { "Entrega: ${NxStatusLabels.label(it).lowercase()}" },
        chipText = if (estatus.isBlank()) "Pendiente" else NxStatusLabels.labelFemenino(estatus),
        chipTone = tono,
    )
}

@Composable
internal fun DisponibleRow(
    vehiculo: VehiculoFlotaDto,
    onSolicitar: () -> Unit,
    onSalida: () -> Unit,
) {
    // La misma anatomía que la unidad en uso: nombre y estado arriba, los datos debajo y las dos acciones a todo lo ancho
    // (con las palabras de la web: «Registrar salida»). Antes iban apretadas a la derecha y «Salida» no decía de qué.
    NxPanelShell {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            MosaicoVehiculo()
            Text(
                vehiculo.nombre?.takeIf { it.isNotBlank() } ?: vehiculo.etiqueta(),
                style = MaterialTheme.typography.titleSmall,
                color = NxColors.Slate,
                modifier = Modifier.weight(1f),
            )
            NxStatusChip(vehiculo.estatus?.takeIf { it.isNotBlank() }?.let { NxStatusLabels.label(it) } ?: "Disponible", NxTone.Neutral)
        }
        listOfNotNull(
            vehiculo.placas?.takeIf { it.isNotBlank() },
            vehiculo.odometroUltimo?.let { NxFormatoCampo.km(it.toDouble()) },
        ).joinToString(" · ").takeIf { it.isNotBlank() }?.let { Text(it, fontSize = 13.sp, color = NxColors.Muted, modifier = SangriaMosaico) }
        vehiculo.combustibleUltimoPct?.let { MedidorCombustible(it, SangriaMosaico) }
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            // Suaves y del ancho de su texto, como en iOS: el relleno sólido es solo del primario de la pantalla
            // («Registrar regreso» de lo que traes). Primero lo que se hace ahora (salida), luego pedirla para otro día.
            MoreBotonSuave(onClick = onSalida) { Text("Registrar salida") }
            MoreBotonSuave(onClick = onSolicitar) { Text("Solicitar") }
        }
    }
}

@Composable
private fun SolicitarDialog(
    vehiculo: VehiculoFlotaDto,
    state: VehiculosUiState,
    enviando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onSolicitar: (destino: DestinoElegido, motivo: String, inicio: String, fin: String) -> Unit,
) {
    var destino by remember { mutableStateOf<DestinoGasto?>(null) }
    var eleccion by remember { mutableStateOf<Pair<Long, String>?>(null) }
    var motivo by remember { mutableStateOf("") }
    var inicio by remember { mutableStateOf("") }
    var fin by remember { mutableStateOf("") }

    val contexto = LocalContext.current
    val opciones by produceState<OpcionesDestino?>(initialValue = null) {
        value = ViaticosRepository(contexto.applicationContext).opcionesDestino()
    }
    val elegido = DestinoGastoRules.elegido(
        destino,
        proyectoId = eleccion?.first.takeIf { destino == DestinoGasto.PROYECTO },
        clienteId = eleccion?.first.takeIf { destino == DestinoGasto.SERVICIO },
        foraneo = false,
    )
    val listo = elegido != null && motivo.isNotBlank() && inicio.isNotBlank() && fin.isNotBlank()

    AlertDialog(
        onDismissRequest = { if (!enviando) onCerrar() },
        title = { Text("Solicitar ${vehiculo.etiqueta()}") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                SeccionDestinoGasto(
                    destino = destino,
                    onDestino = { destino = it },
                    eleccion = eleccion,
                    onEleccion = { eleccion = it },
                    foraneo = false,
                    onForaneo = {},
                    opciones = opciones,
                    error = null,
                    habilitado = !enviando,
                    conForaneo = false,
                )
                NxFormTextField(
                    value = motivo,
                    onValueChange = { motivo = it.take(300) },
                    label = "Motivo",
                )
                DateTimePickerField(label = "Desde", value = inicio, onValueChange = { inicio = it })
                DateTimePickerField(label = "Hasta", value = fin, onValueChange = { fin = it })
                error?.let { Text(it, color = NxColors.DangerText, fontSize = 13.sp) }
            }
        },
        confirmButton = {
            MoreBoton(
                onClick = { onSolicitar(elegido ?: return@MoreBoton, motivo, inicio, fin) },
                enabled = listo && !enviando,
            ) { Text(if (enviando) "Enviando…" else "Solicitar") }
        },
        dismissButton = {
            TextButton(onClick = onCerrar, enabled = !enviando) { Text("Cancelar") }
        },
    )
}
