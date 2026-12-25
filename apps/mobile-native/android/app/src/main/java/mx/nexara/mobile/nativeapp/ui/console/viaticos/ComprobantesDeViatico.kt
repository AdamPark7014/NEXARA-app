package mx.nexara.mobile.nativeapp.ui.console.viaticos

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PictureAsPdf
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.viaticos.ComprobacionTicketsRules
import mx.nexara.mobile.nativeapp.data.viaticos.ComprobacionTicketsRules.Tono
import mx.nexara.mobile.nativeapp.data.viaticos.ComprobacionViaticoDto
import mx.nexara.mobile.nativeapp.data.viaticos.LecturaDeFotoDto
import mx.nexara.mobile.nativeapp.data.viaticos.TicketComprobacionDto
import mx.nexara.mobile.nativeapp.ui.common.DocumentoDialog
import mx.nexara.mobile.nativeapp.ui.common.ProtectedAssets
import mx.nexara.mobile.nativeapp.ui.common.ProtectedImage
import mx.nexara.mobile.nativeapp.ui.common.guardarEnCache
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.util.downloadAuthedToCache

/*
 * Los comprobantes de un viático dentro de la app (Adam, 21-12-2026: «permíteme ver el comprobante embebido»): la lista de
 * tickets con sus papeles, el visor de fotos y PDF, y corregir, quitar o juntar mientras nadie los haya revisado. La usan la
 * hoja de quien gastó y el detalle de quien revisa; qué se puede hacer con cada ticket lo dice la API.
 */

/** Un comprobante a pantalla completa: se baja con la sesión y se abre en el visor de la app (guardar y compartir incluidos). */
@Composable
fun VisorDeComprobante(url: String, titulo: String, numero: Int = 1, onClose: () -> Unit) {
    val context = LocalContext.current
    var archivo by remember(url) { mutableStateOf<File?>(null) }
    var error by remember(url) { mutableStateOf<String?>(null) }
    LaunchedEffect(url) {
        try {
            archivo = withContext(Dispatchers.IO) {
                val bajado = downloadAuthedToCache(context, ProtectedAssets.resolve(url))
                // En su propia carpeta y con el nombre con el que se guarda o se comparte.
                guardarEnCache(context, ComprobacionTicketsRules.nombreArchivo(url, numero), bajado.readBytes()).also { bajado.delete() }
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            error = e.toUserMessage("No se pudo abrir el comprobante")
        }
    }
    val listo = archivo
    if (listo != null) {
        DocumentoDialog(archivo = listo, titulo = titulo, onClose = onClose)
        return
    }
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text(titulo) },
        text = {
            val e = error
            if (e != null) {
                Text(e, color = NxColors.DangerText)
            } else {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(22.dp))
                    Text("Abriendo el comprobante…", color = NxColors.Muted)
                }
            }
        },
        confirmButton = { TextButton(onClick = onClose, modifier = Modifier.heightIn(min = 48.dp)) { Text("Cerrar") } },
        containerColor = NxColors.Card,
    )
}

/** Los papeles de un ticket en la mesa: si hay varios, se elige cuál abrir. */
@Composable
fun VisorDePapeles(archivos: List<String>, titulo: String, onClose: () -> Unit) {
    var elegido by remember(archivos) { mutableStateOf(if (archivos.size == 1) 0 else null) }
    val i = elegido
    if (i != null) {
        VisorDeComprobante(
            url = archivos[i],
            titulo = titulo,
            numero = i + 1,
            onClose = { if (archivos.size == 1) onClose() else elegido = null },
        )
        return
    }
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text(titulo) },
        text = {
            Column {
                archivos.forEachIndexed { n, url ->
                    TextButton(onClick = { elegido = n }, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                        Text(if (ComprobacionTicketsRules.esPdf(url)) "Papel ${n + 1} (PDF)" else "Papel ${n + 1} (foto)")
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onClose, modifier = Modifier.heightIn(min = 48.dp)) { Text("Cerrar") } },
        containerColor = NxColors.Card,
    )
}

/** La foto en miniatura; un PDF se anuncia con su icono. Tocarla abre el visor. */
@Composable
fun MiniaturaDeComprobante(url: String, descripcion: String, onAbrir: () -> Unit, modifier: Modifier = Modifier) {
    val base = modifier
        .clip(RoundedCornerShape(12.dp))
        .clickable(onClickLabel = "Abrir el comprobante", role = Role.Button, onClick = onAbrir)
    if (ComprobacionTicketsRules.esPdf(url)) {
        Row(
            base.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(Icons.Default.PictureAsPdf, contentDescription = null, tint = NxColors.Muted)
            Text("Ver el PDF", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, color = NxColors.Slate)
        }
    } else {
        ProtectedImage(
            url = url,
            contentDescription = descripcion,
            contentScale = ContentScale.Fit,
            modifier = base.fillMaxWidth().height(180.dp),
        )
    }
}

/** El detalle del viático: los comprobantes con su foto, para quien revisa y para quien gastó. Sin permiso o sin tickets, no sale. */
@Composable
fun BloqueComprobantes(viaticoId: Long, refrescando: Boolean, onCambio: () -> Unit) {
    val vm: ComprobarTicketsViewModel = viewModel(key = "comprobar-$viaticoId")
    val st by vm.state.collectAsState()
    // Se lee al abrir y cada vez que termina un refresco del detalle.
    LaunchedEffect(viaticoId, refrescando) { if (!refrescando) vm.cargar(viaticoId) }
    if (st.sinPermiso) return
    val d = st.datos
    if (d == null) {
        st.error?.let { NxErrorBlock(it, onRetry = { vm.cargar(viaticoId) }) }
        return
    }
    val foto = d.fotoDeAntes?.takeIf { it.isNotBlank() }
    if (d.tickets.isNullOrEmpty() && foto == null) return
    NxPanelShell {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            NxSectionHeader(title = "Comprobantes")
            d.avance?.desglose?.let {
                Text(it, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold, color = NxColors.Slate)
            }
            d.avance?.mensaje?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) }
            st.cambio?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.SuccessText) }
            st.error?.let { NxErrorBlock(it) }
            if (foto != null) {
                FotoDeAntes(
                    url = foto,
                    puedeRegistrar = d.puedeRegistrarFoto == true,
                    ocupado = st.cambiando,
                    leyendo = st.leyendoFoto,
                    lectura = st.lecturaFoto,
                    onLeer = { vm.leerFoto(foto) },
                    repetida = st.fotoRepetida,
                    onVolver = vm::olvidarFotoRepetida,
                    onAprobar = { centavos, distinto -> vm.aprobarFoto(centavos, distinto, onCambio) },
                    onRechazar = { vm.rechazarFoto(it, onCambio) },
                )
            }
            ListaDeComprobantes(datos = d, ocupado = st.cambiando || st.subiendo, vm = vm, onCambio = onCambio)
        }
    }
}

/** Los viáticos de antes traen una sola foto sin importe: la IA lee el total y quien revisa lo aprueba o lo corrige (22-12-2026). */
@Composable
private fun FotoDeAntes(
    url: String,
    puedeRegistrar: Boolean,
    ocupado: Boolean,
    leyendo: Boolean,
    lectura: LecturaDeFotoDto?,
    /** Con cuál se repite, si la API preguntó al aprobar. */
    repetida: String?,
    onVolver: () -> Unit,
    onLeer: () -> Unit,
    onAprobar: (Long, Boolean) -> Unit,
    onRechazar: (String) -> Unit,
) {
    var abierta by remember { mutableStateOf(false) }
    var rechazando by remember { mutableStateOf(false) }
    var total by remember(url) { mutableStateOf("") }
    val centavos = Dinero.parsearCentavos(total)
    LaunchedEffect(url, puedeRegistrar) { if (puedeRegistrar) onLeer() }
    // Lo que ya escribió quien revisa no lo pisa una lectura que llega después.
    LaunchedEffect(lectura) {
        lectura?.importe?.let { if (total.isBlank()) total = ComprobacionTicketsRules.importe(Dinero.deApi(it)) }
    }
    if (abierta) VisorDeComprobante(url = url, titulo = "Foto del gasto", onClose = { abierta = false })
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(
            if (puedeRegistrar) "Este viático trae una foto suelta, sin importe registrado. La IA lee el total: revísalo contra la foto."
            else "Este viático trae una foto suelta, sin importe registrado. Administración la revisa.",
            style = MaterialTheme.typography.bodyMedium,
            color = NxColors.Slate,
        )
        MiniaturaDeComprobante(url = url, descripcion = "Foto del gasto", onAbrir = { abierta = true })
        if (puedeRegistrar) {
            CampoImporte(valor = total, onValorChange = { total = it }, label = "Total del ticket", enabled = !ocupado, imeAction = ImeAction.Done)
            ComprobacionTicketsRules.notaDeLectura(leyendo, lectura, centavos)?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                NxSecondaryButton(
                    text = "Rechazar",
                    onClick = { rechazando = true },
                    enabled = !ocupado,
                    contentColor = NxColors.DangerText,
                    modifier = Modifier.weight(1f),
                )
                NxPrimaryButton(
                    text = "Aprobar",
                    onClick = { centavos?.let { onAprobar(it, false) } },
                    enabled = !ocupado && centavos != null && centavos > 0,
                    loading = ocupado,
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
    if (repetida != null) {
        AlertDialog(
            onDismissRequest = onVolver,
            title = { Text("¿Es el mismo ticket?") },
            text = { Text(repetida) },
            confirmButton = {
                TextButton(
                    onClick = { onRechazar(ComprobacionTicketsRules.motivoDeRepetido(repetida)) },
                    modifier = Modifier.heightIn(min = 48.dp),
                ) { Text("Es el mismo: rechazar", color = NxColors.DangerText) }
            },
            dismissButton = {
                TextButton(onClick = { centavos?.let { onAprobar(it, true) } }, modifier = Modifier.heightIn(min = 48.dp)) {
                    Text("Es otro gasto: aprobar")
                }
            },
            containerColor = NxColors.Card,
        )
    }
    if (rechazando) {
        DialogoRechazar(
            titulo = "Rechazar la foto",
            detalle = "Quien gastó tendrá que subir otra.",
            onCancelar = { rechazando = false },
            onRechazar = { motivo ->
                rechazando = false
                onRechazar(motivo)
            },
        )
    }
}

/** La lista de gastos con sus papeles y lo que se puede hacer con cada uno. */
@Composable
internal fun ListaDeComprobantes(
    datos: ComprobacionViaticoDto,
    ocupado: Boolean,
    vm: ComprobarTicketsViewModel,
    onCambio: () -> Unit,
) {
    var viendo by remember { mutableStateOf<TicketComprobacionDto?>(null) }
    var corrigiendo by remember { mutableStateOf<TicketComprobacionDto?>(null) }
    var quitando by remember { mutableStateOf<TicketComprobacionDto?>(null) }
    var rechazando by remember { mutableStateOf<TicketComprobacionDto?>(null) }
    val todos = datos.tickets.orEmpty()

    ComprobacionTicketsRules.gastos(todos).forEach { gasto ->
        HorizontalDivider(color = NxColors.Border)
        FilaDeGasto(
            gasto = gasto,
            pregunta = ComprobacionTicketsRules.pregunta(gasto.ticket, todos),
            puedeRevisar = datos.puedeRevisar == true,
            ocupado = ocupado,
            onVer = { viendo = it },
            onCorregir = { corrigiendo = it },
            onQuitar = { quitando = it },
            onMismo = { vm.mismoGasto(it.id, it.mismoGastoQue, onCambio) },
            onOtro = { vm.otroGasto(it.id, onCambio) },
            onAprobar = { vm.aprobar(it.id, onCambio) },
            onRechazar = { rechazando = it },
        )
    }
    rechazando?.let { t ->
        DialogoRechazar(
            titulo = "Rechazar ticket",
            detalle = "${ComprobacionTicketsRules.nombre(t)} · ${ComprobacionTicketsRules.pesos(t.monto)}",
            onCancelar = { rechazando = null },
            onRechazar = { motivo ->
                rechazando = null
                vm.rechazar(t.id, motivo, onCambio)
            },
        )
    }

    viendo?.let { t ->
        VisorDeComprobante(
            url = t.fotoUrl.orEmpty(),
            titulo = "${ComprobacionTicketsRules.nombre(t)} · ${ComprobacionTicketsRules.pesos(t.monto)}",
            numero = todos.indexOf(t) + 1,
            onClose = { viendo = null },
        )
    }
    corrigiendo?.let { t ->
        DialogoCorregirImporte(
            ticket = t,
            onCancelar = { corrigiendo = null },
            onGuardar = { centavos ->
                corrigiendo = null
                vm.corregir(t.id, centavos, onCambio)
            },
        )
    }
    quitando?.let { t ->
        AlertDialog(
            onDismissRequest = { quitando = null },
            title = { Text("¿Quitar este ticket?") },
            text = {
                Text("${ComprobacionTicketsRules.nombre(t)} por ${ComprobacionTicketsRules.pesos(t.monto)} deja de contar en este viático.")
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        quitando = null
                        vm.quitar(t.id, onCambio)
                    },
                    modifier = Modifier.heightIn(min = 48.dp),
                ) { Text("Quitar", color = NxColors.DangerText) }
            },
            dismissButton = {
                TextButton(onClick = { quitando = null }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Volver", color = NxColors.Muted) }
            },
            containerColor = NxColors.Card,
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FilaDeGasto(
    gasto: ComprobacionTicketsRules.Gasto,
    pregunta: String?,
    puedeRevisar: Boolean,
    ocupado: Boolean,
    onVer: (TicketComprobacionDto) -> Unit,
    onCorregir: (TicketComprobacionDto) -> Unit,
    onQuitar: (TicketComprobacionDto) -> Unit,
    onMismo: (TicketComprobacionDto) -> Unit,
    onOtro: (TicketComprobacionDto) -> Unit,
    onAprobar: (TicketComprobacionDto) -> Unit,
    onRechazar: (TicketComprobacionDto) -> Unit,
) {
    val t = gasto.ticket
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Column(Modifier.weight(1f)) {
                Text(ComprobacionTicketsRules.nombre(t), style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                Text(
                    ComprobacionTicketsRules.detalle(t),
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }
            NxDineroText(
                ComprobacionTicketsRules.pesos(t.monto),
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = FontWeight.SemiBold,
                color = NxColors.Slate,
            )
            val (etiqueta, tono) = ComprobacionTicketsRules.estado(t.estado)
            NxStatusChip(
                etiqueta,
                when (tono) {
                    Tono.Bien -> NxTone.Success
                    Tono.Aviso -> NxTone.Warning
                    Tono.Mal -> NxTone.Danger
                    Tono.Neutro -> NxTone.Neutral
                },
            )
        }
        ComprobacionTicketsRules.nota(t)?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText)
        }
        t.fotoUrl?.takeIf { it.isNotBlank() }?.let { url ->
            MiniaturaDeComprobante(url = url, descripcion = "Foto del ticket de ${ComprobacionTicketsRules.nombre(t)}", onAbrir = { onVer(t) })
        }
        if (t.puedeCorregir == true || t.puedeQuitar == true) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                if (t.puedeCorregir == true) AccionDeTicket("Corregir importe", ocupado) { onCorregir(t) }
                if (t.puedeQuitar == true) AccionDeTicket("Quitar", ocupado) { onQuitar(t) }
            }
        }
        // Con la foto a la vista: antes solo se podía desde la mesa, sin verla (22-12-2026).
        if (t.puedeAprobar == true) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                NxSecondaryButton(
                    text = "Rechazar",
                    onClick = { onRechazar(t) },
                    enabled = !ocupado,
                    contentColor = NxColors.DangerText,
                    modifier = Modifier.weight(1f),
                )
                NxPrimaryButton(text = "Aprobar", onClick = { onAprobar(t) }, enabled = !ocupado, modifier = Modifier.weight(1f))
            }
        }
        if (pregunta != null) {
            Text(pregunta, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                AccionDeTicket("Es el mismo gasto", ocupado) { onMismo(t) }
                if (puedeRevisar) AccionDeTicket("Son dos gastos", ocupado) { onOtro(t) }
            }
        }
        gasto.respaldos.forEach { r ->
            Column(Modifier.padding(start = 12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    "Otro papel del mismo gasto${r.estacionComercio?.trim()?.ifEmpty { null }?.let { " ($it)" }.orEmpty()}: no se suma.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    if (!r.fotoUrl.isNullOrBlank()) {
                        AccionDeTicket(if (ComprobacionTicketsRules.esPdf(r.fotoUrl)) "Ver PDF" else "Ver foto", false) { onVer(r) }
                    }
                    if (r.puedeSeparar == true) AccionDeTicket("Es otro gasto", ocupado) { onOtro(r) }
                    if (r.puedeQuitar == true) AccionDeTicket("Quitar", ocupado) { onQuitar(r) }
                }
            }
        }
    }
}

@Composable
private fun AccionDeTicket(texto: String, ocupado: Boolean, onClick: () -> Unit) {
    TextButton(onClick = onClick, enabled = !ocupado, modifier = Modifier.heightIn(min = 48.dp)) { Text(texto) }
}

@Composable
private fun DialogoRechazar(titulo: String, detalle: String, onCancelar: () -> Unit, onRechazar: (String) -> Unit) {
    var motivo by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onCancelar,
        title = { Text(titulo) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(detalle, color = NxColors.Muted)
                OutlinedTextField(
                    value = motivo,
                    onValueChange = { motivo = it },
                    label = { Text("Motivo del rechazo") },
                    supportingText = { Text("Quien lo subió lo va a leer") },
                    minLines = 2,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            TextButton(
                onClick = { onRechazar(motivo) },
                enabled = ComprobacionTicketsRules.motivoValido(motivo),
                modifier = Modifier.heightIn(min = 48.dp),
            ) { Text("Rechazar", color = NxColors.DangerText) }
        },
        dismissButton = {
            TextButton(onClick = onCancelar, modifier = Modifier.heightIn(min = 48.dp)) { Text("Volver", color = NxColors.Muted) }
        },
        containerColor = NxColors.Card,
    )
}

@Composable
private fun DialogoCorregirImporte(ticket: TicketComprobacionDto, onCancelar: () -> Unit, onGuardar: (Long) -> Unit) {
    var total by remember(ticket.id) { mutableStateOf(ComprobacionTicketsRules.importe(Dinero.deApi(ticket.monto))) }
    val centavos = Dinero.parsearCentavos(total)
    AlertDialog(
        onDismissRequest = onCancelar,
        title = { Text("Corregir importe") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Escribe el total que dice el ticket. Administración lo revisa contra la foto.", color = NxColors.Muted)
                CampoImporte(valor = total, onValorChange = { total = it }, label = "Total del ticket", enabled = true, imeAction = ImeAction.Done)
            }
        },
        confirmButton = {
            TextButton(
                onClick = { centavos?.let(onGuardar) },
                enabled = centavos != null && centavos > 0,
                modifier = Modifier.heightIn(min = 48.dp),
            ) { Text("Guardar") }
        },
        dismissButton = {
            TextButton(onClick = onCancelar, modifier = Modifier.heightIn(min = 48.dp)) { Text("Volver", color = NxColors.Muted) }
        },
        containerColor = NxColors.Card,
    )
}
