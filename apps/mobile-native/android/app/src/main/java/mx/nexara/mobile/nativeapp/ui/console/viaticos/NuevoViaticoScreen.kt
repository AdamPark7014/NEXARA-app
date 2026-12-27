package mx.nexara.mobile.nativeapp.ui.console.viaticos

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.runtime.mutableIntStateOf
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.viaticos.ViaticosRepository
import androidx.compose.runtime.produceState
import androidx.compose.ui.platform.LocalContext
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.common.LiveCameraCaptureDialog
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet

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

    val contexto = LocalContext.current
    val repo = remember { ViaticosRepository(contexto.applicationContext) }
    var intentoOpciones by remember { mutableIntStateOf(0) }
    val opciones by produceState<OpcionesDestino?>(initialValue = null, intentoOpciones) { value = repo.opcionesDestino() }
    val rubros by produceState(DestinoGastoRules.rubros(foraneo), foraneo) { value = repo.rubros(foraneo) }
    // Sin elegir al abrir: con «Comidas» puesta de antemano, el taxi se iba a comidas.
    var categoriaElegida by rememberSaveable { mutableStateOf("") }
    val categoria = categoriaElegida.takeIf { clave -> rubros.any { it.first == clave } }.orEmpty()
    val proyectoId = eleccion?.first.takeIf { destino == DestinoGasto.PROYECTO }
    val clienteId = eleccion?.first.takeIf { destino == DestinoGasto.SERVICIO }
    val elegido = DestinoGastoRules.elegido(destino, proyectoId, clienteId, foraneo)

    val centavos = Dinero.parsearCentavos(importe) ?: 0L
    val completo = centavos > 0L && motivo.isNotBlank() && elegido != null && categoria.isNotEmpty()

    NxSheet(
        onDismiss = onCancelar,
        titulo = "Pedir viático",
        etiquetaAccion = "Pedir viático",
        accionHabilitada = completo,
        accionCargando = state.enviando,
        motivoDeshabilitada = when {
            centavos <= 0L -> "Captura cuánto necesitas"
            motivo.isBlank() -> "Escribe el motivo"
            else -> DestinoGastoRules.falta(destino, proyectoId, clienteId) ?: "Elige el tipo de gasto".takeIf { categoria.isEmpty() }
        },
        onAccion = {
            val dest = elegido
            if (completo && dest != null) {
                vm.pedir(centavos = centavos, motivo = motivo, categoria = categoria, destino = dest, ticket = ticket, onListo = onCreado)
            }
        },
    ) {
        CampoImporte(
            valor = importe,
            onValorChange = { importe = it },
            label = "¿Cuánto?",
            ayuda = "Lo que necesitas, con centavos.",
            enabled = !state.enviando,
            imeAction = ImeAction.Next,
        )
        NxFormTextField(
            value = motivo,
            onValueChange = { motivo = it },
            label = "Motivo",
            singleLine = false,
            minLines = 2,
            imeAction = ImeAction.Done,
        )
        SeccionDestinoGasto(
            titulo = "Cargo a",
            destino = destino,
            onDestino = { destino = it },
            eleccion = eleccion,
            onEleccion = { eleccion = it },
            foraneo = foraneo,
            onForaneo = { foraneo = it },
            opciones = opciones,
            error = null,
            habilitado = !state.enviando,
            onReintentar = { intentoOpciones++ },
        )
        RubrosDeGasto(rubros, categoria, habilitado = !state.enviando) { categoriaElegida = it }
        FotoDelTicket(ticket = ticket, habilitado = !state.enviando, onTomar = { camaraAbierta = true })
        state.accionError?.let { NxErrorBlock(it) }
        Text(
            "Lo autorizan project manager y dirección; después administración te deposita. Sin señal, se guarda en el teléfono y se manda solo.",
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Muted,
        )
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

/** «¿En qué?»: los rubros como opciones cortas. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun RubrosDeGasto(rubros: List<Pair<String, String>>, elegido: String, habilitado: Boolean, onElegir: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        NxSectionHeader(title = "Tipo de gasto")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            rubros.forEach { (clave, etiqueta) ->
                NxFilterChip(
                    selected = elegido == clave,
                    onClick = { onElegir(clave) },
                    enabled = habilitado,
                    label = { Text(etiqueta) },
                    modifier = Modifier.heightIn(min = AlturaToque),
                )
            }
        }
    }
}

/** Para quien ya gastó: el ticket se puede mandar de una vez. */
@Composable
private fun FotoDelTicket(ticket: GeoPhoto?, habilitado: Boolean, onTomar: () -> Unit) {
    NxGrupo(titulo = "Foto del ticket (opcional)", pie = "Solo si ya gastaste. Si no, súbelo cuando compruebes.") {
        ticket?.let {
            Image(
                bitmap = it.preview.asImageBitmap(),
                contentDescription = "Ticket fotografiado",
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxWidth().height(160.dp),
            )
        }
        NxFila(
            principal = if (ticket == null) "Tomar foto del ticket" else "Tomar otra",
            negrita = false,
            fin = { Icon(Icons.Outlined.PhotoCamera, contentDescription = null, tint = NxColors.BrandDark) },
            onClick = if (habilitado) onTomar else null,
            separador = false,
        )
    }
}
