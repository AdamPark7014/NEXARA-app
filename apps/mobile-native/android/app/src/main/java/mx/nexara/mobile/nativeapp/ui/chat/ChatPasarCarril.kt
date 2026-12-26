package mx.nexara.mobile.nativeapp.ui.chat

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.ChatCarrilDto
import mx.nexara.mobile.nativeapp.data.api.ChatMessageDto
import mx.nexara.mobile.nativeapp.data.api.ChatMotivoGuardiaDto
import mx.nexara.mobile.nativeapp.data.api.ChatPropuestaPaseDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

/**
 * Pasar un mensaje a otro carril (26-12-2026; web `PasarCarrilDialog.tsx`, iOS `ChatPasarCarril.swift`). Entre carriles del
 * equipo se mueve con sus respuestas; hacia uno que ve el cliente sale un mensaje nuevo con el texto que se revisa aquí:
 * la IA propone la redacción y no envía. Las reglas viven en la API (`chat/pasar-de-carril.ts`).
 */
data class ChatPaseEstado(
    val mensaje: ChatMessageDto,
    val destinoId: Long? = null,
    val propuesta: ChatPropuestaPaseDto? = null,
    val texto: String = "",
    val conAdjunto: Boolean = false,
    val motivos: List<ChatMotivoGuardiaDto> = emptyList(),
    val cargando: Boolean = false,
    val enviando: Boolean = false,
    val error: String? = null,
) {
    val esCopia: Boolean get() = propuesta?.modo == "copia"
    /** Al cliente no sale un mensaje vacío: hace falta texto o el archivo. */
    val puedePasar: Boolean get() = propuesta != null && !cargando && !enviando && (!esCopia || texto.isNotBlank() || conAdjunto)
    val accion: String get() = when {
        motivos.isNotEmpty() -> "Enviar así"
        propuesta == null || esCopia -> "Enviar"
        else -> "Mover"
    }
}

object ChatPase {
    /** Solo el mensaje principal, ya en el servidor y con otro carril a donde ir. */
    fun sePuede(msg: ChatMessageDto, carriles: List<ChatCarrilDto>): Boolean =
        msg.id > 0 && msg.parentId == null && destinos(msg, carriles).isNotEmpty() && carriles.size > 1

    fun destinos(msg: ChatMessageDto, carriles: List<ChatCarrilDto>): List<ChatCarrilDto> = carriles.filter { it.id != msg.audienciaId }

    fun quien(c: ChatCarrilDto): String = if (c.externa) "Lo ve el cliente" else "Solo el equipo"

    fun nota(via: String): String =
        if (via == "ia") "Redactado con IA. Revísalo antes de enviar; el original se queda donde está." else "El original se queda donde está."

    fun hecho(modo: String, destino: String): String = if (modo == "mueve") "Mensaje movido a «$destino»" else "Mensaje enviado a «$destino»"
}

/** Leyendo «Todo»: de qué carril es el mensaje y si lo ve el cliente. */
@Composable
internal fun ChatEtiquetaCarril(carril: ChatCarrilDto, color: Color) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Box(Modifier.size(8.dp).background(Color(ChatSala.colorArgb(carril.clave)), CircleShape))
        Text(
            if (carril.externa) "${carril.nombre} · lo ve el cliente" else carril.nombre,
            style = MaterialTheme.typography.labelSmall,
            color = color,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
internal fun ChatPasarCarrilContenido(
    estado: ChatPaseEstado,
    carriles: List<ChatCarrilDto>,
    onDestino: (Long) -> Unit,
    onTexto: (String) -> Unit,
    onAdjunto: (Boolean) -> Unit,
    onReintentar: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val destinos = ChatPase.destinos(estado.mensaje, carriles)
    val destino = destinos.firstOrNull { it.id == estado.destinoId }
    Column(modifier.fillMaxWidth().testTag("chat-pasar-carril"), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Column {
            destinos.forEach { c ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = 56.dp)
                        .selectable(selected = c.id == estado.destinoId, enabled = !estado.enviando, role = Role.RadioButton) { onDestino(c.id) }
                        .padding(horizontal = NxMedidas.MargenLateral, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(Modifier.size(10.dp).background(Color(ChatSala.colorArgb(c.clave)), CircleShape))
                    Column(Modifier.weight(1f)) {
                        Text(c.nombre, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        Text(ChatPase.quien(c), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                    }
                    RadioButton(selected = c.id == estado.destinoId, onClick = null)
                }
            }
        }
        Column(Modifier.padding(horizontal = NxMedidas.MargenLateral), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (estado.cargando) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp, color = NxColors.Brand)
                    Text("Preparando el mensaje…", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
                }
            }
            val p = estado.propuesta
            if (p != null && !estado.esCopia) {
                Text("Se mueve con sus respuestas. En el carril de antes deja de verse.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
            }
            if (p != null && estado.esCopia) {
                if (p.via == "interno") {
                    Text("Parece un mensaje solo del equipo. Si quieres decirle algo al cliente, escríbelo aquí.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                }
                OutlinedTextField(
                    value = estado.texto,
                    onValueChange = onTexto,
                    enabled = !estado.enviando,
                    label = { Text(if (destino?.externa == true) "Lo que verá el cliente" else "Lo que verá el equipo") },
                    supportingText = { Text(ChatPase.nota(p.via)) },
                    minLines = 3,
                    maxLines = 8,
                    modifier = Modifier.fillMaxWidth().testTag("chat-pasar-texto"),
                )
                if (p.via != "original" && estado.texto != p.original) {
                    TextButton(onClick = { onTexto(p.original) }, enabled = !estado.enviando) { Text("Usar el texto original") }
                }
                p.adjunto?.let { nombre ->
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = NxMedidas.Tactil)
                            .toggleable(value = estado.conAdjunto, enabled = !estado.enviando, role = Role.Checkbox, onValueChange = onAdjunto),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Checkbox(checked = estado.conAdjunto, onCheckedChange = null)
                        Text("Enviar también «$nombre»", style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                    }
                }
            }
            estado.motivos.forEach { m ->
                Text(
                    if (m.fragmento.isBlank()) m.texto else "${m.texto} («${m.fragmento}»)",
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.DangerText,
                )
            }
            estado.error?.let { e ->
                Text(
                    if (p == null) "$e Toca para reintentar." else e,
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.DangerText,
                    modifier = if (p == null) Modifier.heightIn(min = NxMedidas.Tactil).clickable(role = Role.Button, onClick = onReintentar) else Modifier,
                )
            }
        }
    }
}
