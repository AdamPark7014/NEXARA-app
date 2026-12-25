package mx.nexara.mobile.nativeapp.ui.console.recibos

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import android.app.Application
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.outlined.Cancel
import androidx.compose.material.icons.outlined.Draw
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import mx.nexara.mobile.nativeapp.ui.common.ProtectedImage
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.AsistenciaNominaDto
import mx.nexara.mobile.nativeapp.data.api.ReciboCorreoDto
import mx.nexara.mobile.nativeapp.data.api.ReciboNominaDto
import mx.nexara.mobile.nativeapp.ui.console.pagos.DatoDeAsistencia
import mx.nexara.mobile.nativeapp.ui.console.pagos.PagoPeriodoRules
import mx.nexara.mobile.nativeapp.ui.console.pagos.PagoSemanalRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlert
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlertBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState
import mx.nexara.mobile.nativeapp.ui.util.sharePdfFile

/** El tono del módulo de recibos → el del sistema de diseño. */
internal fun RecibosNominaRules.Tono.aNx(): NxTone = when (this) {
    RecibosNominaRules.Tono.NEUTRO -> NxTone.Neutral
    RecibosNominaRules.Tono.AVISO -> NxTone.Warning
    RecibosNominaRules.Tono.EXITO -> NxTone.Success
    RecibosNominaRules.Tono.PELIGRO -> NxTone.Danger
    RecibosNominaRules.Tono.INFO -> NxTone.Info
}

/**
 * Un recibo de nómina: el total, el PDF a la vista, el desglose, los pagos y los correos (cada uno se abre embebido). Quien es
 * dueño del recibo y falta que firme ve abajo «Revisar y firmar»; el CEO, además, «Reenviar correo» y «Anular recibo».
 * Estados: cargando, error con reintento, sin permiso, recibo anulado, y un aviso si un refresco falla con el recibo ya a la vista.
 */
@Composable
fun ReciboDetalleScreen(reciboId: Long) {
    val context = LocalContext.current
    val vm: ReciboDetalleViewModel = viewModel(
        key = "recibo-detalle-$reciboId",
        factory = object : ViewModelProvider.Factory {
            @Suppress("UNCHECKED_CAST")
            override fun <T : ViewModel> create(modelClass: Class<T>): T =
                ReciboDetalleViewModel(context.applicationContext as Application, reciboId) as T
        },
    )
    val ui by vm.state.collectAsState()
    val snackbar = rememberNxSnackbarHostState()
    var firmaAbierta by rememberSaveable { mutableStateOf(false) }
    var pdfCompleto by rememberSaveable { mutableStateOf(false) }
    var anulando by rememberSaveable { mutableStateOf(false) }
    var reenviando by rememberSaveable { mutableStateOf(false) }

    LaunchedEffect(reciboId) { vm.arrancar() }
    LaunchedEffect(ui.aviso) {
        val aviso = ui.aviso ?: return@LaunchedEffect
        vm.descartarAviso()
        snackbar.showSnackbar(aviso)
    }
    val recibo = ui.recibo
    // Si ya no falta la firma (se firmó, o alguien lo anuló), la hoja se cierra sola.
    LaunchedEffect(recibo?.puedeFirmar) { if (recibo != null && recibo.puedeFirmar != true) firmaAbierta = false }

    Box(Modifier.fillMaxSize()) {
        NxScreenScaffold(isRefreshing = ui.refrescando, onRefresh = vm::cargar) {
            when {
                recibo == null && ui.error != null && ui.sinPermiso -> NxEmptyState(
                    title = "Sin permiso",
                    subtitle = ui.error.orEmpty(),
                    icon = Icons.Outlined.Lock,
                )
                recibo == null && ui.error != null -> Column(Modifier.padding(16.dp)) { NxErrorBlock(ui.error.orEmpty(), onRetry = vm::cargar) }
                recibo == null -> Column(Modifier.padding(16.dp)) { NxSkeletonList(itemCount = 4, itemHeight = 88.dp) }
                else -> Column(Modifier.fillMaxSize()) {
                    LazyColumn(
                        modifier = Modifier.weight(1f).fillMaxWidth(),
                        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 24.dp),
                        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
                    ) {
                        ui.avisoRefresco?.let { msg ->
                            item(key = "refresco") {
                                NxAlertBanner(
                                    NxAlert(
                                        id = "recibo-refresco",
                                        title = "No se pudo actualizar",
                                        subtitle = "$msg Abajo sigue lo último que se pudo leer.",
                                        tone = NxTone.Warning,
                                        actionLabel = "Reintentar",
                                        onAction = vm::cargar,
                                    ),
                                )
                            }
                        }
                        item(key = "resumen") { ResumenDelRecibo(recibo) }
                        if (recibo.puedeFirmar == true) {
                            item(key = "firmar") { InvitacionAFirmar(onFirmar = { firmaAbierta = true }) }
                        }
                        estadoDeFirma(recibo)
                        item(key = "desglose") { BloqueDesglose(recibo) }
                        if (!recibo.pagos.isNullOrEmpty()) item(key = "pagos") { BloquePagos(recibo) }
                        recibo.asistencia?.let { item(key = "asistencia") { BloqueAsistencia(it) } }
                        item(key = "pdf") {
                            BloquePdf(
                                pdf = ui.pdf,
                                firmado = recibo.estado == RecibosNominaRules.FIRMADO,
                                onAbrir = {
                                    if (ui.pdf is ReciboPdfUi.Fallo) vm.cargarPdf()
                                    pdfCompleto = true
                                },
                            )
                        }
                        if (!recibo.correos.isNullOrEmpty()) {
                            item(key = "correos") { BloqueCorreos(recibo.correos.orEmpty(), onAbrir = vm::abrirCorreo) }
                        }
                        if (recibo.puedeReenviar == true || recibo.puedeAnular == true) {
                            item(key = "direccion") {
                                AccionesDeDireccion(
                                    recibo = recibo,
                                    enAccion = ui.enAccion,
                                    error = ui.errorAccion,
                                    onReenviar = { reenviando = true },
                                    onAnular = {
                                        vm.descartarErrorAccion()
                                        anulando = true
                                    },
                                )
                            }
                        }
                    }
                }
            }
        }
        NxSnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).padding(bottom = 8.dp))
    }

    if (recibo != null && firmaAbierta && recibo.puedeFirmar == true) {
        ReciboFirmaHoja(
            recibo = recibo,
            firmando = ui.firmando,
            error = ui.errorFirma,
            onFirmar = vm::firmar,
            onCerrar = {
                vm.descartarErrorFirma()
                firmaAbierta = false
            },
        )
    }
    val pdf = ui.pdf
    if (pdfCompleto && pdf is ReciboPdfUi.Listo) {
        ReciboPdfPantallaCompleta(pdf.archivo, titulo = recibo?.folio ?: "Recibo de nómina", onCerrar = { pdfCompleto = false }, onCompartir = {
            runCatching { sharePdfFile(context, pdf.archivo, "Compartir recibo") }
        })
    }
    ui.correo?.let { ReciboCorreoVista(it, onCerrar = vm::cerrarCorreo) }
    if (reenviando && recibo != null) {
        AlertDialog(
            onDismissRequest = { reenviando = false },
            title = { Text("¿Reenviar el correo del recibo?", color = NxColors.Slate) },
            text = {
                Text(
                    "Le llegará otra vez a ${recibo.nombre?.takeIf { it.isNotBlank() } ?: "la persona"}.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Fg2,
                )
            },
            confirmButton = {
                NxTextButton(text = "Reenviar", onClick = {
                    reenviando = false
                    vm.reenviar()
                })
            },
            dismissButton = { NxTextButton(text = "Cancelar", onClick = { reenviando = false }) },
        )
    }
    if (anulando && recibo != null) {
        HojaAnular(
            recibo = recibo,
            enviando = ui.enAccion,
            error = ui.errorAccion,
            onAnular = { motivo -> vm.anular(motivo) { anulando = false } },
            onCerrar = {
                vm.descartarErrorAccion()
                anulando = false
            },
        )
    }
}

// ───────────────────────────── Bloques ─────────────────────────────

/** El estado y el folio, el total grande, de qué días es y de quién. */
@Composable
private fun ResumenDelRecibo(r: ReciboNominaDto) {
    NxCard {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                NxStatusChip(RecibosNominaRules.etiquetaEstado(r.estado), RecibosNominaRules.tonoEstado(r.estado).aNx())
                Text(r.folio.orEmpty(), style = MaterialTheme.typography.titleSmall, color = NxColors.Muted)
            }
            NxDineroText(
                NxFormat.money(r.total, r.moneda),
                style = MaterialTheme.typography.displaySmall,
                color = NxColors.Slate,
            )
            Text(RecibosNominaRules.tituloPeriodo(r), style = MaterialTheme.typography.bodyLarge, color = NxColors.Fg2)
            val quien = listOfNotNull(r.nombre, r.puesto).filter { it.isNotBlank() }.joinToString(" · ")
            if (quien.isNotEmpty()) Text(quien, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
        }
    }
}

/** «Falta tu firma», en ámbar y arriba, con el botón a la mano. */
@Composable
private fun InvitacionAFirmar(onFirmar: () -> Unit) {
    NxCard(color = NxColors.WarningSoft) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Falta tu firma", style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
            Text(
                "Revisa el detalle y firma de conformidad con el dedo. Te llega una copia firmada por correo.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Fg2,
            )
            NxPrimaryButton(text = "Firmar de conformidad", onClick = onFirmar, icon = Icons.Outlined.Draw)
        }
    }
}

/** Cómo va la firma: la firma con su fecha y su huella, por qué se anuló, o a quién se espera. */
private fun LazyListScope.estadoDeFirma(r: ReciboNominaDto) {
    when (r.estado) {
        RecibosNominaRules.FIRMADO -> item(key = "firma") {
            NxCard {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Firmado el ${NxFormat.date(r.firmadoAt)}", style = MaterialTheme.typography.titleSmall, color = NxColors.SuccessText)
                    r.firmaEmpleadoUrl?.takeIf { it.isNotBlank() }?.let { url ->
                        val forma = RoundedCornerShape(12.dp)
                        ProtectedImage(
                            url = url,
                            contentDescription = "Firma de ${r.nombre?.takeIf { it.isNotBlank() } ?: "la persona"}",
                            // Fondo blanco también en oscuro: la firma es tinta oscura sobre transparente.
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(96.dp)
                                .clip(forma)
                                .background(Color.White)
                                .border(1.dp, NxColors.Border, forma),
                            contentScale = ContentScale.Fit,
                        )
                    }
                    r.huella?.takeIf { it.isNotBlank() }?.let {
                        SelectionContainer {
                            Text("Huella del documento: $it", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                        }
                    }
                }
            }
        }
        RecibosNominaRules.ANULADO -> item(key = "anulado") {
            NxCard(color = NxColors.DangerSoft) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Recibo anulado", style = MaterialTheme.typography.titleSmall, color = NxColors.DangerText)
                    r.anuladoAt?.let { Text(NxFormat.date(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted) }
                    r.motivoAnulacion?.takeIf { it.isNotBlank() }?.let {
                        Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
                    }
                }
            }
        }
        RecibosNominaRules.PENDIENTE_FIRMA -> if (r.puedeFirmar != true) {
            item(key = "esperando") {
                Text(
                    "Esperando la firma de ${r.nombre?.takeIf { it.isNotBlank() } ?: "la persona"}.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Muted,
                    modifier = Modifier.padding(horizontal = 4.dp),
                )
            }
        }
    }
}

/** El recibo en PDF, a un toque: se abre en pantalla completa y desde ahí se comparte. */
@Composable
private fun BloquePdf(pdf: ReciboPdfUi, firmado: Boolean, onAbrir: () -> Unit) {
    NxGrupo {
        NxFila(
            principal = "Ver recibo en PDF",
            secundario = when {
                pdf is ReciboPdfUi.Fallo -> "${pdf.mensaje} Toca para reintentar."
                firmado -> "Con la firma de las dos partes"
                else -> "Compartir o guardar"
            },
            onClick = onAbrir,
            separador = false,
            negrita = false,
        )
    }
}

@Composable
private fun BloqueDesglose(r: ReciboNominaDto) {
    NxGrupo(titulo = "Detalle") {
        r.renglones.orEmpty().forEach { renglon ->
            NxFila(
                principal = renglon.concepto.orEmpty(),
                secundario = renglon.detalle?.takeIf { it.isNotBlank() },
                fin = { NxDineroText(NxFormat.money(renglon.importe, r.moneda), style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate) },
                negrita = false,
            )
        }
        NxFila(
            principal = "Total",
            secundario = r.totalLetra?.takeIf { it.isNotBlank() },
            fin = { NxDineroText(NxFormat.money(r.total, r.moneda), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate) },
            separador = false,
            maxLineasSecundario = 3,
        )
    }
}

@Composable
private fun BloqueAsistencia(a: AsistenciaNominaDto) {
    NxGrupo(titulo = "Asistencia") {
        val datos = PagoPeriodoRules.asistenciaEnDatos(a)
        datos.forEachIndexed { i, (nombre, valor) -> DatoDeAsistencia(nombre, valor, i < datos.lastIndex) }
    }
}

@Composable
private fun BloquePagos(r: ReciboNominaDto) {
    val pagos = r.pagos.orEmpty()
    NxGrupo(titulo = "Cómo se pagó") {
        pagos.forEachIndexed { i, p ->
            NxFila(
                principal = PagoSemanalRules.forma(p.forma),
                secundario = listOfNotNull(
                    p.fecha?.let { NxFormat.date(it) }?.takeIf { it != "—" },
                    if (p.conComprobante == true) "con comprobante" else null,
                ).joinToString(" · "),
                fin = { NxDineroText(NxFormat.money(p.monto, r.moneda), style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate) },
                separador = i < pagos.lastIndex,
                negrita = false,
            )
        }
    }
}

@Composable
private fun BloqueCorreos(correos: List<ReciboCorreoDto>, onAbrir: (ReciboCorreoDto) -> Unit) {
    NxGrupo(titulo = "Correos", pie = "Toca uno para verlo tal como salió.") {
        correos.forEachIndexed { i, c ->
            val abre = RecibosNominaRules.sePuedeVerCorreo(c)
            NxFila(
                principal = RecibosNominaRules.tipoCorreo(c.tipo),
                secundario = RecibosNominaRules.detalleDeCorreo(c),
                fin = { NxStatusChip(RecibosNominaRules.etiquetaCorreo(c.estado), RecibosNominaRules.tonoCorreo(c.estado).aNx()) },
                onClick = if (abre) ({ onAbrir(c) }) else null,
                separador = i < correos.lastIndex,
                maxLineasSecundario = 3,
            )
        }
    }
}

@Composable
private fun AccionesDeDireccion(
    recibo: ReciboNominaDto,
    enAccion: Boolean,
    error: String?,
    onReenviar: () -> Unit,
    onAnular: () -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        error?.let { NxErrorBlock(it) }
        if (recibo.puedeReenviar == true) {
            NxSecondaryButton(
                text = "Reenviar correo",
                onClick = onReenviar,
                enabled = !enAccion,
                loading = enAccion,
                icon = Icons.AutoMirrored.Outlined.Send,
                modifier = Modifier.fillMaxWidth(),
            )
        }
        if (recibo.puedeAnular == true) {
            NxSecondaryButton(
                text = "Anular recibo",
                onClick = onAnular,
                enabled = !enAccion,
                icon = Icons.Outlined.Cancel,
                contentColor = NxColors.DangerText,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

/** Anular pide el motivo (al menos 5 letras): queda en la bitácora y en el recibo. */
@Composable
private fun HojaAnular(
    recibo: ReciboNominaDto,
    enviando: Boolean,
    error: String?,
    onAnular: (String) -> Unit,
    onCerrar: () -> Unit,
) {
    var motivo by rememberSaveable { mutableStateOf("") }
    val falta = RecibosNominaRules.faltaMotivo(motivo)
    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Anular recibo",
        etiquetaAccion = "Anular",
        onAccion = { onAnular(motivo) },
        accionHabilitada = !enviando && falta == null,
        accionCargando = enviando,
        motivoDeshabilitada = falta,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(
                listOfNotNull(recibo.folio, NxFormat.money(recibo.total, recibo.moneda), recibo.nombre)
                    .filter { it.isNotBlank() }
                    .joinToString(" · "),
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Muted,
            )
            NxFormTextField(
                value = motivo,
                onValueChange = { motivo = it.take(500) },
                label = "¿Por qué se anula?",
                singleLine = false,
                minLines = 3,
                imeAction = ImeAction.Done,
            )
            Text(
                "Queda en el recibo y en el historial. Si ya estaba firmado, la firma deja de valer.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
        }
    }
}
