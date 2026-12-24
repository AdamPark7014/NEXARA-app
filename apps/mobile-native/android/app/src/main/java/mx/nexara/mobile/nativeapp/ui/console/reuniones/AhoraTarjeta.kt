package mx.nexara.mobile.nativeapp.ui.console.reuniones

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.AhoraReunionDto
import mx.nexara.mobile.nativeapp.data.api.EsperandoDto
import mx.nexara.mobile.nativeapp.data.api.FaltaEnReunionDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton

internal const val SALA_WEB = "nexara.com.mx/sala/"

/** Lo que se le puede hacer a una reunión que está pasando. */
internal class AccionesAhora(
    val timbrar: (AhoraReunionDto, FaltaEnReunionDto) -> Unit,
    val admitir: (AhoraReunionDto, EsperandoDto, Boolean) -> Unit,
    val entrar: (Long) -> Unit,
    val abrir: (Long) -> Unit,
    val copiar: (String) -> Unit,
    val compartir: (String) -> Unit,
)

/** Lo que está pasando: quién está dentro, a quién falta (y timbrarle), quién espera en la sala y por dónde entrar. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun AhoraTarjeta(a: AhoraReunionDto, instante: Instant, ocupado: String?, enOtraLlamada: Boolean, acciones: AccionesAhora) {
    NxCard {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("Ahora", style = MaterialTheme.typography.labelLarge, color = NxColors.Muted)
                ChipDeReunion(ReunionesTablero.insigniaAhora(a, instante))
            }
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                SelloReunion(a.medio, lado = 44.dp)
                Column(Modifier.weight(1f)) {
                    Text(a.titulo?.trim().orEmpty().ifEmpty { "Reunión" }, style = MaterialTheme.typography.titleMedium, color = NxColors.Slate, modifier = Modifier.semantics { heading() })
                    ReunionesTablero.lineaAhora(a).takeIf { it.isNotEmpty() }?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted) }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                CarasReunion(a.dentro.orEmpty())
                Text(ReunionesTablero.quienesAhora(a), style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted, modifier = Modifier.weight(1f))
            }
            val faltan = a.faltan.orEmpty()
            if (a.puede?.timbrar == true && faltan.isNotEmpty()) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    faltan.forEach { p ->
                        NxSecondaryButton(
                            text = ReunionesTablero.textoTimbrar(p, faltan.size),
                            onClick = { acciones.timbrar(a, p) },
                            enabled = p.sonando != true && ocupado == null,
                            loading = ocupado == "t${p.id}",
                            icon = Icons.Outlined.NotificationsActive,
                            compacto = true,
                        )
                    }
                }
            }
            a.esperando.orEmpty().forEach { e -> EnLaSala(a, e, ocupado, acciones) }
            a.salaCodigo?.takeIf { it.isNotBlank() }?.let { codigo ->
                Column {
                    Text(SALA_WEB + codigo, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                    Text("Liga para los de fuera. Vale solo hoy.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                    // El margen propio del botón de texto se come: los íconos caen a plomo con la liga.
                    Row(Modifier.offset(x = (-14).dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        NxTextButton(text = "Copiar", onClick = { acciones.copiar("https://$SALA_WEB$codigo") }, icon = Icons.Outlined.ContentCopy)
                        NxTextButton(text = "Compartir", onClick = { acciones.compartir("https://$SALA_WEB$codigo") }, icon = Icons.Outlined.Share)
                    }
                }
            }
            val id = a.id ?: return@Column
            if (a.puede?.entrar == true && a.yoDentro != true) {
                NxPrimaryButton(
                    text = if (enOtraLlamada) "Estás en otra llamada" else "Entrar a la reunión",
                    onClick = { acciones.entrar(id) },
                    enabled = !enOtraLlamada,
                    icon = Icons.Outlined.Videocam,
                )
                NxTextButton(text = "Ver sus datos", onClick = { acciones.abrir(id) }, modifier = Modifier.fillMaxWidth())
            } else {
                NxSecondaryButton(
                    text = if (a.yoDentro == true) "Ver la reunión en la que estás" else "Ver la reunión",
                    onClick = { acciones.abrir(id) },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

/** Alguien de fuera que espera a que lo dejen pasar. */
@Composable
private fun EnLaSala(a: AhoraReunionDto, e: EsperandoDto, ocupado: String?, acciones: AccionesAhora) {
    val nombre = e.nombre?.trim().orEmpty().ifEmpty { "Alguien" }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.heightIn(min = NxMedidas.Tactil), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            NxAvatar(nombre = nombre, lado = 32.dp)
            Text(
                "$nombre${e.empresa?.trim()?.ifEmpty { null }?.let { ", de $it," }.orEmpty()} espera en la sala",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Slate,
                modifier = Modifier.weight(1f),
            )
        }
        if (a.puede?.admitir == true) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                NxSecondaryButton(text = "No", onClick = { acciones.admitir(a, e, false) }, enabled = ocupado == null, contentColor = NxColors.Fg2, modifier = Modifier.weight(1f))
                NxPrimaryButton(text = "Admitir", onClick = { acciones.admitir(a, e, true) }, enabled = ocupado == null, loading = ocupado == "e${e.participanteId}", modifier = Modifier.weight(1f))
            }
        }
    }
}
