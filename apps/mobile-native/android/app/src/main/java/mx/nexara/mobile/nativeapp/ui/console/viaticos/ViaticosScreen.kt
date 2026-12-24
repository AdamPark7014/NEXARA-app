package mx.nexara.mobile.nativeapp.ui.console.viaticos

import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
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
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.FilaMesaDto
import mx.nexara.mobile.nativeapp.data.api.TicketPorFacturarDto
import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreFab
import mx.nexara.mobile.nativeapp.ui.console.more.RellenoConFab
import mx.nexara.mobile.nativeapp.ui.console.util.BuscarRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlert
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlertBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState

/**
 * Viáticos en un solo lugar: lo mío y, para quien firma, deposita o revisa, las solicitudes de su gente. En las dos pestañas
 * manda la secuencia de cinco pasos (`PasosViaticos`) y abre en el que espera a quien mira. La contadora suma «Por facturar» y
 * quien administra, el reporte (24-12-2026; antes la «Mesa» repetía la bandeja en otra pestaña).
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

    val soloEquipo = !state.pideViaticos
    val hayEquipo = !soloEquipo && ((state.puedeAutorizar && state.delEquipo.isNotEmpty()) || state.veMesa)
    val porFacturar = state.porFacturar
    val pestanas = buildList {
        if (!soloEquipo) add(Pestana.MIOS)
        if (soloEquipo || hayEquipo) add(Pestana.EQUIPO)
        if (porFacturar.isNotEmpty()) add(Pestana.FACTURAR)
        if (state.veMesa) add(Pestana.REPORTE)
    }
    // Por nombre y no por número: «Por facturar» aparece y se va, y no debe mover a nadie de pestaña.
    var elegida by rememberSaveable { mutableStateOf<Pestana?>(null) }
    val actual = elegida?.takeIf { it in pestanas } ?: pestanas.first()
    val enEquipo = actual == Pestana.EQUIPO

    // Quien atiende abre en lo que le espera. Se decide una vez, al leer del servidor: al resolver el último no lo mueve de pestaña.
    LaunchedEffect(state.loading) {
        if (state.loading || elegida != null || state.vacio) return@LaunchedEffect
        elegida = if (hayEquipo && PasosViaticosRules.abreEnSolicitudes(state.mios, state.delEquipo, state.quien)) Pestana.EQUIPO else pestanas.first()
    }

    val base = if (enEquipo) state.delEquipo else state.mios
    val pasos = remember(base, state.quien) { PasosViaticosRules.resumen(base, state.quien) }
    // Hasta que alguien toca un paso, abre en el primero que le espera; después respeta lo que eligió.
    var pasoTocado by rememberSaveable(actual) { mutableStateOf(false) }
    var pasoElegido by rememberSaveable(actual) { mutableStateOf<PasosViaticosRules.Paso?>(null) }
    val paso = if (pasoTocado) pasoElegido else PasosViaticosRules.inicial(pasos)
    // Buscar por persona, motivo, proyecto, vehículo o monto; cada pestaña vuelve a empezar sin búsqueda.
    var consulta by rememberSaveable(actual) { mutableStateOf("") }
    // En «Tickets por revisar» cada ticket se aprueba en su tarjeta; el viático que ya sale por su ticket no se repite.
    val tickets = if (enEquipo && paso == PasosViaticosRules.Paso.REVISAR) MesaViaticosRules.buscar(MesaViaticosRules.porRevisar(state.mesa), consulta) else emptyList()
    val lista = remember(base, paso, state.quien, consulta, state.mesa) {
        val conTicket = tickets.mapNotNull(MesaViaticosRules::viaticoDe).toSet()
        ViaticosBandejaRules.buscar(PasosViaticosRules.enPaso(base, paso, state.quien), consulta).filter { it.id !in conTicket }
    }
    var rechazando by remember { mutableStateOf<FilaMesaDto?>(null) }
    var viendoPapeles by remember { mutableStateOf<FilaMesaDto?>(null) }
    var viendoTicket by remember { mutableStateOf<TicketPorFacturarDto?>(null) }

    NxScreenScaffold(isRefreshing = state.refreshing, onRefresh = { vm.cargar(refresh = true); if (state.veMesa) vm.cargarMesa() }) {
        Column(Modifier.fillMaxSize()) {
            if (pestanas.size > 1) {
                // Vistas del módulo: las pestañas de subrayado de toda la app, sin recuento (va en los pasos).
                NxTabs(
                    options = pestanas.map { it.etiqueta },
                    selectedIndex = pestanas.indexOf(actual),
                    onSelect = { elegida = pestanas[it] },
                )
            }

            if (actual == Pestana.REPORTE) {
                ReporteViaticosSeccion()
            } else if (actual == Pestana.FACTURAR) {
                PorFacturar(
                    tickets = porFacturar,
                    puede = state.puedeFacturar,
                    ocupado = state.facturando,
                    onAbrirViatico = onAbrirViatico,
                    onVerPapeles = { viendoTicket = it },
                    onNoFacturable = vm::noFacturable,
                    onFacturar = vm::facturar,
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

                if (enEquipo) {
                    state.mesaError?.let { msg ->
                        item(key = "mesa-error") {
                            NxAlertBanner(
                                NxAlert(
                                    id = "mesa-error",
                                    title = msg,
                                    subtitle = "Los tickets por revisar pueden no estar completos.",
                                    tone = NxTone.Danger,
                                    actionLabel = "Reintentar",
                                    onAction = vm::cargarMesa,
                                ),
                            )
                        }
                    }
                }

                // «Tu saldo de viáticos» (7.3) solo en lo mío: las tres cifras en una línea y sin las que están en cero.
                if (base.isNotEmpty() || (!enEquipo && state.saldo != null)) {
                    item(key = "encabezado") {
                        NxEncabezadoDeModulo(
                            cifras = if (enEquipo) emptyList() else state.saldo?.let { SaldoViaticosRules.cifras(it) }.orEmpty(),
                            consulta = if (base.isNotEmpty()) consulta else null,
                            onConsulta = { consulta = it },
                            placeholderBusqueda = if (enEquipo) "Persona, motivo o monto" else "Motivo, proyecto o monto",
                        )
                    }
                }

                if (base.isNotEmpty()) {
                    item(key = "pasos") {
                        PasosViaticos(
                            resumen = pasos,
                            elegido = paso,
                            onElegir = { pasoTocado = true; pasoElegido = it },
                            pie = PasosViaticosRules.pie(base, NxFormat.hoyMexico()).takeIf { enEquipo },
                        )
                    }
                }

                if (state.loading && state.vacio) {
                    item { NxSkeletonList(itemCount = 4, itemHeight = 96.dp) }
                }

                items(tickets, key = { "ticket-${it.clave}" }) { fila ->
                    TarjetaDeMesa(
                        fila = fila,
                        ocupada = state.mesaOcupada == fila.clave,
                        bloqueada = state.mesaOcupada != null,
                        onAprobar = { vm.resolverFila(fila, aprobar = true) },
                        onRechazar = { rechazando = fila },
                        onAbrir = MesaViaticosRules.viaticoDe(fila)?.let { id -> { onAbrirViatico(id) } },
                        onVerPapeles = { viendoPapeles = fila },
                    )
                }

                items(lista, key = { it.id }) { viatico ->
                    TarjetaViatico(
                        viatico = viatico,
                        mostrarPersona = enEquipo,
                        mostrarPaso = paso == null,
                        puedeAutorizar = state.quien.puedeAutorizar,
                        conAccion = enEquipo && PasosViaticosRules.teTocaEn(viatico, PasosViaticosRules.Paso.AUTORIZAR, state.quien),
                        onClick = { onAbrirViatico(viatico.id) },
                    )
                }

                if (!state.loading && lista.isEmpty() && tickets.isEmpty()) {
                    item {
                        if (consulta.isNotBlank() && base.isNotEmpty()) {
                            NxEmptyState(
                                title = BuscarRules.sinResultados(consulta),
                                subtitle = "Prueba con otra palabra o quita la búsqueda.",
                                actionLabel = "Quitar búsqueda",
                                onAction = { consulta = "" },
                                icon = IconosModulo.Viaticos,
                            )
                        } else if (base.isNotEmpty()) {
                            NxEmptyState(
                                title = PasosViaticosRules.vacio(paso),
                                subtitle = "Toca otro paso para ver los demás.",
                                icon = IconosModulo.Viaticos,
                            )
                        } else if (enEquipo) {
                            // La acción de la pantalla es el «+» de la barra: el vacío solo explica.
                            NxEmptyState(
                                title = PasosViaticosRules.vacio(null),
                                subtitle = "Lo que pidan aparecerá aquí, en el paso en que vaya.",
                                icon = IconosModulo.Viaticos,
                            )
                        } else {
                            NxEmptyState(
                                title = "Todavía no pides viáticos",
                                subtitle = "Pídelo antes de gastar: di cuánto y para qué. El ticket se sube después, cuando ya gastaste.",
                                actionLabel = "Pedir viático",
                                onAction = onNuevoViatico,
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

        viendoTicket?.let { t ->
            VisorDePapeles(archivos = FacturarTicketRules.papeles(t), titulo = FacturarTicketRules.titulo(t), onClose = { viendoTicket = null })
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

        // Pedir (o asignar): el «+» de la barra, como en iPhone.
        val asignar = enEquipo && state.puedeAsignar
        if (enEquipo && asignar || actual == Pestana.MIOS) {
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

/** Las pestañas de Viáticos, con los nombres de la web. */
private enum class Pestana(val etiqueta: String) {
    MIOS("Míos"),
    EQUIPO("Solicitudes"),
    FACTURAR("Por facturar"),
    REPORTE("Reporte"),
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
    /** «Paso 3 de 5 · Por comprobar»; sobra cuando la lista ya es de un solo paso. */
    mostrarPaso: Boolean = true,
    /** Con una API vieja (sin `puedeDecidir`), si quien mira autoriza viáticos. */
    puedeAutorizar: Boolean = false,
    /** Espera tu aprobación: lleva «Aprobar» a la vista, que abre el viático en su decisión. */
    conAccion: Boolean = false,
    onClick: () -> Unit,
) {
    val solicitado = Dinero.deApi(viatico.montoSolicitado)
    val vigente = Dinero.deApi(viatico.montoVigente())
    val recortado = viatico.montoAprobado != null && vigente != solicitado
    val titulo = viatico.motivo?.trim()?.takeIf { it.isNotEmpty() }
        ?: etiquetaCategoria(viatico.categoria)
    val persona = viatico.usuario?.nombre?.trim().orEmpty()
    val fecha = viatico.fechaSolicitud?.takeIf { it.isNotBlank() }?.let(NxFormat::date).orEmpty()
    val cargo = PasosViaticosRules.cargo(viatico)
    val enQueVa = PasosViaticosRules.enQueVa(viatico).takeIf { mostrarPaso }
    val (textoEstado, tonoEstado) = estadoDeTarjeta(viatico, enEquipo = mostrarPersona, puedeAutorizar = puedeAutorizar)

    val descripcion = buildString {
        if (mostrarPersona && persona.isNotEmpty()) append("$persona. ")
        append("$titulo. ")
        append("${Dinero.pesos(vigente)}. ")
        append("$cargo. ")
        enQueVa?.let { append("$it. ") }
        append("$textoEstado. ")
        viatico.liquidacion?.desglose?.takeIf { viatico.estaPagado() }?.let { append("$it. ") }
    }

    NxPanelShell(
        onClick = onClick,
        modifier = Modifier.heightIn(min = AlturaToque).clearAndSetSemantics {
            contentDescription = descripcion
        },
    ) {
        // Mismo orden que en iPhone: motivo y monto, una línea con quién, a qué se carga, tipo y fecha, y el estado abajo.
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.Top,
            ) {
                Text(
                    titulo,
                    style = MaterialTheme.typography.titleSmall,
                    color = NxColors.Slate,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    NxDineroText(
                        Dinero.pesos(vigente),
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                        color = NxColors.Slate,
                    )
                    if (recortado) {
                        // El jefe recortó la cifra: se dice, no se esconde.
                        Text("Solicitado ${Dinero.pesos(solicitado)}", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
                    }
                }
            }
            Text(
                listOf(persona.takeIf { mostrarPersona }.orEmpty(), cargo, etiquetaCategoria(viatico.categoria), fecha)
                    .filter { it.isNotBlank() }
                    .joinToString(" · "),
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            enQueVa?.let { Text(it, style = MaterialTheme.typography.labelMedium, color = NxTheme.colors.brandText) }
            // Cuánto va de cuánto, igual que en la web (22-12-2026).
            viatico.liquidacion?.desglose?.takeIf { viatico.estaPagado() }?.let {
                Text(it, style = MaterialTheme.typography.labelMedium, color = NxColors.Slate)
            }
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                NxStatusChip(textoEstado, tonoEstado)
                Spacer(Modifier.weight(1f))
                if (conAccion) {
                    Box(
                        Modifier.heightIn(min = 36.dp).clip(NxShapes.Boton).background(NxTheme.colors.brand).padding(horizontal = 16.dp),
                        contentAlignment = Alignment.Center,
                    ) { Text("Aprobar", style = MaterialTheme.typography.labelLarge, color = Color.White) }
                } else {
                    Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(20.dp))
                }
            }
        }
    }
}
