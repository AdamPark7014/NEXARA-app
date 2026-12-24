package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.ui.enterprise.NxModalSheet
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBoton
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonContorno
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PhotoCamera
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedButton
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.viaticos.ViaticosRepository
import androidx.compose.runtime.produceState
import androidx.compose.ui.platform.LocalContext
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.common.LiveCameraCaptureDialog
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader

/**
 * Pedir un viático: cuánto, a qué se carga y en qué. El ticket es opcional (24-12-2026): se pide antes de gastar y los tickets
 * se suben al comprobar; quien ya gastó puede mandarlo de una vez.
 *
 * La foto se toma con la **misma cámara en vivo de las evidencias**
 * ([LiveCameraCaptureDialog]); no hay galería y no se escribió otro flujo.
 *
 * El reparto entre actividades no está aquí a propósito: viaja en el detalle,
 * porque un multipart no lleva listas anidadas y porque a menudo se sabe qué
 * visitas cubrió el viaje solo al volver.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NuevoViaticoScreen(
    onCancelar: () -> Unit,
    onCreado: () -> Unit,
) {
    val vm: ViaticosViewModel = viewModel()
    val state by vm.state.collectAsState()

    // Lo escrito y elegido se guarda (rememberSaveable): si Android mata la app mientras el técnico saca el ticket, al volver el
    // formulario sigue lleno. La foto no cabe en el Bundle: esa sí se vuelve a tomar.
    var importe by rememberSaveable { mutableStateOf("") }
    var motivo by rememberSaveable { mutableStateOf("") }
    var destino by rememberSaveable { mutableStateOf<DestinoGasto?>(null) }
    var eleccion by rememberSaveable { mutableStateOf<Pair<Long, String>?>(null) }
    var foraneo by rememberSaveable { mutableStateOf(false) }
    var ticket by remember { mutableStateOf<GeoPhoto?>(null) }
    var camaraAbierta by remember { mutableStateOf(false) }
    var intentado by rememberSaveable { mutableStateOf(false) }

    val contexto = LocalContext.current
    val repo = remember { ViaticosRepository(contexto.applicationContext) }
    val opciones by produceState<OpcionesDestino?>(initialValue = null) { value = repo.opcionesDestino() }
    val rubros by produceState(DestinoGastoRules.rubros(foraneo), foraneo) { value = repo.rubros(foraneo) }
    var categoriaElegida by rememberSaveable { mutableStateOf("ALIMENTACION") }
    val categoria = DestinoGastoRules.rubroVigente(categoriaElegida, rubros)
    val proyectoId = eleccion?.first.takeIf { destino == DestinoGasto.PROYECTO }
    val clienteId = eleccion?.first.takeIf { destino == DestinoGasto.SERVICIO }
    val elegido = DestinoGastoRules.elegido(destino, proyectoId, clienteId, foraneo)

    val centavos = Dinero.parsearCentavos(importe) ?: 0L
    val errorImporte = when {
        !intentado -> null
        importe.isBlank() -> "Captura cuánto necesitas"
        centavos <= 0L -> "El importe tiene que ser mayor que cero"
        else -> null
    }
    val errorMotivo = if (intentado && motivo.isBlank()) "Di para qué es" else null
    val completo = centavos > 0L && motivo.isNotBlank() && elegido != null

    NxScreenScaffold {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                CampoImporte(
                    valor = importe,
                    onValorChange = { importe = it },
                    label = "¿Cuánto?",
                    error = errorImporte,
                    ayuda = "Lo que necesitas, con centavos.",
                    enabled = !state.enviando,
                    imeAction = ImeAction.Next,
                )
            }

            item {
                SeccionDestinoGasto(
                    destino = destino,
                    onDestino = { destino = it },
                    eleccion = eleccion,
                    onEleccion = { eleccion = it },
                    foraneo = foraneo,
                    onForaneo = { foraneo = it },
                    opciones = opciones,
                    error = if (intentado) DestinoGastoRules.falta(destino, proyectoId, clienteId) else null,
                    habilitado = !state.enviando,
                )
            }

            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    NxSectionHeader(title = "¿En qué?")
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        rubros.forEach { (clave, etiqueta) ->
                            NxFilterChip(
                                selected = categoria == clave,
                                onClick = { categoriaElegida = clave },
                                enabled = !state.enviando,
                                label = { Text(etiqueta) },
                                modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
                            )
                        }
                    }
                }
            }

            item {
                NxFormTextField(
                    value = motivo,
                    onValueChange = { motivo = it },
                    label = "¿Para qué es?",
                    error = errorMotivo,
                    singleLine = false,
                    minLines = 2,
                    imeAction = ImeAction.Done,
                )
            }


            item {
                FotoDelTicket(
                    ticket = ticket,
                    habilitado = !state.enviando,
                    onTomar = { camaraAbierta = true },
                )
            }

            state.accionError?.let { msg ->
                item { NxErrorBlock(msg) }
            }

            item {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    MoreBoton(
                        onClick = {
                            intentado = true
                            val dest = elegido
                            if (completo && dest != null) {
                                vm.pedir(
                                    centavos = centavos,
                                    motivo = motivo,
                                    categoria = categoria,
                                    destino = dest,
                                    ticket = ticket,
                                    onListo = onCreado,
                                )
                            }
                        },
                        enabled = !state.enviando,
                        modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                    ) {
                        if (state.enviando) {
                            CircularProgressIndicator(
                                color = Color.White,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(20.dp),
                            )
                            Spacer(Modifier.size(10.dp))
                            Text("Enviando…")
                        } else {
                            Text("Pedir viático", fontWeight = FontWeight.SemiBold)
                        }
                    }
                    TextButton(
                        onClick = onCancelar,
                        enabled = !state.enviando,
                        modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
                    ) { Text("Cancelar") }
                    Text(
                        "Lo autorizan project manager y dirección; después administración te deposita. Sin señal, queda en la cola y sale solo.",
                        style = MaterialTheme.typography.labelMedium,
                        color = NxColors.Muted,
                    )
                }
            }
        }
    }

    if (camaraAbierta) {
        LiveCameraCaptureDialog(
            title = "Foto del ticket",
            // Un ticket se fotografía donde caiga —gasolinera, caseta, sótano—:
            // la ubicación viaja si la hay, pero no bloquea el gasto.
            requireLocation = false,
            subtitle = "Encuadra el ticket completo y que se lea el total.",
            onCaptured = { foto ->
                ticket = foto
                camaraAbierta = false
            },
            onDismiss = { camaraAbierta = false },
        )
    }
}

/** Para quien ya gastó: el ticket se puede mandar de una vez. */
@Composable
private fun FotoDelTicket(
    ticket: GeoPhoto?,
    habilitado: Boolean,
    onTomar: () -> Unit,
) {
    NxPanelShell {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            NxSectionHeader(
                title = "Foto del ticket (opcional)",
                subtitle = "Solo si ya gastaste. Si no, súbelo cuando compruebes.",
            )
            if (ticket != null) {
                Image(
                    bitmap = ticket.preview.asImageBitmap(),
                    contentDescription = "Ticket fotografiado",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(180.dp)
                        .clip(RoundedCornerShape(12.dp)),
                )
            }
            MoreBotonContorno(
                onClick = onTomar,
                enabled = habilitado,
                modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
            ) {
                Icon(Icons.Default.PhotoCamera, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.size(8.dp))
                Text(if (ticket == null) "Tomar foto del ticket" else "Tomar otra")
            }
        }
    }
}
