package mx.nexara.mobile.nativeapp.ui.console.viaticos

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.TicketPorFacturarDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/** Los tickets aprobados sin factura, primero los que vencen: la contadora sube el XML o el PDF, o los marca como no facturables. */
@Composable
internal fun PorFacturar(
    tickets: List<TicketPorFacturarDto>,
    puede: Boolean,
    ocupado: Long?,
    onAbrirViatico: (Long) -> Unit,
    onVerPapeles: (TicketPorFacturarDto) -> Unit,
    onNoFacturable: (Long) -> Unit,
    onFacturar: (Long, List<Uri>) -> Unit,
) {
    val hoy = NxFormat.hoyMexico()
    var consulta by rememberSaveable { mutableStateOf("") }
    /** Sobrevive a que el sistema cierre la app mientras se elige el archivo. */
    var eligiendo by rememberSaveable { mutableStateOf<Long?>(null) }
    /** «No facturable» no se deshace: pide un segundo toque. */
    var confirmando by remember { mutableStateOf<Long?>(null) }
    val selector = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        val id = eligiendo
        eligiendo = null
        if (id != null && uris.isNotEmpty()) onFacturar(id, uris)
    }
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(key = "buscar") {
            NxEncabezadoDeModulo(consulta = consulta, onConsulta = { consulta = it }, placeholderBusqueda = "Comercio, persona o monto")
        }
        if (puede) {
            item(key = "ayuda") {
                Text("Puedes elegir el XML y el PDF juntos; con uno basta.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
        }
        items(FacturarTicketRules.buscar(tickets, consulta), key = { it.id }) { t ->
            NxPanelShell(onClick = t.viatico?.id?.let { id -> { onAbrirViatico(id) } }) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth()) {
                        Text(FacturarTicketRules.titulo(t), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate, modifier = Modifier.weight(1f))
                        FacturarTicketRules.plazo(t, hoy) { NxFormat.fechaCorta(it, hoy) }?.let {
                            NxStatusChip(it, if (FacturarTicketRules.urge(t, hoy)) NxTone.Danger else NxTone.Neutral)
                        }
                    }
                    listOfNotNull(t.viatico?.User?.nombre, t.viatico?.motivo?.ifBlank { null }).joinToString(" · ").ifEmpty { null }?.let {
                        Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                    }
                    t.monto?.let { NxDineroText(Dinero.pesos(Dinero.deApi(it)), style = MaterialTheme.typography.titleMedium, color = NxColors.Slate) }
                    val papeles = FacturarTicketRules.papeles(t)
                    if (papeles.isNotEmpty()) NxTextButton(text = MesaViaticosRules.textoPapeles(papeles.size), onClick = { onVerPapeles(t) })
                    if (puede) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                            NxSecondaryButton(
                                text = if (confirmando == t.id) "Sí, no facturable" else "No facturable",
                                onClick = { if (confirmando == t.id) { confirmando = null; onNoFacturable(t.id) } else confirmando = t.id },
                                enabled = ocupado == null,
                                modifier = Modifier.weight(1f),
                            )
                            NxPrimaryButton(
                                text = "Subir factura",
                                onClick = {
                                    confirmando = null
                                    eligiendo = t.id
                                    // Hay gestores que no reconocen el XML: se ofrecen todos y la app revisa el elegido.
                                    selector.launch(arrayOf("*/*"))
                                },
                                enabled = ocupado == null,
                                loading = ocupado == t.id,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }
            }
        }
    }
}
