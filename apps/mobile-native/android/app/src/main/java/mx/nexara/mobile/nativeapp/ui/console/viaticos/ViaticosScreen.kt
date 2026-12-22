package mx.nexara.mobile.nativeapp.ui.console.viaticos

import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.OutlinedTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import mx.nexara.mobile.nativeapp.ui.console.util.BuscarRules
import mx.nexara.mobile.nativeapp.data.api.FilaMesaDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreFab
import mx.nexara.mobile.nativeapp.ui.console.more.RellenoConFab
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlert
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlertBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusLabels
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState

/**
 * «Mis viáticos»: qué pedí, en qué va y cuánto queda del anticipo. Quien
 * autoriza tiene además la pestaña de su gente, con los que esperan decisión.
 *
 * Un fallo de red se enseña como aviso **encima** de la lista, nunca en su
 * lugar: el técnico que abre esto en un sótano sigue viendo lo último bueno.
 */
@Composable
fun ViaticosScreen(
    onAbrirViatico: (Long) -> Unit,
    onNuevoViatico: () -> Unit,
    onAsignarViatico: () -> Unit = {},
    /** Se pone a true al volver del alta, para releer del servidor. */
    recargar: Boolean = false,
    onRecargaConsumida: () -> Unit = {},
) {
    val vm: ViaticosViewModel = viewModel()
    val state by vm.state.collectAsState()
    val snackbar = rememberNxSnackbarHostState()
    var pestana by remember { mutableIntStateOf(0) }

    LaunchedEffect(recargar) {
        if (recargar) {
            vm.cargar(refresh = true)
            onRecargaConsumida()
        }
    }

    LaunchedEffect(state.mensaje) {
        val msg = state.mensaje ?: return@LaunchedEffect
        vm.limpiarMensaje()
        snackbar.showSnackbar(msg)
    }

    // Dirección solo ve lo del equipo; los demás mandos, sus pestañas si tienen a alguien. La gestora, la contadora
    // y dirección suman la «Mesa» de la web (13-12-2026).
    val soloEquipo = !state.pideViaticos
    val hayEquipo = !soloEquipo && state.puedeAutorizar && state.delEquipo.isNotEmpty()
    val pestanas = buildList {
        if (!soloEquipo) add(Pestana.MIOS)
        if (soloEquipo || hayEquipo) add(Pestana.EQUIPO)
        if (state.veMesa) add(Pestana.MESA)
    }
    val actual = pestanas.getOrElse(pestana) { pestanas.first() }
    val enEquipo = actual == Pestana.EQUIPO
    val enMesa = actual == Pestana.MESA
    // Bandeja de quien aprueba (tanda 4): cuatro cifras y chips sobre lo del equipo.
    var filtroEquipo by remember { mutableStateOf(ViaticosBandejaRules.Filtro.TODAS) }
    val bandeja = enEquipo && state.puedeAutorizar
    // Buscar por persona, motivo, proyecto, vehículo o monto; cada pestaña vuelve a empezar sin búsqueda.
    var consulta by rememberSaveable(actual) { mutableStateOf("") }
    val listaBase = when {
        bandeja -> ViaticosBandejaRules.filtrar(state.delEquipo, filtroEquipo, state.puedeAutorizar)
        enEquipo -> state.delEquipo
        else -> state.mios
    }
    val lista = remember(listaBase, consulta) { ViaticosBandejaRules.buscar(listaBase, consulta) }
    val hayParaBuscar = (if (enEquipo) state.delEquipo else state.mios).isNotEmpty()
    var vistaMesa by remember { mutableStateOf(MesaViaticosRules.Vista.BANDEJA) }
    var rechazando by remember { mutableStateOf<FilaMesaDto?>(null) }
    var viendoPapeles by remember { mutableStateOf<FilaMesaDto?>(null) }

    NxScreenScaffold(isRefreshing = state.refreshing, onRefresh = { vm.cargar(refresh = true); if (state.veMesa) vm.cargarMesa() }) {
        Column(Modifier.fillMaxSize()) {
            if (pestanas.size > 1) {
                // Vistas del módulo: las pestañas de subrayado de toda la app, con el recuento pegado.
                NxTabs(
                    options = pestanas.map { it.etiqueta },
                    conteos = pestanas.map {
                        when (it) {
                            Pestana.MIOS -> null
                            Pestana.EQUIPO -> state.porAutorizar.takeIf { n -> n > 0 }
                            Pestana.MESA -> state.mesa.size.takeIf { n -> n > 0 }
                        }
                    },
                    selectedIndex = pestanas.indexOf(actual),
                    onSelect = { pestana = it },
                )
            }

            if (enMesa) {
                MesaDeViaticos(
                    state = state,
                    vista = vistaMesa,
                    onVista = { vistaMesa = it },
                    onAprobar = { vm.resolverFila(it, aprobar = true) },
                    onRechazar = { rechazando = it },
                    onAbrir = { fila -> MesaViaticosRules.viaticoDe(fila)?.let(onAbrirViatico) },
                    onVerPapeles = { viendoPapeles = it },
                    onReintentar = vm::cargarMesa,
                )
            } else {

            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                // Abajo cabe el botón principal sin tapar la última tarjeta.
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = RellenoConFab + 8.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                state.error?.let { msg ->
                    item {
                        NxAlertBanner(
                            NxAlert(
                                id = "viaticos-error",
                                title = msg,
                                subtitle = if (state.vacio) null else "Abajo sigue lo último que se pudo leer.",
                                tone = NxTone.Danger,
                                actionLabel = "Reintentar",
                                onAction = { vm.cargar(refresh = true) },
                            ),
                        )
                    }
                }

                // «Tu saldo de viáticos» (7.3): solo en lo mío; quien administra lo del equipo no cambia. La lupa va en el mismo encabezado.
                if (!enEquipo && (state.saldo != null || hayParaBuscar)) {
                    item(key = "saldo") {
                        // Ola 1 (punto 4): las tres cifras en una línea, sin tarjeta ni título (cada una dice qué es) y sin las en cero.
                        NxEncabezadoDeModulo(
                            cifras = state.saldo?.let { SaldoViaticosRules.cifras(it) }.orEmpty(),
                            consulta = if (hayParaBuscar) consulta else null,
                            onConsulta = { consulta = it },
                            placeholderBusqueda = "Buscar por motivo, proyecto o monto",
                        )
                    }
                }

                if (bandeja && state.delEquipo.isNotEmpty()) {
                    item(key = "bandeja") {
                        val cifras = ViaticosBandejaRules.cifras(state.delEquipo, state.puedeAutorizar, NxFormat.hoyMexico())
                        NxEncabezadoDeModulo(
                            cifras = ViaticosBandejaRules.metricas(cifras),
                            seleccion = filtroEquipo.name.takeIf { filtroEquipo != ViaticosBandejaRules.Filtro.TODAS },
                            onCifra = { clave ->
                                ViaticosBandejaRules.Filtro.entries.firstOrNull { it.name == clave }?.let { f ->
                                    filtroEquipo = if (filtroEquipo == f) ViaticosBandejaRules.Filtro.TODAS else f
                                }
                            },
                            pastillas = ViaticosBandejaRules.Filtro.entries.map { f ->
                                NxPastilla(
                                    etiqueta = f.etiqueta,
                                    conteo = if (f == ViaticosBandejaRules.Filtro.TODAS) null
                                    else ViaticosBandejaRules.cuantos(state.delEquipo, f, state.puedeAutorizar).takeIf { it > 0 },
                                    seleccionada = filtroEquipo == f,
                                    onClick = { filtroEquipo = f },
                                )
                            },
                            consulta = consulta,
                            onConsulta = { consulta = it },
                            placeholderBusqueda = "Buscar por persona, motivo o monto",
                        )
                    }
                }

                if (state.loading && state.vacio) {
                    item { NxSkeletonList(itemCount = 4, itemHeight = 96.dp) }
                }

                items(lista, key = { it.id }) { viatico ->
                    TarjetaViatico(
                        viatico = viatico,
                        mostrarPersona = enEquipo,
                        onClick = { onAbrirViatico(viatico.id) },
                    )
                }

                if (!state.loading && lista.isEmpty()) {
                    item {
                        if (consulta.isNotBlank() && hayParaBuscar) {
                            NxEmptyState(
                                title = BuscarRules.sinResultados(consulta),
                                subtitle = "Prueba con otra palabra o quita la búsqueda.",
                                actionLabel = "Quitar búsqueda",
                                onAction = { consulta = "" },
                                icon = IconosModulo.Viaticos,
                            )
                        } else if (bandeja && state.delEquipo.isNotEmpty()) {
                            NxEmptyState(
                                title = ViaticosBandejaRules.vacio(filtroEquipo),
                                subtitle = "Prueba con otro filtro.",
                                icon = IconosModulo.Viaticos,
                            )
                        } else if (enEquipo) {
                            // La acción de la pantalla es el botón flotante (con lista o sin ella): el vacío
                            // solo explica, sin un segundo botón.
                            NxEmptyState(
                                title = "Nada por aprobar",
                                subtitle = "Tu equipo no tiene viáticos esperando tu aprobación.",
                                icon = IconosModulo.Viaticos,
                            )
                        } else {
                            NxEmptyState(
                                title = "Todavía no pides viáticos",
                                subtitle = "Pon la gasolina, toma la foto del ticket y pídelo aquí mismo. " +
                                    "No hace falta esperar a llegar a una computadora.",
                                icon = IconosModulo.Viaticos,
                            )
                        }
                    }
                }

                item { Spacer(Modifier.height(8.dp)) }
            }
            }
        }

        rechazando?.let { fila ->
            DialogoRechazo(
                fila = fila,
                onCancelar = { rechazando = null },
                onConfirmar = { motivo ->
                    rechazando = null
                    vm.resolverFila(fila, aprobar = false, motivo = motivo)
                },
            )
        }

        viendoPapeles?.let { fila ->
            VisorDePapeles(
                archivos = MesaViaticosRules.papeles(fila),
                titulo = fila.titulo?.trim()?.ifEmpty { null } ?: "Ticket",
                onClose = { viendoPapeles = null },
            )
        }

        state.mesaPregunta?.let { p ->
            AlertDialog(
                onDismissRequest = vm::cerrarPreguntaMesa,
                title = { Text("¿Es el mismo gasto?") },
                text = { Text(p.mensaje) },
                confirmButton = {
                    TextButton(onClick = { vm.juntarFila(p.fila) }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Es el mismo gasto") }
                },
                dismissButton = {
                    TextButton(
                        onClick = { vm.resolverFila(p.fila, aprobar = true, distinto = true) },
                        modifier = Modifier.heightIn(min = 48.dp),
                    ) { Text("Son dos gastos: aprobar", color = NxColors.Muted) }
                },
                containerColor = NxColors.Card,
            )
        }

        // Pedir (o asignar) es la acción de esta pantalla y la única primaria llena: un botón flotante
        // siempre a la mano del pulgar, con la lista llena o vacía (el vacío no repite el botón).
        val asignar = enEquipo && state.puedeAutorizar
        if (!enMesa && (asignar || !soloEquipo)) {
            MoreFab(
                text = if (asignar) "Asignar viático" else "Pedir viático",
                onClick = if (asignar) onAsignarViatico else onNuevoViatico,
            )
        }

        NxSnackbarHost(
            snackbar,
            modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 72.dp),
        )
    }
}

/** Las pestañas de Viáticos. */
private enum class Pestana(val etiqueta: String) {
    MIOS("Míos"),
    EQUIPO("Del equipo"),
    MESA("Mesa"),
}

/**
 * La mesa de la gestora (`/erp/gestion-viaticos`): Bandeja y Tickets por revisar, primero lo que vence hoy, con
 * aprobar y rechazar en la tarjeta. Tocar un viático lo abre.
 */
@Composable
private fun MesaDeViaticos(
    state: ViaticosUiState,
    vista: MesaViaticosRules.Vista,
    onVista: (MesaViaticosRules.Vista) -> Unit,
    onAprobar: (FilaMesaDto) -> Unit,
    onRechazar: (FilaMesaDto) -> Unit,
    onAbrir: (FilaMesaDto) -> Unit,
    onVerPapeles: (FilaMesaDto) -> Unit,
    onReintentar: () -> Unit,
) {
    val filas = MesaViaticosRules.filas(state.mesa, vista)
    val conteos = MesaViaticosRules.conteos(state.mesa)
    val pastillas: @Composable () -> Unit = {
        // Ola 2 (punto 6): la fila compacta de vistas de la mesa (Bandeja · Tickets · Reporte).
        NxEncabezadoDeModulo(
            pastillas = MesaViaticosRules.Vista.entries.map { v ->
                NxPastilla(
                    etiqueta = v.etiqueta,
                    conteo = conteos[v].takeIf { v != MesaViaticosRules.Vista.REPORTE },
                    seleccionada = v == vista,
                    onClick = { onVista(v) },
                )
            },
        )
    }
    if (vista == MesaViaticosRules.Vista.REPORTE) {
        ReporteViaticosSeccion(cabecera = pastillas)
        return
    }
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(key = "vistas") { pastillas() }
        state.mesaError?.let { msg ->
            item(key = "error") {
                NxAlertBanner(
                    NxAlert(
                        id = "mesa-error",
                        title = msg,
                        subtitle = if (state.mesa.isEmpty()) null else "Abajo sigue lo último que se pudo leer.",
                        tone = NxTone.Danger,
                        actionLabel = "Reintentar",
                        onAction = onReintentar,
                    ),
                )
            }
        }
        if (state.mesaCargando && state.mesa.isEmpty()) {
            item(key = "esqueleto") { NxSkeletonList(itemCount = 3, itemHeight = 120.dp) }
        } else if (filas.isEmpty() && state.mesaError == null) {
            item(key = "vacio") {
                NxEmptyState(
                    title = "No hay nada pendiente en esta vista",
                    subtitle = "Lo que llegue aparecerá aquí, primero lo que vence hoy.",
                    icon = IconosModulo.Viaticos,
                )
            }
        }
        items(filas, key = { it.clave }) { fila ->
            TarjetaDeMesa(
                fila = fila,
                ocupada = state.mesaOcupada == fila.clave,
                bloqueada = state.mesaOcupada != null,
                onAprobar = { onAprobar(fila) },
                onRechazar = { onRechazar(fila) },
                onAbrir = if (MesaViaticosRules.abreViatico(fila)) ({ onAbrir(fila) }) else null,
                onVerPapeles = { onVerPapeles(fila) },
            )
        }
    }
}

@Composable
private fun TarjetaDeMesa(
    fila: FilaMesaDto,
    ocupada: Boolean,
    bloqueada: Boolean,
    onAprobar: () -> Unit,
    onRechazar: () -> Unit,
    onAbrir: (() -> Unit)?,
    onVerPapeles: () -> Unit,
) {
    val accion = MesaViaticosRules.accion(fila)
    val papeles = MesaViaticosRules.papeles(fila)
    NxPanelShell(onClick = onAbrir) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.Top,
            ) {
                Text(
                    fila.titulo?.trim()?.ifEmpty { null } ?: MesaViaticosRules.etiqueta(fila.urgencia),
                    style = MaterialTheme.typography.titleSmall,
                    color = NxColors.Slate,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                NxStatusChip(
                    MesaViaticosRules.etiqueta(fila.urgencia),
                    if (fila.venceHoy == true) NxTone.Danger else NxTone.Neutral,
                )
            }
            fila.resumen?.trim()?.ifEmpty { null }?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 3, overflow = TextOverflow.Ellipsis)
            }
            fila.monto?.takeIf { it > 0 }?.let {
                NxDineroText(Dinero.pesos(Dinero.deApi(it)), style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
            }
            if (papeles.isNotEmpty()) {
                TextButton(onClick = onVerPapeles, modifier = Modifier.heightIn(min = 48.dp)) {
                    Text(MesaViaticosRules.textoPapeles(papeles.size))
                }
            }
            if (accion != MesaViaticosRules.Accion.NINGUNA) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    NxSecondaryButton(
                        text = MesaViaticosRules.textoRechazar(fila),
                        onClick = onRechazar,
                        enabled = !bloqueada,
                        contentColor = NxColors.DangerText,
                        modifier = Modifier.weight(1f),
                    )
                    NxPrimaryButton(
                        text = MesaViaticosRules.textoAprobar(fila),
                        onClick = onAprobar,
                        enabled = !bloqueada,
                        loading = ocupada,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

@Composable
private fun DialogoRechazo(fila: FilaMesaDto, onCancelar: () -> Unit, onConfirmar: (String) -> Unit) {
    var motivo by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onCancelar,
        title = { Text(MesaViaticosRules.textoRechazar(fila)) },
        text = {
            OutlinedTextField(
                value = motivo,
                onValueChange = { motivo = it },
                label = { Text("Motivo del rechazo") },
                minLines = 2,
                modifier = Modifier.fillMaxWidth(),
            )
        },
        confirmButton = {
            TextButton(onClick = { onConfirmar(motivo) }, modifier = Modifier.heightIn(min = 48.dp)) {
                Text(MesaViaticosRules.textoRechazar(fila), color = NxColors.DangerText)
            }
        },
        dismissButton = {
            TextButton(onClick = onCancelar, modifier = Modifier.heightIn(min = 48.dp)) { Text("Volver", color = NxColors.Muted) }
        },
        containerColor = NxColors.Card,
    )
}

/**
 * Un viático en la lista: la cifra manda, el estado la acompaña.
 *
 * Toda la tarjeta es un solo objetivo de toque y se lee de una sola vez con
 * lector de pantalla; los chips sueltos sonarían a lista de palabras.
 */
@Composable
internal fun TarjetaViatico(
    viatico: ViaticoDto,
    mostrarPersona: Boolean,
    onClick: () -> Unit,
) {
    val solicitado = Dinero.deApi(viatico.montoSolicitado)
    val vigente = Dinero.deApi(viatico.montoVigente())
    val recortado = viatico.montoAprobado != null && vigente != solicitado
    val titulo = viatico.motivo?.trim()?.takeIf { it.isNotEmpty() }
        ?: etiquetaCategoria(viatico.categoria)
    val persona = viatico.usuario?.nombre?.trim().orEmpty()
    val fecha = viatico.fechaSolicitud?.takeIf { it.isNotBlank() }?.let(NxFormat::date).orEmpty()
    val actividad = viatico.actividad?.anNumber?.trim().orEmpty()

    val descripcion = buildString {
        if (mostrarPersona && persona.isNotEmpty()) append("$persona. ")
        append("$titulo. ")
        append("${Dinero.pesos(vigente)}. ")
        append("${NxStatusLabels.label(viatico.estatus)}. ")
        resumenLiquidacion(viatico.liquidacion)?.let { append("${it.first}. ") }
        viatico.liquidacion?.desglose?.takeIf { viatico.estaPagado() }?.let { append("$it. ") }
    }

    NxPanelShell(
        onClick = onClick,
        modifier = Modifier.heightIn(min = AlturaToque).clearAndSetSemantics {
            contentDescription = descripcion
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.Top,
            ) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    if (mostrarPersona && persona.isNotEmpty()) {
                        Text(
                            persona,
                            style = MaterialTheme.typography.labelLarge,
                            color = NxColors.BrandDark,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Text(
                        titulo,
                        style = MaterialTheme.typography.titleSmall,
                        color = NxColors.Slate,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        listOf(etiquetaCategoria(viatico.categoria), fecha, actividad)
                            .filter { it.isNotBlank() }
                            .joinToString(" · "),
                        style = MaterialTheme.typography.labelMedium,
                        color = NxColors.Muted,
                        // Categoría, fecha y actividad bajan a un segundo renglón antes de cortarse (web 16afc6c).
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Column(horizontalAlignment = Alignment.End) {
                    NxDineroText(
                        Dinero.pesos(vigente),
                        style = MaterialTheme.typography.headlineSmall,
                        color = NxColors.Slate,
                    )
                    if (recortado) {
                        // El jefe recortó la cifra: se dice, no se esconde.
                        Text(
                            "pediste ${Dinero.pesos(solicitado)}",
                            style = MaterialTheme.typography.labelSmall,
                            color = NxColors.Muted,
                        )
                    }
                }
            }
            ChipsDeViatico(viatico)
            // Cuánto va de cuánto, igual que en la web (22-12-2026).
            viatico.liquidacion?.desglose?.takeIf { viatico.estaPagado() }?.let {
                Text(it, style = MaterialTheme.typography.labelMedium, color = NxColors.Slate)
            }
        }
    }
}
