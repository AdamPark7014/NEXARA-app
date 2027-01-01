package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import mx.nexara.mobile.nativeapp.ui.console.util.con
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBoton
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonContorno
import mx.nexara.mobile.nativeapp.ui.console.util.NxContactoAcciones
import androidx.compose.foundation.clickable
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.DropdownMenu
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.PictureAsPdf
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import androidx.compose.material3.AlertDialog
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedButton
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionGrupoDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionPartidaDto
import mx.nexara.mobile.nativeapp.ui.common.DocumentoDialog
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.console.more.MoreCabecera
import mx.nexara.mobile.nativeapp.ui.console.more.MoreTarjeta
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState

/**
 * Una cotización por dentro.
 *
 * El editor de la web tiene cinco secciones (portada, objetivo, alcance, planos
 * y partidas) porque ahí se **arma** la propuesta. Aquí se consulta, así que el
 * orden es otro: primero de quién es y cuánto, luego en qué se va ese dinero
 * —las partidas agrupadas en Equipos, Materiales y Mano de obra, que es la
 * pregunta que hace un cliente delante—, después lo que se prometió (términos)
 * y quién respondió por ella. Y arriba del todo, el PDF: el documento que el
 * cliente ya tiene, para enseñarlo o reenviarlo desde donde estés. Debajo, lo único que se decide aquí
 * y solo cuando el estado lo permite ([CotizacionesRules.accion]): decir que ya salió y marcarla como ganada.
 */
@Composable
fun CotizacionDetalleScreen(
    cotizacionId: Long,
    /** El proyecto que nació de ella (fila «Proyecto» de la ficha); null = el rol no abre Proyectos. */
    onAbrirProyecto: ((Long) -> Unit)? = null,
    /** «Editar»: abre la misma pantalla con que se crea. null = no se ofrece. */
    onEditar: ((Long) -> Unit)? = null,
    /** Vuelve de editar: se relee sin borrar lo que está a la vista. */
    recargar: Boolean = false,
    onRecargaConsumida: () -> Unit = {},
    /** Cambió de sección: la lista de la que se vino se relee. */
    onCambioDeSeccion: () -> Unit = {},
    vm: CotizacionDetalleViewModel = viewModel(),
) {
    val state by vm.state.collectAsState()
    val snackbar = rememberNxSnackbarHostState()
    var dialogo by remember { mutableStateOf<CotizacionesRules.Accion?>(null) }
    // «¿Para qué es?» (8.2): vive en la pantalla para que el diálogo de la acción la mande junto.
    var destino by remember(cotizacionId, state.cotizacion?.segmento, state.cotizacion?.seccion) { mutableStateOf(DestinoCotizacionRules.sugerido(state.cotizacion?.segmento, state.cotizacion?.seccion)) }
    var eleccionPropia by remember(cotizacionId, state.cotizacion?.segmento, state.cotizacion?.seccion) { mutableStateOf<Pair<Long, String>?>(null) }
    val eleccion = eleccionPropia ?: DestinoCotizacionRules.propio(destino, state.opcionesDestino, listOf(state.cotizacion?.clientCompany, state.cotizacion?.clientName))
    var eligiendoDestino by remember(cotizacionId) { mutableStateOf(false) }
    val lista = androidx.compose.foundation.lazy.rememberLazyListState()
    val borradorListo = state.cotizacion?.let { CotizacionesRules.accion(it) } == CotizacionesRules.Accion.MARCAR_ENVIADA
    val aprobacion = CotizacionAprobacionRules.paso(borradorListo, state.cotizacion?.autorizacion)
    // Mientras falta la firma no sale al cliente: el «¿para qué es?» se pregunta cuando ya se puede enviar.
    val pideDestino = DestinoCotizacionRules.pide(state.cotizacion) && aprobacion == CotizacionAprobacionRules.Paso.LIBRE
    LaunchedEffect(pideDestino) { if (pideDestino) vm.cargarOpcionesDestino() }
    val elegido = if (pideDestino) DestinoCotizacionRules.elegido(destino, eleccion?.first) else null
    val faltaDestino = if (pideDestino) DestinoCotizacionRules.falta(destino, eleccion?.first) else null

    LaunchedEffect(cotizacionId) { vm.cargar(cotizacionId) }
    LaunchedEffect(recargar) {
        if (recargar) {
            vm.refrescar()
            onRecargaConsumida()
        }
    }
    var correoAbierto by remember { mutableStateOf(false) }
    var seguimiento by remember { mutableStateOf<CotizacionSeguimientoRules.Accion?>(null) }

    // En el ámbito de la pantalla: `limpiarAccion` cambia la clave y cancelaría el aviso a media frase.
    val alcance = rememberCoroutineScope()
    // «¿Para qué es?» va después de la cabeza y de los avisos que haya arriba.
    val verDestino: () -> Unit = {
        alcance.launch { lista.animateScrollToItem(1 + listOfNotNull(state.avisoRefresco, state.errorPdf).size) }
    }
    LaunchedEffect(state.avisoAccion) {
        val aviso = state.avisoAccion ?: return@LaunchedEffect
        vm.limpiarAccion()
        alcance.launch { snackbar.showSnackbar(aviso) }
    }

    NxScreenScaffold(isRefreshing = state.refrescando, onRefresh = vm::refrescar) {
        // Ola 2 (punto 4): el total y la acción principal viven en un dock fijo abajo (siempre a la vista, aunque la propuesta tenga
        // veinte partidas); la lista deja su holgura de abajo según lo que mida el dock.
        val densidad = LocalDensity.current
        var alturaDock by remember { mutableStateOf(0.dp) }
        val cotizacion = state.cotizacion
        val accion = cotizacion?.let { CotizacionesRules.accion(it) }
        LazyColumn(
            state = lista,
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 16.dp + alturaDock),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            state.avisoRefresco?.let { aviso ->
                item(key = "aviso") { MoreAvisoDesactualizado(aviso, onCerrar = vm::descartarAviso) }
            }

            if (state.cargando && !state.hayDatos) {
                item(key = "esqueleto") { NxSkeletonList(itemCount = 3, itemHeight = 150.dp) }
            }

            // Error y vacío nunca coinciden: el error solo se pinta cuando no
            // hay detalle cargado, y el vacío solo cuando sí lo hay.
            state.error?.takeIf { !state.hayDatos }?.let { error ->
                item(key = "error") { NxErrorBlock(error, onRetry = { vm.cargar(cotizacionId) }) }
            }

            if (cotizacion != null) {
                item(key = "cabeza") {
                    CabezaDeCotizacion(cotizacion, onAbrirProyecto, onSeccion = { area -> vm.cambiarSeccion(area, onCambioDeSeccion) })
                }

                // El PDF ya no ocupa un bloque de la lista: sus botones están en el dock. Aquí solo su aviso si falló.
                state.errorPdf?.let { error ->
                    item(key = "pdf-error") {
                        NxErrorBlock(error, onRetry = { vm.limpiarErrorPdf(); vm.abrirPdf() }, solo = false)
                    }
                }

                if (accion != null && pideDestino) {
                    item(key = "destino") {
                        SeccionMandarA(
                            destino = destino,
                            onDestino = {
                                if (destino != it) eleccionPropia = null
                                destino = it
                            },
                            eleccion = eleccion,
                            opciones = state.opcionesDestino,
                            error = state.errorOpcionesDestino,
                            onReintentar = vm::cargarOpcionesDestino,
                            habilitado = !state.enviandoAccion,
                            onElegir = { eligiendoDestino = true },
                        )
                    }
                }
                CotizacionesRules.avisoFaltas(cotizacion)?.let { faltan ->
                    item(key = "faltas") {
                        Text(faltan, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                    }
                }

                item(key = "importes") { ImportesDeCotizacion(cotizacion, conTotal = false) }

                partidasDeCotizacion(cotizacion)

                terminosDeCotizacion(cotizacion)

                participantesDeCotizacion(cotizacion)

                item(key = "planos-paquetes") {
                    PlanosYPaquetes(cotizacion) { aviso ->
                        vm.refrescar()
                        alcance.launch { snackbar.showSnackbar(aviso) }
                    }
                }

                val otras = CotizacionSeguimientoRules.acciones(cotizacion, vm.puedeAsignar)
                if (otras.isNotEmpty()) {
                    item(key = "otras-acciones") {
                        OtrasAcciones(otras, habilitadas = !state.enviandoAccion) { elegida ->
                            vm.limpiarAccion()
                            if (elegida == CotizacionSeguimientoRules.Accion.PASAR) vm.cargarCompaneros()
                            if (elegida == CotizacionSeguimientoRules.Accion.APOYO) vm.cargarAsignables()
                            seguimiento = elegida
                        }
                    }
                }
                item(key = "plantilla-versiones") {
                    PlantillaYVersiones(cotizacionId, cotizacion.updatedAt) { aviso -> alcance.launch { snackbar.showSnackbar(aviso) } }
                }
            }

        }

        if (cotizacion != null) {
            DockDeCotizacion(
                cotizacion = cotizacion,
                accion = accion,
                falta = faltaDestino,
                botonFalta = DestinoCotizacionRules.botonFalta(destino),
                onFalta = {
                    if (DestinoCotizacionRules.abreLista(destino, state.opcionesDestino, state.errorOpcionesDestino)) {
                        eligiendoDestino = true
                    } else {
                        verDestino()
                    }
                },
                descargando = state.descargandoPdf,
                onAccion = { accion?.let { dialogo = it } },
                onPdf = vm::abrirPdf,
                onPdfInterno = vm::abrirPdfInterno,
                aprobacion = aprobacion,
                porQueAprobacion = CotizacionAprobacionRules.porQue(borradorListo, cotizacion.autorizacion, cotizacion.margen?.minimo),
                enviando = state.enviandoAccion,
                // Con una hoja abierta el error se lee en ella.
                errorAprobacion = state.errorAccion.takeIf { dialogo == null && seguimiento == null && !correoAbierto },
                onPedirAprobacion = vm::pedirAprobacion,
                onCorreo = if (aprobacion == CotizacionAprobacionRules.Paso.LIBRE && CotizacionesRules.puedeIrPorCorreo(cotizacion)) ({ correoAbierto = true }) else null,
                onEditar = onEditar?.takeIf { EditarCotizacionRules.puede(cotizacion) }?.let { abrir -> { abrir(cotizacionId) } },
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .onSizeChanged { alturaDock = with(densidad) { it.height.toDp() } },
            )
        }

        NxSnackbarHost(
            snackbar,
            modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 16.dp + alturaDock),
        )
    }

    destino?.takeIf { eligiendoDestino && pideDestino }?.let { elegidoEn ->
        HojaMandarA(
            destino = elegidoEn,
            opciones = DestinoCotizacionRules.conSuCliente(state.opcionesDestino, listOf(state.cotizacion?.clientCompany, state.cotizacion?.clientName)),
            onEleccion = {
                eleccionPropia = it
                eligiendoDestino = false
                // Lo elegido queda a la vista antes de enviarla.
                verDestino()
            },
            onCerrar = { eligiendoDestino = false },
        )
    }

    val abierta = state.cotizacion
    if (abierta != null && correoAbierto) {
        HojaEnviarPorCorreo(
            cotizacion = abierta,
            enviando = state.enviandoAccion,
            error = state.errorAccion,
            onCerrar = { correoAbierto = false; vm.limpiarAccion() },
            onEnviar = { para, copias, mensaje -> vm.enviarPorCorreo(para, copias, mensaje, elegido) { correoAbierto = false } },
        )
    }
    if (abierta != null) {
        val cerrar = {
            dialogo = null
            vm.limpiarAccion()
        }
        when (dialogo) {
            CotizacionesRules.Accion.MARCAR_ENVIADA -> DialogoMarcarEnviada(
                enviando = state.enviandoAccion,
                error = state.errorAccion,
                onCerrar = cerrar,
                onConfirmar = { medio -> vm.marcarEnviada(medio, elegido) { dialogo = null } },
            )
            CotizacionesRules.Accion.GANAR -> HojaGanar(
                texto = CotizacionesRules.confirmacionGanar(abierta),
                enviando = state.enviandoAccion,
                error = state.errorAccion,
                onCerrar = cerrar,
                onConfirmar = { medio -> vm.ganar(medio, elegido) { dialogo = null } },
            )
            null -> Unit
        }
        seguimiento?.let { accion ->
            HojaDeSeguimiento(
                accion = accion,
                state = state,
                onCerrar = { seguimiento = null; vm.limpiarAccion() },
                onReintentarCompaneros = vm::cargarCompaneros,
                onPasar = { id, nota -> vm.pasar(id, nota) { seguimiento = null } },
                onReintentarAsignables = vm::cargarAsignables,
                onPedirApoyo = { id, nota -> vm.pedirApoyo(id, nota) { seguimiento = null } },
                onMotivo = { motivo ->
                    if (accion == CotizacionSeguimientoRules.Accion.PERDER) vm.perder(motivo) { seguimiento = null }
                    else vm.descartar(motivo) { seguimiento = null }
                },
                onConfirmar = {
                    when (accion) {
                        CotizacionSeguimientoRules.Accion.RETOMAR -> vm.retomar { seguimiento = null }
                        CotizacionSeguimientoRules.Accion.CREAR_PROYECTO -> vm.crearProyecto { seguimiento = null }
                        else -> vm.revisar { seguimiento = null }
                    }
                },
            )
        }
    }

    // El PDF dentro de la app: se ve aunque el teléfono no tenga lector, y desde aquí se guarda
    // (selector de carpeta de Android) o se manda por WhatsApp con su nombre y su tipo.
    state.pdfAbierto?.let { pdf ->
        DocumentoDialog(
            archivo = pdf.archivo,
            titulo = pdf.titulo,
            mime = "application/pdf",
            onClose = vm::cerrarPdf,
        )
    }
}

/**
 * El dock fijo de la ficha (Ola 2, punto 4): arriba el TOTAL (con los centavos más chicos) y a la derecha el PDF como acción secundaria;
 * abajo UN botón principal de 56: lo que toca decidir («Marcar como enviada», «La ganamos») o, si no hay nada que decidir, «PDF final».
 * Con una acción pendiente, «PDF» abre un menú con el final (para el cliente) y el interno (con costo y margen). Si falta algo antes de la
 * acción (el «¿para qué es?») el botón lo dice ([botonFalta]) y lleva a elegirlo ([onFalta]); sin [onFalta] se apaga y el motivo va encima.
 */
@Composable
internal fun DockDeCotizacion(
    cotizacion: CotizacionDetalleDto,
    accion: CotizacionesRules.Accion?,
    falta: String?,
    descargando: Boolean,
    onAccion: () -> Unit,
    onPdf: () -> Unit,
    onPdfInterno: () -> Unit,
    modifier: Modifier = Modifier,
    onCorreo: (() -> Unit)? = null,
    onEditar: (() -> Unit)? = null,
    aprobacion: CotizacionAprobacionRules.Paso = CotizacionAprobacionRules.Paso.LIBRE,
    porQueAprobacion: String? = null,
    enviando: Boolean = false,
    errorAprobacion: String? = null,
    onPedirAprobacion: () -> Unit = {},
    botonFalta: String = "",
    onFalta: (() -> Unit)? = null,
) {
    val c = NxTheme.colors
    val moneda = cotizacion.currency?.trim()?.uppercase()?.takeIf { it.isNotEmpty() && it != "MXN" }
    var menu by remember { mutableStateOf(false) }
    Column(
        modifier
            .fillMaxWidth()
            .background(NxColors.Card),
    ) {
        // El filo de arriba separa el dock de la lista que pasa por detrás (plano, sin sombra: se ve igual en claro y en oscuro).
        HorizontalDivider(color = NxColors.Border)
        Column(
            Modifier.fillMaxWidth().navigationBarsPadding().padding(start = 16.dp, end = 8.dp, top = 6.dp, bottom = 12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            val total: @Composable (Modifier) -> Unit = { m -> Row(m, verticalAlignment = Alignment.CenterVertically) {
                Text("Total", style = MaterialTheme.typography.labelMedium, color = c.muted)
                Spacer(Modifier.width(8.dp))
                NxDineroText(
                    CotizacionesRules.pesos(cotizacion.total) + (moneda?.let { " $it" } ?: ""),
                    style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold),
                    color = c.fg,
                    modifier = Modifier.weight(1f),
                )
                if (accion != null && cotizacion.margenReservado == true) {
                    NxTextButton(text = if (descargando) "Bajando…" else "PDF", onClick = onPdf, enabled = !descargando, icon = Icons.Default.PictureAsPdf, contentColor = c.fg2)
                } else if (accion != null) {
                    Box {
                        NxTextButton(
                            text = if (descargando) "Bajando…" else "PDF",
                            onClick = { menu = true },
                            enabled = !descargando,
                            icon = Icons.Default.PictureAsPdf,
                            contentColor = c.fg2,
                        )
                        DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                            DropdownMenuItem(text = { Text("PDF final (para el cliente)") }, onClick = { menu = false; onPdf() })
                            DropdownMenuItem(text = { Text("PDF interno (con costo y margen)") }, onClick = { menu = false; onPdfInterno() })
                        }
                    }
                } else if (cotizacion.margenReservado != true) {
                    NxTextButton(text = "PDF interno", onClick = onPdfInterno, enabled = !descargando, contentColor = c.fg2)
                }
            } }
            porQueAprobacion?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.muted, modifier = Modifier.padding(end = 8.dp)) }
            falta?.takeIf { onFalta == null }?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText, modifier = Modifier.padding(end = 8.dp)) }
            errorAprobacion?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText, modifier = Modifier.padding(end = 8.dp)) }
            val esBorrador = accion == CotizacionesRules.Accion.MARCAR_ENVIADA
            val secundarios: @Composable androidx.compose.foundation.layout.RowScope.(Modifier) -> Unit = { m ->
                if (onCorreo != null) {
                    NxTextButton(
                        text = if (esBorrador) "Ya la envié" else "Reenviar por correo",
                        onClick = if (esBorrador) onAccion else onCorreo,
                        enabled = falta == null,
                        modifier = m,
                    )
                }
                if (onEditar != null) NxTextButton(text = "Editar", onClick = onEditar, modifier = m)
            }
            val principal: @Composable (Modifier) -> Unit = { m ->
                Box(m) {
                    // Un borrador listo se manda desde aquí; «Ya la envié» (salió por fuera) queda abajo.
                    if (aprobacion != CotizacionAprobacionRules.Paso.LIBRE) {
                        val pedir = aprobacion == CotizacionAprobacionRules.Paso.PEDIR
                        NxPrimaryButton(
                            text = if (pedir) "Pedir aprobación" else "La tiene dirección",
                            onClick = onPedirAprobacion,
                            enabled = pedir && !enviando,
                            loading = pedir && enviando,
                            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                        )
                    } else if (accion != null && falta != null && onFalta != null) {
                        NxPrimaryButton(text = botonFalta, onClick = onFalta, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp))
                    } else if (accion == CotizacionesRules.Accion.MARCAR_ENVIADA && onCorreo != null) {
                        NxPrimaryButton(
                            text = "Enviar por correo",
                            onClick = onCorreo,
                            enabled = falta == null,
                            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                        )
                    } else if (accion != null) {
                        NxPrimaryButton(
                            text = when (accion) {
                                CotizacionesRules.Accion.MARCAR_ENVIADA -> "Marcar como enviada"
                                CotizacionesRules.Accion.GANAR -> "La ganamos"
                            },
                            onClick = onAccion,
                            enabled = falta == null,
                            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                        )
                    } else {
                        NxPrimaryButton(
                            text = if (descargando) "Bajando…" else "PDF final",
                            onClick = onPdf,
                            enabled = !descargando,
                            loading = descargando,
                            icon = Icons.Default.PictureAsPdf,
                            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                        )
                    }
                }
            }
            // En tableta cabe todo en un renglón, con el total: en dos, el dock tapaba «¿Para qué es?» y las partidas.
            androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth().padding(end = 8.dp)) {
                if (maxWidth >= 720.dp) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        total(Modifier.weight(1f))
                        secundarios(Modifier)
                        principal(Modifier.width(240.dp))
                    }
                } else if (maxWidth >= 560.dp) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        total(Modifier.fillMaxWidth())
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            secundarios(Modifier)
                            principal(Modifier.weight(1f))
                        }
                    }
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        total(Modifier.fillMaxWidth())
                        principal(Modifier.fillMaxWidth())
                        if (onEditar != null || onCorreo != null) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) { secundarios(Modifier.weight(1f)) }
                        }
                    }
                }
            }
        }
    }
}

/** «Enviar por correo», como en la web: para, copia y mensaje. El PDF va adjunto y el cliente recibe el enlace para firmarla o rechazarla. */
@Composable
private fun HojaEnviarPorCorreo(
    cotizacion: CotizacionDetalleDto,
    enviando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onEnviar: (String, String, String) -> Unit,
) {
    var para by rememberSaveable(cotizacion.id) { mutableStateOf((cotizacion.clientEmail ?: cotizacion.sentToEmail).orEmpty().trim()) }
    var copias by rememberSaveable(cotizacion.id) { mutableStateOf("") }
    var mensaje by rememberSaveable(cotizacion.id) { mutableStateOf(EditarCotizacionRules.mensajeInicial(cotizacion)) }
    var intentado by remember { mutableStateOf(false) }
    val problema = EditarCotizacionRules.problemaDeCorreo(para, copias)
    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Enviar por correo",
        subtitulo = "Va el PDF y un enlace para firmarla o rechazarla",
        abrirCompleta = true,
        etiquetaAccion = "Enviar",
        onAccion = {
            intentado = true
            if (problema == null) onEnviar(para, copias, mensaje)
        },
        accionHabilitada = problema == null || !intentado,
        accionCargando = enviando,
        etiquetaCancelar = "Cancelar",
    ) {
        Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            NxFormTextField(value = para, onValueChange = { para = it.take(200) }, label = "Para", readOnly = enviando, keyboardType = KeyboardType.Email)
            NxFormTextField(
                value = copias,
                onValueChange = { copias = it.take(1_000) },
                label = "Con copia (opcional, separa con coma)",
                readOnly = enviando,
                keyboardType = KeyboardType.Email,
            )
            NxFormTextField(
                value = mensaje,
                onValueChange = { mensaje = it.take(4_000) },
                label = "Mensaje",
                singleLine = false,
                minLines = 5,
                readOnly = enviando,
                imeAction = ImeAction.Default,
            )
            if (intentado && problema != null) Text(problema, style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText)
            Text(
                "Al enviarla queda bloqueada; si la cambias después, sale como una revisión nueva.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
            error?.let { NxErrorBlock(it) }
        }
    }
}

@Composable
private fun DialogoMarcarEnviada(
    enviando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onConfirmar: (CotizacionesRules.MedioEnvio) -> Unit,
) {
    var medio by remember { mutableStateOf(CotizacionesRules.MedioEnvio.WHATSAPP) }
    AlertDialog(
        onDismissRequest = { if (!enviando) onCerrar() },
        title = {
            Text(
                "¿Cómo salió?",
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                color = NxColors.Slate,
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                CotizacionesRules.MedioEnvio.entries.forEach { opcion ->
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable(enabled = !enviando) { medio = opcion },
                    ) {
                        RadioButton(selected = medio == opcion, onClick = { medio = opcion }, enabled = !enviando)
                        Text(opcion.etiqueta, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                    }
                }
                error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
            }
        },
        confirmButton = {
            MoreBoton(
                onClick = { onConfirmar(medio) },
                enabled = !enviando,
            ) { Text(if (enviando) "Enviando…" else "Marcar como enviada", fontWeight = FontWeight.SemiBold) }
        },
        dismissButton = {
            TextButton(onClick = onCerrar, enabled = !enviando) { Text("Mejor no") }
        },
    )
}

/**
 * La ficha (dirección v2): arriba, sin tarjeta, el folio con su estado, el cliente en grande y el proyecto; debajo, las etapas del flujo
 * (Borrador › Enviada › Ganada › Proyecto › Facturada) y los datos para decidir. Mismas etapas que la ficha de la web (`etapasDe`).
 */
@Composable
internal fun CabezaDeCotizacion(
    cotizacion: CotizacionDetalleDto,
    onAbrirProyecto: ((Long) -> Unit)? = null,
    /** Cambiar de sección; null = solo se lee. */
    onSeccion: ((CotizacionesRules.Area) -> Unit)? = null,
) {
    val c = NxTheme.colors
    val estado = CotizacionesRules.estado(cotizacion.estado)
    val etapas = remember(cotizacion) { CotizacionesRules.etapas(cotizacion) }
    val cliente = cotizacion.clientCompany?.trim()?.ifEmpty { null } ?: cotizacion.clientName?.trim()?.ifEmpty { null }

    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    cotizacion.folio?.trim()?.ifEmpty { null } ?: "Sin folio",
                    style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"),
                    color = c.muted,
                    modifier = Modifier.weight(1f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                NxStatusChip(CotizacionesRules.etiquetaEstado(cotizacion), estado.tono())
            }
            val abrirCliente = LocalAbrirFicha.current.clienteComercial.con(cotizacion.salesClientId).takeIf { cliente != null }
            Row(
                modifier = if (abrirCliente != null) {
                    Modifier.fillMaxWidth().heightIn(min = 48.dp)
                        .clickable(role = androidx.compose.ui.semantics.Role.Button, onClickLabel = "Abrir la ficha del cliente", onClick = abrirCliente)
                } else {
                    Modifier.fillMaxWidth()
                },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    cliente ?: "Sin cliente",
                    style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold),
                    color = c.fg,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (abrirCliente != null) {
                    Icon(androidx.compose.material.icons.Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = c.muted, modifier = Modifier.size(20.dp))
                }
            }
            cotizacion.projectName?.trim()?.ifEmpty { null }?.let { Text(it, style = MaterialTheme.typography.bodyLarge, color = c.fg2) }
        }

        EtapasDeCotizacion(etapas)

        // Ola 2 (punto 4): los datos en TRES líneas (antes eran hasta diez filas de «etiqueta — valor»): quién, cuándo y quién la hizo.
        // Lo que salió de ella una vez ganada (proyecto, factura, cobro) solo aparece cuando existe.
        MoreTarjeta {
            // El cliente ya es el título: aquí solo va el contacto, si es otro nombre, y qué tipo de cliente es.
            val contacto = cotizacion.clientName?.trim()?.takeUnless { it.equals(cliente, ignoreCase = true) }
            val quien = listOfNotNull(contacto, CotizacionesRules.tipoVisible(cotizacion.segmentoEtiqueta)).filter { it.isNotBlank() }.joinToString(" · ")
            val cuando = listOfNotNull(
                CotizacionesRules.fechaCorta(cotizacion.issueDate)?.let { if (estado == CotizacionesRules.Estado.BORRADOR) "Hecha $it" else "Emitida $it" },
                CotizacionesRules.fechaCorta(cotizacion.validUntil)?.let { "vigente hasta $it" },
                CotizacionesRules.fechaCorta(cotizacion.sentAt)?.let { "enviada $it" },
            ).joinToString(" · ")
            val quienLaHizo = listOfNotNull(
                cotizacion.elaboro?.nombre?.takeIf { it.isNotBlank() }?.let { "Elaboró $it" },
                cotizacion.sentToEmail?.takeIf { it.isNotBlank() }?.let { "a $it" },
            ).joinToString(" · ")
            LineaResumen(quien, principal = true)
            // El cliente se contacta desde aquí: Llamar, WhatsApp, Correo y Mapa con lo que trae la cotización (sin dato, sin botón).
            NxContactoAcciones(
                telefono = cotizacion.clientPhone,
                correo = cotizacion.clientEmail ?: cotizacion.sentToEmail,
                direccion = cotizacion.clientAddress,
            )
            LineaResumen(cuando)
            LineaResumen(quienLaHizo)
            // De qué sección es. La que ya vive en un proyecto es de Proyectos y no se cambia aquí. Una API vieja no la manda.
            cotizacion.seccion?.let { valor ->
                val area = CotizacionesRules.Area.de(valor)
                var eligiendo by remember { mutableStateOf(false) }
                if (onSeccion != null && cotizacion.hilo?.proyecto == null) LineaToque("Sección", area.etiqueta) { eligiendo = true } else Linea("Sección", area.etiqueta)
                if (eligiendo) {
                    mx.nexara.mobile.nativeapp.ui.console.viaticos.HojaDeEleccion(
                        titulo = "¿De qué sección es?",
                        opciones = CotizacionesRules.Area.ELEGIBLES.map { it.ordinal.toLong() to it.etiqueta },
                        vacio = "",
                        onElegir = { (id, _) ->
                            eligiendo = false
                            val nueva = CotizacionesRules.Area.entries[id.toInt()]
                            if (nueva != area) onSeccion?.invoke(nueva)
                        },
                        onCerrar = { eligiendo = false },
                    )
                }
            }
            // Lo que salió de ella una vez ganada: el proyecto (a un toque si el rol lo abre), su factura y su cobro.
            cotizacion.hilo?.proyecto?.let { p ->
                val id = p.id
                val titulo = p.title?.trim()?.ifEmpty { null } ?: "Ver proyecto"
                if (id != null && onAbrirProyecto != null) LineaToque("Proyecto", titulo) { onAbrirProyecto(id) } else Linea("Proyecto", titulo)
            }
            val abrirFactura = LocalAbrirFicha.current.factura.con(cotizacion.hilo?.factura?.id)
            val factura = CotizacionesRules.facturaTexto(cotizacion)?.trim()?.ifEmpty { null }
            if (abrirFactura != null && factura != null) LineaToque("Factura", factura, abrirFactura) else Linea("Factura", factura)
            Linea("Cobro", CotizacionesRules.cobroTexto(cotizacion))

            CotizacionesRules.asignacionTexto(cotizacion)?.let { asignacion ->
                Text(asignacion, style = MaterialTheme.typography.labelMedium, color = NxColors.BrandDark)
            }
            cotizacion.asignadoNota?.trim()?.ifEmpty { null }?.let { nota ->
                Text("«$nota»", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
            CotizacionesRules.rechazoTexto(cotizacion)?.let { rechazo ->
                Text(
                    rechazo,
                    style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                    color = NxColors.DangerText,
                )
            }
        }
    }
}

/** «Proyecto — Clínica Santa Elena ›»: una línea del resumen que abre su pantalla (48 de alto). */
@Composable
private fun LineaToque(etiqueta: String, valor: String, onClick: () -> Unit) {
    val c = NxTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .clickable(role = androidx.compose.ui.semantics.Role.Button, onClickLabel = "Abrir $etiqueta", onClick = onClick),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(etiqueta, style = MaterialTheme.typography.labelMedium, color = c.muted, modifier = Modifier.weight(0.42f))
        Row(Modifier.weight(0.58f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(valor, style = MaterialTheme.typography.bodySmall, color = c.brandText, modifier = Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis)
            Icon(androidx.compose.material.icons.Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = c.muted, modifier = Modifier.size(18.dp))
        }
    }
}

/** Una línea del resumen (una sola, con puntos medios); nada si viene vacía. */
@Composable
private fun LineaResumen(texto: String, principal: Boolean = false) {
    if (texto.isBlank()) return
    Text(
        texto,
        style = if (principal) MaterialTheme.typography.bodyLarge else MaterialTheme.typography.bodyMedium,
        color = if (principal) NxColors.Slate else NxColors.Fg2,
        // Un renglón con letra normal; con letra grande baja a otro renglón en vez de comerse la fecha o el correo.
        maxLines = 2,
        overflow = TextOverflow.Ellipsis,
    )
}

/** «Etiqueta — valor» en una fila; no se pinta nada si el valor está vacío. */
@Composable
private fun Linea(etiqueta: String, valor: String?) {
    val texto = valor?.trim()?.ifEmpty { null } ?: return
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Text(
            etiqueta,
            style = MaterialTheme.typography.labelMedium,
            color = NxColors.Muted,
            modifier = Modifier.weight(0.42f),
        )
        Text(
            texto,
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Slate,
            modifier = Modifier.weight(0.58f),
        )
    }
}

/**
 * Subtotal, impuestos y total, con el total destacado. Los renglones de arriba dependen de dónde se aplicó el margen (`marginMode`): ver
 * `CotizacionesRules.renglonesDeImportes`. Una cotización sin el campo se ve como siempre.
 */
@Composable
internal fun ImportesDeCotizacion(cotizacion: CotizacionDetalleDto, conTotal: Boolean = true) {
    val moneda = cotizacion.currency?.trim()?.uppercase()?.takeIf { it.isNotEmpty() && it != "MXN" }

    MoreTarjeta {
        CotizacionesRules.renglonesDeImportes(cotizacion).forEach { FilaImporte(it.etiqueta, it.valor) }
        // Con el dock fijo el total ya está a la vista abajo: no se repite en la tarjeta.
        if (conTotal) {
            HorizontalDivider(color = NxColors.Surface)
            FilaImporte(
                etiqueta = "Total",
                valor = CotizacionesRules.pesos(cotizacion.total) + (moneda?.let { " $it" } ?: ""),
                destacado = true,
            )
        }
        // Con el dock el subtotal de cada grupo ya está en su encabezado de «Partidas»: no se repite aquí.
        cotizacion.totalesPorGrupo?.takeIf { conTotal }?.let { porGrupo ->
            Text(
                "Por grupo: " + listOfNotNull(
                    porGrupo.equipos?.let { "equipos ${CotizacionesRules.pesos(it)}" },
                    porGrupo.materiales?.let { "materiales ${CotizacionesRules.pesos(it)}" },
                    porGrupo.manoDeObra?.let { "mano de obra ${CotizacionesRules.pesos(it)}" },
                ).joinToString(" · "),
                style = MaterialTheme.typography.labelSmall,
                color = NxColors.Muted,
            )
        }
        if (cotizacion.incluyeInstalacion == false) {
            Text(
                "Solo suministro: esta propuesta no cobra instalación.",
                style = MaterialTheme.typography.labelSmall,
                color = NxColors.Muted,
            )
        }
    }
}

@Composable
private fun FilaImporte(etiqueta: String, valor: String, destacado: Boolean = false) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            etiqueta,
            style = if (destacado) {
                MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold)
            } else {
                MaterialTheme.typography.bodySmall
            },
            color = if (destacado) NxColors.Slate else NxColors.Muted,
            modifier = Modifier.weight(1f),
        )
        NxDineroText(
            valor,
            style = if (destacado) {
                MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold)
            } else {
                MaterialTheme.typography.bodySmall
            },
            color = NxColors.Slate,
            textAlign = TextAlign.End,
        )
    }
}

/**
 * Las partidas, agrupadas como en la propuesta técnica.
 *
 * Los grupos llegan abiertos: quien entra quiere ver en qué se va el dinero, y
 * obligarle a tocar tres veces para saberlo sería esconderlo. Se pueden cerrar
 * para llegar antes al total cuando la propuesta tiene veinte conceptos.
 *
 * Es una extensión de `LazyListScope` (y no un composable suelto) para que cada
 * partida sea su propio elemento de la lista: con dos docenas de conceptos, una
 * columna dentro de un solo `item` se compone entera en cada recomposición.
 */
internal fun androidx.compose.foundation.lazy.LazyListScope.partidasDeCotizacion(
    cotizacion: CotizacionDetalleDto,
) {
    val grupos = CotizacionesRules.gruposConPartidas(cotizacion)

    item(key = "partidas-cabecera") {
        MoreCabecera(
            titulo = "Partidas",
            subtitulo = CotizacionesRules.notaDeImportes(cotizacion).takeIf { grupos.isNotEmpty() },
            trailing = CotizacionesRules.totalPartidas(cotizacion).takeIf { it > 0 }?.toString(),
        )
    }

    if (grupos.isEmpty()) {
        item(key = "partidas-vacio") {
            NxEmptyState(
                title = "Sin partidas",
                subtitle = if (cotizacion.margenReservado == true) "Quien la lleva todavía no captura conceptos." else "Esta cotización todavía no tiene conceptos capturados; agrégalos en «Editar».",
                icon = IconosModulo.Cotizaciones,
            )
        }
        return
    }

    // La clave lleva el índice además del grupo: dos grupos con la misma clave
    // (o sin ninguna) reventarían la lista con claves repetidas.
    grupos.forEachIndexed { indice, grupo ->
        item(key = "grupo-$indice-${grupo.grupo.orEmpty()}") {
            GrupoDePartidas(grupo)
        }
    }
}

@Composable
private fun GrupoDePartidas(grupo: CotizacionGrupoDto) {
    var abierto by remember(grupo.grupo) { mutableStateOf(true) }
    val partidas = grupo.partidas.orEmpty()

    // Solo la cabecera abre y cierra: si toda la tarjeta fuera el interruptor,
    // intentar leer una partida larga la cerraría de un dedazo.
    MoreTarjeta {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable { abierto = !abierto },
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    CotizacionesRules.etiquetaGrupo(grupo),
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = NxColors.Slate,
                )
                Text(
                    if (partidas.size == 1) "1 concepto" else "${partidas.size} conceptos",
                    style = MaterialTheme.typography.labelSmall,
                    color = NxColors.Muted,
                )
            }
            NxDineroText(
                CotizacionesRules.pesos(grupo.subtotal),
                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                color = NxColors.Slate,
            )
            Icon(
                if (abierto) Icons.Default.ExpandLess else Icons.Default.ExpandMore,
                contentDescription = if (abierto) "Cerrar el grupo" else "Abrir el grupo",
                tint = NxColors.Muted,
                modifier = Modifier.size(20.dp),
            )
        }

        if (abierto) {
            partidas.forEachIndexed { indice, partida ->
                if (indice > 0) HorizontalDivider(color = NxColors.Surface)
                FilaDePartida(partida)
            }
        }
    }
}

@Composable
private fun FilaDePartida(partida: CotizacionPartidaDto) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                CotizacionesRules.partidaTitulo(partida),
                style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                color = NxColors.Slate,
            )
            partida.description?.trim()?.ifEmpty { null }?.let { descripcion ->
                Text(
                    descripcion,
                    style = MaterialTheme.typography.labelSmall,
                    color = NxColors.Muted,
                    maxLines = 4,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            CotizacionesRules.partidaCantidadTexto(partida)?.let { cantidad ->
                Text(NxDinero.anotar(cantidad), style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
            }
        }
        NxDineroText(
            CotizacionesRules.partidaImporteTexto(partida),
            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
            color = NxColors.Slate,
            textAlign = TextAlign.End,
        )
    }
}

/** Términos y condiciones: cerrados, porque es texto largo que no se lee de pie. */
private fun androidx.compose.foundation.lazy.LazyListScope.terminosDeCotizacion(
    cotizacion: CotizacionDetalleDto,
) {
    val partes = cotizacion.terminos?.partes.orEmpty().filter { !it.texto.isNullOrBlank() }
    if (partes.isEmpty()) return

    item(key = "terminos") {
        var abierto by remember { mutableStateOf(false) }
        MoreTarjeta {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { abierto = !abierto },
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        cotizacion.terminos?.titulo?.trim()?.ifEmpty { null } ?: "Términos y condiciones",
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = NxColors.Slate,
                    )
                    Text(
                        if (partes.size == 1) "1 condición" else "${partes.size} condiciones",
                        style = MaterialTheme.typography.labelSmall,
                        color = NxColors.Muted,
                    )
                }
                Icon(
                    if (abierto) Icons.Default.ExpandLess else Icons.Default.ExpandMore,
                    contentDescription = if (abierto) "Cerrar los términos" else "Abrir los términos",
                    tint = NxColors.Muted,
                    modifier = Modifier.size(20.dp),
                )
            }
            if (abierto) {
                partes.forEach { parte ->
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            parte.titulo?.trim()?.ifEmpty { null } ?: "Condición",
                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                            color = NxColors.Slate,
                        )
                        Text(
                            parte.texto.orEmpty(),
                            style = MaterialTheme.typography.bodySmall,
                            color = NxColors.Muted,
                        )
                    }
                    Spacer(Modifier.height(2.dp))
                }
            }
        }
    }
}

/**
 * Quién respondió por esta cotización.
 *
 * No es un adorno: el folio lleva las siglas de quienes intervinieron, y esta
 * lista es la que lo explica — quién la revisó, quién la aprobó y quién la
 * mandó.
 */
private fun androidx.compose.foundation.lazy.LazyListScope.participantesDeCotizacion(
    cotizacion: CotizacionDetalleDto,
) {
    val participantes = cotizacion.participantes.orEmpty().filter { !it.nombre.isNullOrBlank() }
    if (participantes.isEmpty()) return

    item(key = "participantes") {
        MoreTarjeta {
            Text(
                "Quién intervino",
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                color = NxColors.Slate,
            )
            cotizacion.cadenaParticipantes?.trim()?.ifEmpty { null }?.let { cadena ->
                Text(
                    cadena,
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }
            participantes.forEach { persona ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            persona.nombre.orEmpty(),
                            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                            color = NxColors.Slate,
                        )
                        listOfNotNull(
                            persona.puesto?.trim()?.ifEmpty { null },
                            CotizacionesRules.fechaCorta(persona.at),
                        ).joinToString(" · ").ifEmpty { null }?.let { pie ->
                            Text(pie, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
                        }
                    }
                    NxStatusChip(
                        persona.rolEtiqueta?.trim()?.ifEmpty { null } ?: persona.rol.orEmpty(),
                        NxTone.Neutral,
                    )
                }
            }
        }
    }
}
