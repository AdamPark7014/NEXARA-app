package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.ui.persona.abrePersona
import mx.nexara.mobile.nativeapp.ui.enterprise.fg
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSeccionMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonDeFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import androidx.compose.ui.unit.sp
import androidx.compose.material3.HorizontalDivider
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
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
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSoloLista
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.nxRenglonAbierto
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
    /** Vuelve de pedir uno: se abre en «Míos · Todos» para que lo vea, sin importar en qué paso o pestaña estaba. */
    recienPedido: Boolean = false,
    onRecargaConsumida: () -> Unit = {},
) {
    val vm: ViaticosViewModel = viewModel()
    val state by vm.state.collectAsState()
    val snackbar = rememberNxSnackbarHostState()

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
    // Sin viáticos propios, «Míos» no dice nada: quien factura abre en lo que le falta por facturar.
    val actual = elegida?.takeIf { it in pestanas }
        ?: Pestana.FACTURAR.takeIf { it in pestanas && state.mios.isEmpty() }
        ?: Pestana.EQUIPO.takeIf { it in pestanas && PasosViaticosRules.abreEnSolicitudes(state.mios, state.delEquipo, state.quien) }
        ?: Pestana.REPORTE.takeIf {
            it in pestanas && !state.loading && !state.mesaCargando && state.error == null &&
                PasosViaticosRules.abreEnReporte(state.mios, state.delEquipo, MesaViaticosRules.porRevisar(state.mesa).size)
        }
        ?: Pestana.EQUIPO.takeIf { it in pestanas && state.mios.isEmpty() && MesaViaticosRules.porRevisar(state.mesa).isNotEmpty() }
        ?: pestanas.first()
    /** Cuántos ha pedido desde aquí: cada uno vuelve a abrir la lista en «Todos». */
    var pedidos by rememberSaveable { mutableStateOf(0) }

    LaunchedEffect(recargar) {
        if (recargar) {
            if (recienPedido) {
                elegida = Pestana.MIOS
                pedidos++
            }
            vm.cargar(refresh = true)
            onRecargaConsumida()
        }
    }
    val enEquipo = actual == Pestana.EQUIPO
    // Sin viáticos no hay qué elegir: en tableta la pantalla usa todo el ancho.
    NxSoloLista(!state.loading && state.vacio && porFacturar.isEmpty())

    // Quien atiende abre en lo que le espera. Se decide una vez, al leer del servidor: al resolver el último no lo mueve de pestaña.
    LaunchedEffect(state.loading) {
        if (state.loading || elegida != null || state.vacio) return@LaunchedEffect
        // Sin nada propio ni nada que le espere no se fija: «Por facturar» llega después y es lo suyo de quien factura.
        elegida = if (hayEquipo && PasosViaticosRules.algoLeEspera(state.delEquipo, state.quien)) Pestana.EQUIPO else pestanas.first().takeIf { state.mios.isNotEmpty() }
    }

    val base = if (enEquipo) state.delEquipo else state.mios
    val pasos = remember(base, state.quien) { PasosViaticosRules.resumen(base, state.quien) }
    // Hasta que alguien toca un paso, abre en el primero que le espera; después respeta lo que eligió.
    var pasoTocado by rememberSaveable(actual, pedidos) { mutableStateOf(pedidos > 0 && actual == Pestana.MIOS) }
    var pasoElegido by rememberSaveable(actual, pedidos) { mutableStateOf<PasosViaticosRules.Paso?>(null) }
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
                                onAction = {
                                    vm.cargar(refresh = true)
                                    // Su aviso todavía no está en pantalla si la lista no se pudo leer.
                                    if (state.mesaError != null) vm.cargarMesa()
                                },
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
                            cifras = if (enEquipo) emptyList() else state.saldo?.let { SaldoViaticosRules.cifras(it) }.orEmpty()
                                // «Por recibir» y «Por aprobar» ya los dicen los pasos, con su importe.
                                .filter { base.isEmpty() || it.clave == "paraGastar" }
                                // Si es lo mismo que ya dice «Por comprobar», no se repite la cifra.
                                .filter { cifra -> pasos.none { it.cuantos > 0 && "$" + Dinero.formatear(it.centavos) == cifra.valor } },
                            consulta = if (base.isNotEmpty()) consulta else null,
                            onConsulta = { consulta = it },
                            placeholderBusqueda = if (enEquipo) "Persona, motivo o monto" else "Motivo, proyecto o monto",
                        )
                    }
                }

                if (base.isNotEmpty()) {
                    item(key = "pasos") {
                        PasosViaticos(
                            resumen = PasosViaticosRules.visibles(pasos, paso, deposita = enEquipo && state.quien.puedeDepositar),
                            elegido = paso,
                            onElegir = { pasoTocado = true; pasoElegido = it },
                            pie = PasosViaticosRules.pie(base, NxFormat.hoyMexico()).takeIf { enEquipo },
                        )
                    }
                }

                if (state.loading && state.vacio) {
                    item { NxSkeletonList(itemCount = 4, itemHeight = 96.dp) }
                }

                if (tickets.isNotEmpty()) {
                    item(key = "tickets") {
                        NxSeccionMaqueta("Tickets por revisar") {
                            NxGrupo(vidrio = true) {
                                tickets.forEachIndexed { i, fila ->
                                    if (i > 0) HorizontalDivider(color = NxColors.BorderSubtle)
                                    TarjetaDeMesa(
                                        fila = fila,
                                        bloqueada = state.mesaOcupada != null,
                                        onAprobar = { vm.resolverFila(fila, aprobar = true) },
                                        onRechazar = { rechazando = fila },
                                        onAbrir = MesaViaticosRules.viaticoDe(fila)?.let { id -> { onAbrirViatico(id) } },
                                        onVerPapeles = { viendoPapeles = fila },
                                    )
                                }
                            }
                        }
                    }
                }

                if (lista.isNotEmpty()) {
                    item(key = "lista") {
                        var completa by rememberSaveable(actual, paso) { mutableStateOf(false) }
                        val aLaVista = if (completa || lista.size <= LIMITE_LISTA) lista else lista.take(LIMITE_LISTA)
                        NxSeccionMaqueta(
                            titulo = paso?.titulo ?: "Todos",
                            accion = if (aLaVista.size < lista.size) "Ver los ${lista.size}" else null,
                            onAccion = { completa = true },
                        ) {
                            NxGrupo(vidrio = true) {
                                mx.nexara.mobile.nativeapp.ui.enterprise.NxAbrirPrimero(aLaVista.firstOrNull()?.id, filtro = "$actual-$paso", abrir = onAbrirViatico)
                                aLaVista.forEachIndexed { i, viatico ->
                                    if (i > 0) HorizontalDivider(color = NxColors.BorderSubtle)
                                    TarjetaViatico(
                                        viatico = viatico,
                                        mostrarPersona = enEquipo,
                                        mostrarPaso = paso == null,
                                        puedeAutorizar = state.quien.puedeAutorizar,
                                        accion = when {
                                            enEquipo -> "Aprobar".takeIf { PasosViaticosRules.teTocaEn(viatico, PasosViaticosRules.Paso.AUTORIZAR, state.quien) }
                                            else -> "Comprobar".takeIf { PasosViaticosRules.teTocaEn(viatico, PasosViaticosRules.Paso.COMPROBAR, state.quien) }
                                        },
                                        onClick = { onAbrirViatico(viatico.id) },
                                    )
                                }
                            }
                        }
                    }
                }

                // Sin lista leída no se dice «Todavía no pides viáticos»: quien ya pidió pediría otra vez.
                if (!state.loading && !(state.error != null && state.vacio) && lista.isEmpty() && tickets.isEmpty()) {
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
        if (enEquipo || actual == Pestana.MIOS) {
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

/** Cuántos viáticos se ven antes de «Ver los N». */
private const val LIMITE_LISTA = 15

/** Un ticket por revisar en su renglón: qué es, de quién y cuánto; abajo, verlo, rechazarlo o aprobarlo. */
@Composable
private fun TarjetaDeMesa(
    fila: FilaMesaDto,
    bloqueada: Boolean,
    onAprobar: () -> Unit,
    onRechazar: () -> Unit,
    onAbrir: (() -> Unit)?,
    onVerPapeles: () -> Unit,
) {
    val c = NxTheme.colors
    val accion = MesaViaticosRules.accion(fila)
    val papeles = MesaViaticosRules.papeles(fila)
    Column(
        Modifier
            .fillMaxWidth()
            .then(if (onAbrir != null) Modifier.clickable(onClickLabel = "Abrir viático", onClick = onAbrir) else Modifier)
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            NxIconoTintado("viaticos")
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(
                    fila.titulo?.trim()?.ifEmpty { null } ?: MesaViaticosRules.etiqueta(fila.urgencia),
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = c.fg,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                fila.resumen?.trim()?.ifEmpty { null }?.let {
                    Text(it, fontSize = 13.sp, color = c.muted, maxLines = 3, overflow = TextOverflow.Ellipsis)
                }
                Text(
                    MesaViaticosRules.etiqueta(fila.urgencia),
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = if (fila.venceHoy == true) c.dangerText else c.muted,
                )
            }
            fila.monto?.takeIf { it > 0 }?.let { MontoDeFila(Dinero.pesos(Dinero.deApi(it))) }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End), verticalAlignment = Alignment.CenterVertically) {
            if (papeles.isNotEmpty()) NxBotonDeFila(MesaViaticosRules.textoPapeles(papeles.size), onClick = onVerPapeles)
            Spacer(Modifier.weight(1f))
            if (accion != MesaViaticosRules.Accion.NINGUNA) {
                TextButton(onClick = onRechazar, enabled = !bloqueada) {
                    Text(MesaViaticosRules.textoRechazar(fila), color = c.dangerText, style = MaterialTheme.typography.labelLarge)
                }
                NxBotonDeFila(MesaViaticosRules.textoAprobar(fila), onClick = onAprobar, habilitado = !bloqueada)
            }
        }
    }
}

@Composable
private fun MontoDeFila(texto: String) {
    NxDineroText(texto, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold), color = NxTheme.colors.fg)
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
 * Un viático en su renglón (maqueta v4): quién (en lo de los demás), para qué, y a la derecha cuánto. Va dentro de un [NxGrupo].
 *
 * Todo el renglón es un solo objetivo de toque y se lee de una sola vez con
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
    /** Lo que te toca hacer con él, a la vista: «Aprobar» en lo del equipo, «Comprobar» en lo tuyo. Abre el viático. */
    accion: String? = null,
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

    val c = NxTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            .nxRenglonAbierto(viatico.id)
            .clickable(onClickLabel = "Abrir viático", onClick = onClick)
            .clearAndSetSemantics { contentDescription = descripcion }
            .heightIn(min = 56.dp)
            .padding(horizontal = 14.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (mostrarPersona && persona.isNotEmpty()) {
            NxAvatar(persona, modifier = Modifier.abrePersona(viatico.usuarioId, persona), fotoUrl = viatico.usuario?.avatarUrl, lado = 36.dp, semilla = viatico.usuarioId?.toString())
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(
                titulo,
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                color = c.fg,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                listOf(persona.takeIf { mostrarPersona }.orEmpty(), cargo, etiquetaCategoria(viatico.categoria), fecha)
                    .filter { it.isNotBlank() }
                    .joinToString(" · "),
                fontSize = 13.sp,
                color = c.muted,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            // Con el botón a la vista, «Te toca a ti» o «falta comprobar» sobra.
            val estado = listOfNotNull(enQueVa, textoEstado.takeUnless { accion != null || (enQueVa != null && it in PasosViaticosRules.YA_LO_DICE_EL_PASO) }).joinToString(" · ")
            if (estado.isNotEmpty()) Text(estado, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = PasosViaticosRules.tono(viatico, cerrado = tonoEstado).fg(), maxLines = 2)
            // Cuánto va de cuánto, igual que en la web (22-12-2026).
            viatico.liquidacion?.desglose?.takeIf { viatico.estaPagado() }?.let { Text(it, fontSize = 12.sp, color = c.fg2) }
            // Las mismas palabras que en Aprobaciones: tocar el renglón abre el detalle, con «Rechazar».
            if (accion == "Aprobar") Text("Ver o rechazar", style = MaterialTheme.typography.labelLarge, color = c.brandText)
        }
        Column(horizontalAlignment = Alignment.End) {
            MontoDeFila(Dinero.pesos(vigente))
            // El jefe recortó la cifra: se dice, no se esconde.
            if (recortado) Text("de ${Dinero.pesos(solicitado)}", fontSize = 11.sp, color = c.muted, maxLines = 1)
            accion?.let { NxBotonDeFila(it, onClick = onClick) }
        }
    }
}
