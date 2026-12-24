package mx.nexara.mobile.nativeapp.ui.servicioportal

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Call
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.InvitacionPortalDto
import mx.nexara.mobile.nativeapp.llamadas.LlamadaClienteRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton

/**
 * Videollamadas de hoy a las que invitaron a la cuenta del cliente. Antes de empezar, el botón espera y se enciende
 * solo en cuanto alguien de NEXARA entra; al tocarlo pasa directo, sin sala de espera ni pedir nombre.
 */
@Composable
internal fun InvitacionesPortal(lista: List<InvitacionPortalDto>, entrar: (InvitacionPortalDto) -> Unit) {
    if (lista.isEmpty()) return
    Column(
        Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral, vertical = 8.dp).testTag("portal-invitaciones"),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        lista.forEach { i ->
            val empezo = i.empezo == true
            NxCard {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Box(
                            Modifier.size(40.dp).background(if (empezo) NxColors.SuccessSoft else NxColors.InfoSoft, CircleShape),
                            contentAlignment = Alignment.Center,
                        ) { Icon(Icons.Outlined.Videocam, contentDescription = null, tint = if (empezo) NxColors.Success else NxColors.Info, modifier = Modifier.size(22.dp)) }
                        Column(Modifier.weight(1f)) {
                            Text(i.titulo.orEmpty().ifBlank { "Videollamada" }, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            Text(LlamadaClienteRules.detalle(i), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                        }
                    }
                    NxPrimaryButton(text = LlamadaClienteRules.boton(i, entrando = false), onClick = { entrar(i) }, enabled = empezo)
                }
            }
        }
    }
}

/** «Llamar a NEXARA» en Mensajes: contesta el asistente y lo pasa al área. Solo sale con las llamadas encendidas. */
@Composable
internal fun BotonLlamarNexara(onClick: () -> Unit) {
    FilledTonalButton(onClick = onClick, modifier = Modifier.testTag("portal-llamar").semantics { contentDescription = "Llamar a NEXARA" }) {
        Icon(Icons.Outlined.Call, contentDescription = null, modifier = Modifier.size(18.dp))
        Text("Llamar", modifier = Modifier.padding(start = 8.dp))
    }
}
