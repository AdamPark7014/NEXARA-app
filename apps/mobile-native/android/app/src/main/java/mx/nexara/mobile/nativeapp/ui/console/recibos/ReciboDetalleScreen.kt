package mx.nexara.mobile.nativeapp.ui.console.recibos

import android.app.Application
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.AsistenciaNominaDto
import mx.nexara.mobile.nativeapp.data.api.ReciboCorreoDto
import mx.nexara.mobile.nativeapp.data.api.ReciboNominaDto
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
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
                        item(key = "pdf") {
                            BloquePdf(
                                pdf = ui.pdf,
                                onReintentar = { vm.cargarPdf() },
                                onAbrir = { pdfCompleto = true },
                                onCompartir = { archivo -> runCatching { sharePdfFile(context, archivo, "Compartir recibo") } },
                            )
                        }
                        if (!recibo.renglones.isNullOrEmpty()) item(key = "desglose") { BloqueDesglose(recibo) }
                        recibo.asistencia?.let { item(key = "asistencia") { BloqueAsistencia(it) } }
                        if (!recibo.pagos.isNullOrEmpty()) item(key = "pagos") { BloquePagos(recibo) }
                        item(key = "correos") { BloqueCorreos(recibo.correos.orEmpty(), onAbrir = vm::abrirCorreo) }
                        if (recibo.puedeReenviar == true || recibo.puedeAnular == true) {
                            item(key = "direccion") {
                                AccionesDeDireccion(
                                    recibo = recibo,
                                    enAccion = ui.enAccion,
                                    error = ui.errorAccion,
                                    onReenviar = vm::reenviar,
                                    onAnular = {
                                        vm.descartarErrorAccion()
                                        anulando = true
                                    },
                                )
                            }
                        }
                        item(key = "constancia") { Constancia(recibo) }
                    }
                    if (recibo.puedeFirmar == true) {
                        DockDeFirma(onFirmar = { firmaAbierta = true })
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
        ReciboPdfPantallaCompleta(pdf.archivo, titulo = recibo?.folio ?: "Recibo de nómina", onCerrar = { pdfCompleto = false })
    }
    ui.correo?.let { ReciboCorreoVista(it, onCerrar = vm::cerrarCorreo) }
    if (anulando && recibo != null) {
        DialogoAnular(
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

@Composable
private fun ResumenDelRecibo(r: ReciboNominaDto) {
    NxCard {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    r.folio.orEmpty(),
                    style = MaterialTheme.typography.titleSmall,
                    color = NxColors.Muted,
                    modifier = Modifier.weight(1f),
                )
                NxStatusChip(RecibosNominaRules.etiquetaEstado(r.estado), RecibosNominaRules.tonoEstado(r.estado).aNx())
            }
            Text("Total", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            NxDineroText(
                NxFormat.money(r.total, r.moneda),
                style = MaterialTheme.typography.displaySmall,
                color = NxColors.Slate,
            )
            r.totalLetra?.takeIf { it.isNotBlank() }?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
            }
            Text(
                RecibosNominaRules.tituloPeriodo(r),
                style = MaterialTheme.typography.bodyLarge,
                color = NxColors.Slate,
            )
            Text(
                listOfNotNull(
                    r.nombre?.takeIf { it.isNotBlank() },
                    r.puesto?.takeIf { it.isNotBlank() },
                ).joinToString(" · "),
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Muted,
            )
            Text(
                listOfNotNull(
                    r.emitidoAt?.let { "Emitido ${NxFormat.dateTime(it)}" },
                    r.emitidoPor?.takeIf { it.isNotBlank() }?.let { "por $it" },
                ).joinToString(" "),
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
            r.firmadoAt?.let {
                Text("Firmado ${NxFormat.dateTime(it)}", style = MaterialTheme.typography.bodySmall, color = NxColors.SuccessText)
            }
            if (r.estado == RecibosNominaRules.ANULADO) {
                NxAlertBanner(
                    NxAlert(
                        id = "recibo-anulado",
                        title = "Recibo anulado" + (r.anuladoAt?.let { " ${NxFormat.dateTime(it)}" } ?: ""),
                        subtitle = r.motivoAnulacion?.takeIf { it.isNotBlank() },
                        tone = NxTone.Danger,
                    ),
                    modifier = Modifier.padding(top = 6.dp),
                )
            }
        }
    }
}

@Composable
private fun BloquePdf(
    pdf: ReciboPdfUi,
    onReintentar: () -> Unit,
    onAbrir: () -> Unit,
    onCompartir: (java.io.File) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("Recibo en PDF", style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold), color = NxColors.Slate)
        when (pdf) {
            ReciboPdfUi.Cargando -> NxSkeletonList(itemCount = 1, itemHeight = 360.dp)
            is ReciboPdfUi.Fallo -> NxErrorBlock(pdf.mensaje, onRetry = onReintentar)
            is ReciboPdfUi.Listo -> {
                ReciboPdfPrimeraHoja(pdf.archivo, onAbrir = onAbrir)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    NxSecondaryButton(text = "Pantalla completa", onClick = onAbrir, modifier = Modifier.weight(1f))
                    NxSecondaryButton(text = "Compartir", onClick = { onCompartir(pdf.archivo) }, modifier = Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
private fun BloqueDesglose(r: ReciboNominaDto) {
    NxGrupo(titulo = "Desglose") {
        r.renglones.orEmpty().forEach { renglon ->
            NxFila(
                principal = renglon.concepto.orEmpty(),
                secundario = renglon.detalle?.takeIf { it.isNotBlank() },
                fin = { NxDineroText(NxFormat.money(renglon.importe, r.moneda), style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold), color = NxColors.Slate) },
                negrita = false,
            )
        }
        NxFila(
            principal = "Total",
            fin = { NxDineroText(NxFormat.money(r.total, r.moneda), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate) },
            separador = false,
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
    NxGrupo(titulo = "Pagos") {
        pagos.forEachIndexed { i, p ->
            NxFila(
                principal = PagoSemanalRules.forma(p.forma),
                secundario = listOfNotNull(
                    p.fecha?.let { NxFormat.date(it) }?.takeIf { it != "—" },
                    if (p.conComprobante == true) "Con comprobante" else "Sin comprobante adjunto",
                ).joinToString(" · "),
                fin = { NxDineroText(NxFormat.money(p.monto, r.moneda), style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold), color = NxColors.Slate) },
                separador = i < pagos.lastIndex,
                negrita = false,
            )
        }
    }
}

@Composable
private fun BloqueCorreos(correos: List<ReciboCorreoDto>, onAbrir: (ReciboCorreoDto) -> Unit) {
    if (correos.isEmpty()) {
        NxGrupo(titulo = "Correos") {
            Text(
                "Todavía no se manda ningún correo de este recibo.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Muted,
                modifier = Modifier.padding(16.dp),
            )
        }
        return
    }
    NxGrupo(titulo = "Correos", pie = "Toca un correo para verlo tal como salió.") {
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
                modifier = Modifier.fillMaxWidth(),
            )
        }
        if (recibo.puedeAnular == true) {
            NxTextButton(
                text = "Anular recibo",
                onClick = onAnular,
                enabled = !enAccion,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
private fun Constancia(r: ReciboNominaDto) {
    val huella = r.huella?.takeIf { it.isNotBlank() } ?: return
    Text(
        "Huella del recibo (SHA-256): $huella",
        style = MaterialTheme.typography.bodySmall,
        color = NxColors.Muted,
    )
}

/** «Revisar y firmar», fijo abajo mientras falte tu firma: una mano y un toque. */
@Composable
private fun DockDeFirma(onFirmar: () -> Unit) {
    Surface(color = NxColors.Card, shadowElevation = 8.dp) {
        Column(
            Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                "Falta tu firma. Revisa el recibo y firma de conformidad.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Fg2,
            )
            NxPrimaryButton(text = "Revisar y firmar", onClick = onFirmar)
        }
    }
}

/** Anular pide el motivo (al menos 5 letras): queda en la bitácora y en el recibo. */
@Composable
private fun DialogoAnular(
    recibo: ReciboNominaDto,
    enviando: Boolean,
    error: String?,
    onAnular: (String) -> Unit,
    onCerrar: () -> Unit,
) {
    var motivo by rememberSaveable { mutableStateOf("") }
    val falta = RecibosNominaRules.faltaMotivo(motivo)
    AlertDialog(
        onDismissRequest = { if (!enviando) onCerrar() },
        title = { Text("¿Anular el recibo ${recibo.folio.orEmpty()}?", color = NxColors.Slate) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "No se borra: queda como anulado, con su motivo. Después se puede emitir otro.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Fg2,
                )
                NxFormTextField(
                    value = motivo,
                    onValueChange = { motivo = it.take(500) },
                    label = "¿Por qué se anula?",
                    singleLine = false,
                    minLines = 2,
                    imeAction = ImeAction.Done,
                )
                error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
            }
        },
        confirmButton = {
            NxTextButton(
                text = if (enviando) "Anulando…" else "Anular recibo",
                onClick = { onAnular(motivo) },
                enabled = !enviando && falta == null,
            )
        },
        dismissButton = { NxTextButton(text = "Mejor no", onClick = onCerrar, enabled = !enviando) },
    )
}
