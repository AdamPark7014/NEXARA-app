package mx.nexara.mobile.nativeapp.ui.console.viaticos

import androidx.compose.foundation.clickable
import mx.nexara.mobile.nativeapp.ui.console.util.con
import mx.nexara.mobile.nativeapp.ui.console.util.NxRenglonFicha
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.background
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.DecisionesRules
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBoton
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonContorno
import androidx.compose.foundation.Image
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.CallSplit
import androidx.compose.material.icons.automirrored.filled.ReceiptLong
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material3.ExperimentalMaterial3Api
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.ui.common.LiveCameraCaptureDialog
import mx.nexara.mobile.nativeapp.ui.console.util.NxAccionesSolicitudPropia
import mx.nexara.mobile.nativeapp.ui.console.util.NxCancelarSolicitudHoja
import mx.nexara.mobile.nativeapp.ui.console.util.SolicitudPropiaRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlert
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlertBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLoadingBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.fg
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState
import kotlin.math.abs

/**
 * El viático por dentro: cuánto se pidió, cuánto se autorizó, cuánto se
 * comprobó y qué falta. Desde aquí se reparte entre actividades, se suben los
 * tickets y —si me toca— se autoriza, se rechaza o se marca pagado.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ViaticoDetalleScreen(
    viaticoId: Long,
    onRepartir: (Long) -> Unit,
    onCambio: () -> Unit = {},
    /** Se pone a true al volver del reparto: lo de pantalla ya no es lo guardado. */
    recargar: Boolean = false,
    onRecargaConsumida: () -> Unit = {},
    /** Retiré mi solicitud: ya no existe para el servidor, así que se sale del detalle. */
    onCancelado: () -> Unit = {},
) {
    val vm: ViaticoDetalleViewModel = viewModel()
    val state by vm.state.collectAsState()
    val snackbar = rememberNxSnackbarHostState()
    var comprobando by remember { mutableStateOf(false) }
    var decidiendo by remember { mutableStateOf(false) }
    var rechazando by remember { mutableStateOf(false) }
    var confirmandoPago by remember { mutableStateOf(false) }
    var editando by remember { mutableStateOf(false) }
    var regresando by remember { mutableStateOf(false) }
    var cancelando by remember { mutableStateOf(false) }

    LaunchedEffect(viaticoId) { vm.cargar(viaticoId) }
    LaunchedEffect(recargar) {
        if (recargar) {
            vm.cargar(viaticoId, refresh = true)
            onRecargaConsumida()
        }
    }
    LaunchedEffect(state.mensaje) {
        val msg = state.mensaje ?: return@LaunchedEffect
        vm.limpiarMensaje()
        onCambio()
        snackbar.showSnackbar(msg)
    }

    val viatico = state.viatico

    NxScreenScaffold(
        isRefreshing = state.refreshing,
        onRefresh = { vm.cargar(viaticoId, refresh = true) },
    ) {
        val densidad = LocalDensity.current
        val conBarra = viatico != null && (state.puedeDecidir || state.puedeComprobar || state.puedePagar)
        var alturaBarra by remember { mutableStateOf(0.dp) }
        val abajo = if (conBarra) alturaBarra else 0.dp
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 16.dp + abajo),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            state.error?.let { msg ->
                item {
                    NxAlertBanner(
                        NxAlert(
                            id = "viatico-error",
                            title = msg,
                            subtitle = if (viatico == null) null else "Abajo sigue lo último que se pudo leer.",
                            tone = NxTone.Danger,
                            actionLabel = "Reintentar",
                            onAction = { vm.cargar(viaticoId, refresh = true) },
                        ),
                    )
                }
            }

            if (viatico == null) {
                if (state.loading) item { NxLoadingBlock("Abriendo el viático…") }
                return@LazyColumn
            }

            item { Encabezado(viatico) }
            item(key = "cadena") { CadenaDelViatico(ViaticoCadenaRules.cadena(viatico)) }
            item { BloqueImportes(viatico) }
            item {
                BloqueReparto(
                    viatico = viatico,
                    puedeRepartir = state.puedeRepartir,
                    onRepartir = { onRepartir(viaticoId) },
                )
            }
            // La de un ticket ya sale abajo, con sus botones.
            viatico.ticketEvidenciaUrl?.takeIf { it.isNotBlank() && !ViaticosBandejaRules.esFotoDeTicket(it) && !fotoEnRevision(viatico.liquidacion) }?.let { url ->
                item { BloqueTicket(url) }
            }
            // Los tickets con su foto, también para quien revisa: antes solo los veía quien los subió (Adam, 21-12-2026).
            item(key = "comprobantes") {
                BloqueComprobantes(
                    viaticoId = viaticoId,
                    refrescando = state.refreshing,
                    onCambio = {
                        onCambio()
                        vm.cargar(viaticoId, refresh = true)
                    },
                )
            }

            state.accionError?.let { msg ->
                item { NxErrorBlock(msg) }
            }

            item {
                if (state.loAutorizaDireccion) {
                    Text(ViaticoFirmaRules.LO_AUTORIZA_DIRECCION, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
                }
                if (state.puedeRegresar) {
                    MoreBotonContorno(
                        onClick = { regresando = true },
                        enabled = !state.enviando,
                        modifier = Modifier.fillMaxWidth().padding(top = 10.dp).heightIn(min = AlturaToque),
                    ) { Text(RegresarDecisionRules.boton(state.regresarEsReabrirPago)) }
                }
            }

            if (state.puedeCancelarOEditar) {
                item(key = "lo-propio") {
                    NxAccionesSolicitudPropia(
                        puedeEditar = true,
                        puedeCancelar = true,
                        enviando = state.enviando,
                        onEditar = { editando = true },
                        onCancelar = { cancelando = true },
                    )
                }
            }

            item { Spacer(Modifier.height(16.dp)) }
        }

        // Lo que toca hacer, fijo abajo como en Cotizaciones y Facturas: quedaba al final y había que bajar para encontrarlo.
        if (conBarra) {
            Column(
                Modifier.align(Alignment.BottomCenter).fillMaxWidth().background(NxColors.Card)
                    .onSizeChanged { alturaBarra = with(densidad) { it.height.toDp() } },
            ) {
                HorizontalDivider(color = NxColors.Border)
                Box(Modifier.navigationBarsPadding().padding(horizontal = 16.dp, vertical = 12.dp)) {
                    Acciones(
                        puedeComprobar = state.puedeComprobar,
                        puedeDecidir = state.puedeDecidir,
                        puedePagar = state.puedePagar,
                        enviando = state.enviando,
                        onComprobar = { comprobando = true },
                        porAprobar = Dinero.deApi(viatico?.montoSolicitado),
                        onDecidir = { rechaza ->
                            rechazando = rechaza
                            decidiendo = true
                        },
                        onPagar = { confirmandoPago = true },
                    )
                }
            }
        }
        NxSnackbarHost(snackbar, modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = abajo))
    }

    if (comprobando && viatico != null) {
        // Ticket por ticket: la IA de la API lee cada uno y dice cuánto falta (Adam, 18-12-2026).
        HojaComprobarTickets(
            viaticoId = viaticoId,
            onCerrar = {
                comprobando = false
                vm.cargar(viaticoId, refresh = true)
            },
            onCambio = onCambio,
        )
    }

    if (decidiendo && viatico != null) {
        HojaDecision(
            viatico = viatico,
            rechazando = rechazando,
            enviando = state.enviando,
            error = state.accionError,
            onCerrar = {
                decidiendo = false
                vm.limpiarAccionError()
            },
            onAprobar = { centavos, nota -> vm.aprobar(centavos, nota) { decidiendo = false } },
            onRechazar = { nota -> vm.rechazar(nota) { decidiendo = false } },
        )
    }

    if (regresando && viatico != null) {
        HojaRegresarDecision(
            reabrirPago = state.regresarEsReabrirPago,
            enviando = state.enviando,
            error = state.accionError,
            onCerrar = {
                regresando = false
                vm.limpiarAccionError()
            },
            onConfirmar = { motivo -> vm.regresarDecision(motivo) { regresando = false } },
        )
    }

    if (editando && viatico != null) {
        HojaEditarViatico(
            viatico = viatico,
            enviando = state.enviando,
            error = state.accionError,
            onCerrar = {
                editando = false
                vm.limpiarAccionError()
            },
            onGuardar = { cambios -> vm.editar(cambios) { editando = false } },
        )
    }

    if (cancelando && viatico != null) {
        NxCancelarSolicitudHoja(
            tipo = SolicitudPropiaRules.Tipo.VIATICO,
            resumen = listOfNotNull(
                etiquetaCategoria(viatico.categoria),
                Dinero.pesos(Dinero.deApi(viatico.montoVigente())),
            ).joinToString(" · "),
            enviando = state.enviando,
            error = state.accionError,
            onCerrar = {
                cancelando = false
                vm.limpiarAccionError()
            },
            onConfirmar = { motivo ->
                vm.cancelar(motivo) {
                    cancelando = false
                    // Antes de salir: el aviso de «cambió» del mensaje corre en una recomposición que ya no llega.
                    onCambio()
                    onCancelado()
                }
            },
        )
    }

    if (confirmandoPago && viatico != null) {
        HojaPago(
            viatico = viatico,
            enviando = state.enviando,
            error = state.accionError,
            onCerrar = {
                confirmandoPago = false
                vm.limpiarAccionError()
            },
            onPagar = { foto, centavos -> vm.marcarPagado(foto, centavos) { confirmandoPago = false } },
        )
    }
}

/**
 * Registrar el depósito pide la evidencia de la transferencia, como la web (Adam, 18-12-2026: «yo solo tengo
 * que subir que se hizo la transferencia o el pago»). Si la nómina ya devolvió una parte, se deposita solo lo que falta; si lo
 * devolvió todo, se cierra sin foto (24-12-2026: antes se podía pagar dos veces).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HojaPago(
    viatico: ViaticoDto,
    enviando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onPagar: (GeoPhoto?, Long) -> Unit,
) {
    val monto = Dinero.deApi(PasosViaticosRules.montoEn(viatico, PasosViaticosRules.Paso.DEPOSITAR))
    val porNomina = Dinero.deApi(viatico.pagadoPorNomina)
    var foto by remember { mutableStateOf<GeoPhoto?>(null) }
    var camara by remember { mutableStateOf(false) }
    var errorGaleria by remember { mutableStateOf<String?>(null) }
    val context = androidx.compose.ui.platform.LocalContext.current
    val alcance = androidx.compose.runtime.rememberCoroutineScope()
    // La captura de la app del banco: casi siempre es así como llega el comprobante.
    val galeria = androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia(),
    ) { uri ->
        if (uri != null) {
            alcance.launch {
                errorGaleria = null
                runCatching {
                    kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) { comprobanteDeGaleria(context, uri) }
                }.onSuccess { foto = it }.onFailure { errorGaleria = it.message ?: "No se pudo leer la imagen" }
            }
        }
    }

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = if (monto > 0) "Registrar depósito" else "Cerrar viático",
        etiquetaAccion = if (monto > 0) "Marcar depositado ${Dinero.pesos(monto)}" else "Cerrar, ya se pagó por nómina",
        onAccion = { onPagar(foto, monto) },
        accionHabilitada = !enviando && (foto != null || monto <= 0),
        accionCargando = enviando,
        motivoDeshabilitada = "Falta la foto o la captura de la transferencia.".takeIf { foto == null && monto > 0 },
    ) {
        Text(
            when {
                monto <= 0 -> "La nómina ya le devolvió ${Dinero.pesos(porNomina)}: no hay nada que depositar."
                porNomina > 0 -> "La nómina ya le devolvió ${Dinero.pesos(porNomina)}; deposita solo ${Dinero.pesos(monto)} y sube la evidencia."
                else -> "Sube la evidencia de la transferencia de ${Dinero.pesos(monto)}. Se levanta la póliza y el viático " +
                    "ya no se reparte entre actividades. Los tickets los sube quien gastó."
            },
            style = MaterialTheme.typography.bodyMedium,
            color = NxColors.Muted,
        )
        if (monto > 0) {
            foto?.let { f ->
                Image(
                    bitmap = f.preview.asImageBitmap(),
                    contentDescription = "Evidencia del pago",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxWidth().height(160.dp).clip(RoundedCornerShape(12.dp)),
                )
            }
            MoreBotonContorno(
                onClick = { camara = true },
                enabled = !enviando,
                modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
            ) {
                Icon(Icons.Default.PhotoCamera, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.size(8.dp))
                Text(if (foto == null) "Tomar foto" else "Tomar otra")
            }
            MoreBotonContorno(
                onClick = {
                    galeria.launch(
                        androidx.activity.result.PickVisualMediaRequest(
                            androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia.ImageOnly,
                        ),
                    )
                },
                enabled = !enviando,
                modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
            ) {
                Text("Elegir captura de la galería")
            }
        }
        errorGaleria?.let { NxErrorBlock(it) }
        if (error != null) NxErrorBlock(error)
    }

    if (camara) {
        LiveCameraCaptureDialog(
            title = "Evidencia del pago",
            requireLocation = false,
            subtitle = "Que se lean el monto y la referencia.",
            onCaptured = {
                foto = it
                camara = false
            },
            onDismiss = { camara = false },
        )
    }
}

@Composable
private fun Encabezado(viatico: ViaticoDto) {
    NxPanelShell {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                viatico.motivo?.trim()?.takeIf { it.isNotEmpty() } ?: etiquetaCategoria(viatico.categoria),
                style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.SemiBold),
                color = NxColors.Slate,
            )
            Text(
                listOfNotNull(
                    etiquetaCategoria(viatico.categoria),
                    PasosViaticosRules.cargo(viatico),
                    viatico.usuario?.nombre?.trim()?.takeIf { it.isNotEmpty() },
                    viatico.fechaSolicitud?.takeIf { it.isNotBlank() }?.let(NxFormat::date),
                    viatico.contabilidadRef?.trim()?.takeIf { it.isNotEmpty() },
                ).joinToString(" · "),
                style = MaterialTheme.typography.labelMedium,
                color = NxColors.Muted,
            )
            Text(
                PasosViaticosRules.enQueVa(viatico),
                style = MaterialTheme.typography.labelLarge,
                color = PasosViaticosRules.tono(viatico, cerrado = tonoEstatus(viatico.estatus)).fg(),
            )
            ChipsDeViatico(viatico)
            // De qué es, cada cosa a un toque de su ficha.
            val fichas = LocalAbrirFicha.current
            viatico.actividad?.let { a ->
                val folio = listOfNotNull(a.anNumber, a.titulo).filter { it.isNotBlank() }.joinToString(" · ")
                if (folio.isNotEmpty()) NxRenglonFicha("Actividad", folio, onClick = fichas.actividad.con(viatico.actividadId ?: a.id))
            }
            viatico.project?.name?.trim()?.takeIf { it.isNotEmpty() }?.let {
                NxRenglonFicha("Proyecto", it, onClick = fichas.proyecto.con(viatico.project?.id))
            }
        }
    }
}

/** «Tope · $600.00 por noche» (hospedaje) o «… por día»; null si la categoría no tiene tope o la API es vieja. */
internal fun textoTope(viatico: ViaticoDto): String? {
    val tope = viatico.topePorUnidad ?: return null
    if (viatico.categoria.isNullOrBlank()) return null
    val unidad = if (viatico.categoria.equals("HOSPEDAJE", ignoreCase = true)) "por noche" else "por día"
    return "Tope · ${Dinero.pesos(Dinero.deApi(tope))} $unidad"
}

/** Solicitado, autorizado, comprobado y el saldo, con lo que falta dicho en una línea. */
@Composable
private fun BloqueImportes(viatico: ViaticoDto) {
    val solicitado = Dinero.deApi(viatico.montoSolicitado)
    val aprobado = viatico.montoAprobado?.let { Dinero.deApi(it) }
    val comprobado = viatico.montoComprobado?.let { Dinero.deApi(it) }
    val liquidacion = viatico.liquidacion
    val saldo = liquidacion?.saldo?.let { Dinero.deApi(it) }

    NxPanelShell {
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            NxSectionHeader(title = "Importes")
            ParDeImportes(
                izquierdaLabel = "Solicitado",
                izquierdaCentavos = solicitado,
                derechaLabel = "Aprobado",
                derechaCentavos = aprobado,
                derechaTono = if (aprobado != null && aprobado < solicitado) NxTone.Warning else NxTone.Success,
            )
            if (aprobado != null && aprobado < solicitado) {
                Text(
                    "Se aprobó ${Dinero.pesos(solicitado - aprobado)} menos de lo que pediste.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.WarningText,
                )
            }
            textoTope(viatico)?.let { tope ->
                Text(tope, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
            // Antes del depósito eran «Comprobado $0.00» y «Saldo —»; después, sin saldo todavía, se dice cuánto falta.
            if (viatico.estaPagado() || comprobado != null) {
                HorizontalDivider()
                ParDeImportes(
                    izquierdaLabel = "Comprobado",
                    izquierdaCentavos = comprobado ?: 0L,
                    derechaLabel = if (saldo == null) "Por comprobar" else "Saldo",
                    derechaCentavos = saldo ?: ((aprobado ?: solicitado) - (comprobado ?: 0L)).coerceAtLeast(0L),
                    derechaTono = when {
                        saldo == null -> NxTone.Warning
                        saldo == 0L -> NxTone.Success
                        saldo > 0L -> NxTone.Info
                        else -> NxTone.Brand
                    },
                )
            }
            liquidacion?.desglose?.takeIf { viatico.estaPagado() }?.let {
                Text(it, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold, color = NxColors.Slate)
            }
            // Antes del depósito no hay nada que comprobar: pedir tickets ahí confundía a quien lo aprueba.
            explicacionLiquidacion(liquidacion)?.takeIf { viatico.estaPagado() || comprobado != null }?.let { texto ->
                Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
            }
            // Con tickets en revisión la explicación de arriba ya dice cuánto se subió y cuánto falta.
            if (viatico.estaPagado() && liquidacion?.desglose == null && comprobado == null && Dinero.deApi(liquidacion?.enRevision) <= 0L && !fotoEnRevision(liquidacion)) {
                Text(
                    "Falta subir tickets por ${Dinero.pesos(abs(aprobado ?: solicitado))}.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }
        }
    }
}

/** Entre qué actividades se reparte el gasto, y el botón para cambiarlo. */
@Composable
private fun BloqueReparto(
    viatico: ViaticoDto,
    puedeRepartir: Boolean,
    onRepartir: () -> Unit,
) {
    val partes = viatico.repartos.orEmpty()
    NxPanelShell {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            NxSectionHeader(
                title = "Reparto entre actividades",
                subtitle = if (partes.isEmpty()) {
                    "Todo el costo cae en una sola actividad."
                } else {
                    "El costo se divide en ${partes.size} actividades."
                },
            )
            val abrirActividad = LocalAbrirFicha.current.actividad
            partes.forEach { parte ->
                val abrir = abrirActividad.con(parte.actividadId)
                Row(
                    modifier = if (abrir != null) {
                        Modifier.fillMaxWidth().heightIn(min = AlturaToque)
                            .clickable(role = androidx.compose.ui.semantics.Role.Button, onClickLabel = "Abrir la actividad", onClick = abrir)
                    } else {
                        Modifier.fillMaxWidth()
                    },
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            parte.actividad?.let { a ->
                                listOfNotNull(a.anNumber, a.titulo).filter { it.isNotBlank() }.joinToString(" · ").ifEmpty { null }
                            } ?: "Actividad #${parte.actividadId ?: 0}",
                            style = MaterialTheme.typography.bodyMedium,
                            color = NxColors.Slate,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                        parte.nota?.takeIf { it.isNotBlank() }?.let { nota ->
                            Text(nota, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
                        }
                    }
                    NxDineroText(
                        Dinero.pesos(Dinero.deApi(parte.monto)),
                        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = NxColors.Slate,
                    )
                }
            }
            when {
                puedeRepartir -> MoreBotonContorno(
                    onClick = onRepartir,
                    modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
                ) {
                    Icon(Icons.AutoMirrored.Filled.CallSplit, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.size(8.dp))
                    Text(if (partes.isEmpty()) "Repartir entre actividades" else "Cambiar el reparto")
                }
                viatico.estaPagado() -> NxStatusChip(
                    "Pagado: el asiento contable ya salió y el reparto queda fijo",
                    NxTone.Neutral,
                )
                viatico.estaRechazado() -> NxStatusChip("Rechazado: no hay costo que repartir", NxTone.Neutral)
            }
        }
    }
}

@Composable
private fun BloqueTicket(url: String) {
    var abierto by remember { mutableStateOf(false) }
    if (abierto) VisorDeComprobante(url = url, titulo = "Comprobante", onClose = { abierto = false })
    NxPanelShell {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            NxSectionHeader(title = "Comprobante")
            MiniaturaDeComprobante(url = url, descripcion = "Foto del ticket del viático", onAbrir = { abierto = true })
        }
    }
}

@Composable
private fun Acciones(
    puedeComprobar: Boolean,
    puedeDecidir: Boolean,
    puedePagar: Boolean,
    enviando: Boolean,
    onComprobar: () -> Unit,
    /** Lo pedido, en centavos: el botón dice cuánto se aprueba. */
    porAprobar: Long,
    /** `true` = rechazar. */
    onDecidir: (Boolean) -> Unit,
    onPagar: () -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (puedeDecidir) {
            // Los dos a la vista, como en Vehículos y Evidencias: «Aprobar o rechazar» no decía qué iba a pasar.
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth()) {
                NxSecondaryButton("Rechazar", onClick = { onDecidir(true) }, enabled = !enviando, contentColor = NxColors.DangerText)
                NxPrimaryButton("Aprobar ${Dinero.pesos(porAprobar)}", onClick = { onDecidir(false) }, modifier = Modifier.weight(1f), enabled = !enviando)
            }
        }
        if (puedeComprobar) {
            MoreBoton(
                onClick = onComprobar,
                enabled = !enviando,
                modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            ) {
                Icon(Icons.AutoMirrored.Filled.ReceiptLong, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.size(8.dp))
                Text("Comprobar con tickets", fontWeight = FontWeight.SemiBold)
            }
        }
        if (puedePagar) {
            MoreBotonContorno(
                onClick = onPagar,
                enabled = !enviando,
                modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
            ) { Text("Registrar depósito") }
        }
    }
}

/**
 * La decisión del jefe: autorizar (con recorte opcional) o rechazar.
 *
 * El recorte no puede pasarse de lo solicitado —el servidor lo rechaza— y la
 * hoja lo dice antes de intentarlo.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HojaDecision(
    viatico: ViaticoDto,
    /** Entró por «Rechazar»: solo pide el motivo. */
    rechazando: Boolean,
    enviando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onAprobar: (centavos: Long?, nota: String?) -> Unit,
    onRechazar: (nota: String?) -> Unit,
) {
    val solicitado = Dinero.deApi(viatico.montoSolicitado)
    // Ya trae puesto lo asignado (Adam, 18-12-2026): solo se toca para recortar.
    var recorte by remember { mutableStateOf(montoInicial(viatico)) }
    var nota by remember { mutableStateOf("") }

    val centavosRecorte = Dinero.parsearCentavos(recorte)
    val errorRecorte = when {
        recorte.isBlank() -> null
        centavosRecorte == null || centavosRecorte <= 0L -> "Captura un importe mayor que cero"
        centavosRecorte > solicitado ->
            "No puedes aprobar más de ${Dinero.pesos(solicitado)}. Si hace falta más, " +
                "que levante otro viático por la diferencia."
        else -> null
    }

    var pideMotivo by remember { mutableStateOf(false) }

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = if (rechazando) "Rechazar viático" else "Aprobar viático",
        etiquetaAccion = if (rechazando) "Rechazar" else "Aprobar ${Dinero.pesos(centavosRecorte?.takeIf { errorRecorte == null } ?: solicitado)}",
        onAccion = { if (rechazando) onRechazar(nota) else onAprobar(centavosRecorte, nota) },
        accionHabilitada = !enviando && if (rechazando) nota.trim().length >= DecisionesRules.MINIMO_MOTIVO else errorRecorte == null,
        accionCargando = enviando,
        motivoDeshabilitada = if (rechazando) DecisionesRules.MOTIVO_CORTO else errorRecorte,
        etiquetaDestructiva = if (rechazando) null else "Rechazar",
        // Quien recibe un «no» tiene que saber por qué, como en Aprobaciones.
        onDestructiva = {
            if (!enviando) {
                if (nota.trim().length < DecisionesRules.MINIMO_MOTIVO) pideMotivo = true else onRechazar(nota)
            }
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                viatico.usuario?.nombre?.trim()?.takeIf { it.isNotEmpty() }
                    ?.let { "$it pide ${Dinero.pesos(solicitado)}" }
                    ?: "Pide ${Dinero.pesos(solicitado)}",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                color = NxColors.Slate,
            )
            viatico.motivo?.trim()?.takeIf { it.isNotEmpty() }?.let { motivo ->
                Text(motivo, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
            }
            // Como la web: quien autoriza ve el tope de la política junto al monto pedido.
            textoTope(viatico)?.let { tope ->
                Text(tope, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
            }
        }
        if (!rechazando) CampoImporte(
            valor = recorte,
            onValorChange = { recorte = it },
            label = "Monto aprobado",
            error = errorRecorte,
            ayuda = "Ya trae lo que pidió. Cámbialo solo si lo recortas.",
            enabled = !enviando,
            imeAction = ImeAction.Next,
        )
        NxFormTextField(
            value = nota,
            onValueChange = {
                nota = it
                pideMotivo = false
            },
            label = if (rechazando) "Por qué no" else "Nota para quien lo pidió",
            singleLine = false,
            minLines = 2,
            error = if (pideMotivo) DecisionesRules.MOTIVO_CORTO else null,
            imeAction = ImeAction.Done,
        )
        if (error != null) NxErrorBlock(error)
    }
}

/** El monto asignado, listo para el campo de la hoja («1000.00»); vacío si no hay monto. */
internal fun montoInicial(viatico: ViaticoDto): String {
    val centavos = Dinero.deApi(viatico.montoSolicitado)
    return if (centavos > 0L) Dinero.formatear(centavos).replace(",", "") else ""
}
