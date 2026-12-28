package mx.nexara.mobile.nativeapp.ui.chat

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Forward
import androidx.compose.material.icons.automirrored.outlined.Reply
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.outlined.AddReaction
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.EmojiEmotions
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Forum
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material.icons.outlined.SwapHoriz
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import mx.nexara.mobile.nativeapp.data.api.ChatChannelDto
import mx.nexara.mobile.nativeapp.data.api.ChatMessageDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTintas
import mx.nexara.mobile.nativeapp.ui.enterprise.nxVidrio

/*
 * Chat premium (20-12-2026): el menú de un mensaje (mantener pulsado) y la hoja «Reenviar a…». El menú de la maqueta es una pantalla
 * atenuada con la barra de reacciones, el mensaje resaltado y la tarjeta de acciones; sustituye al desplegable de siempre.
 */

private fun AccionMensaje.icono(): ImageVector = when (this) {
    AccionMensaje.RESPONDER -> Icons.AutoMirrored.Outlined.Reply
    AccionMensaje.REENVIAR -> Icons.AutoMirrored.Outlined.Forward
    AccionMensaje.COPIAR -> Icons.Outlined.ContentCopy
    AccionMensaje.FIJAR, AccionMensaje.DESFIJAR -> Icons.Outlined.PushPin
    AccionMensaje.VER_HILO -> Icons.Outlined.Forum
    AccionMensaje.CREAR_ACTIVIDAD -> Icons.Outlined.AutoAwesome
    AccionMensaje.PASAR_CARRIL -> Icons.Outlined.SwapHoriz
    AccionMensaje.INFO -> Icons.Outlined.Info
    AccionMensaje.GUARDAR_STICKER -> Icons.Outlined.EmojiEmotions
    AccionMensaje.EDITAR -> Icons.Outlined.Edit
    AccionMensaje.ELIMINAR -> Icons.Outlined.Delete
}

/**
 * El menú del mensaje, ya sin su ventana: pantalla atenuada, la barra de reacciones (las seis de siempre y «más»), el mensaje
 * resaltado y la tarjeta de acciones. Aparte del diálogo para que las capturas de la JVM lo pinten.
 */
@Composable
internal fun ChatMenuMensajeContenido(
    msg: ChatMessageDto,
    acciones: List<AccionMensaje>,
    misReacciones: Set<String>,
    propio: Boolean,
    onReaccionar: (String) -> Unit,
    onAccion: (AccionMensaje) -> Unit,
    onCerrar: () -> Unit,
    modifier: Modifier = Modifier,
    masAbiertas: Boolean = false,
) {
    val c = NxTheme.colors
    var mas by remember { mutableStateOf(masAbiertas) }
    Box(
        modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = if (c.isDark) 0.62f else 0.46f))
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClickLabel = "Cerrar el menú", onClick = onCerrar),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = NxMedidas.MargenLateral, vertical = 24.dp)
                // Tocar dentro de las tarjetas no cierra el menú.
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = {}),
            horizontalAlignment = if (propio) Alignment.End else Alignment.Start,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Reacciones: seis a la mano y «más» para el resto.
            Column(
                Modifier.nxVidrioSolido(RoundedCornerShape(28.dp)).padding(horizontal = 6.dp, vertical = 4.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    ChatMenuMensaje.REACCIONES_RAPIDAS.forEach { e -> ChatEmojiBoton(e, e in misReacciones) { onReaccionar(e) } }
                    Box(
                        Modifier
                            .size(NxMedidas.Tactil)
                            .clip(CircleShape)
                            .clickable(role = Role.Button, onClickLabel = if (mas) "Menos reacciones" else "Más reacciones") { mas = !mas }
                            .semantics { contentDescription = if (mas) "Menos reacciones" else "Más reacciones" },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(Icons.Outlined.AddReaction, contentDescription = null, tint = c.fg2, modifier = Modifier.size(24.dp))
                    }
                }
                if (mas) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        ChatMenuMensaje.REACCIONES_MAS.take(6).forEach { e -> ChatEmojiBoton(e, e in misReacciones) { onReaccionar(e) } }
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        ChatMenuMensaje.REACCIONES_MAS.drop(6).forEach { e -> ChatEmojiBoton(e, e in misReacciones) { onReaccionar(e) } }
                    }
                }
            }
            // El mensaje, resaltado.
            ChatMenuVistaPrevia(msg, propio)
            // Las acciones.
            Column(Modifier.fillMaxWidth().nxVidrioSolido(RoundedCornerShape(20.dp))) {
                acciones.forEachIndexed { i, a ->
                    val peligro = a == AccionMensaje.ELIMINAR
                    val etiqueta = if (a == AccionMensaje.VER_HILO) "${a.etiqueta} (${msg.replyCount})" else a.etiqueta
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 52.dp)
                            .clickable(role = Role.Button, onClickLabel = etiqueta) { onAccion(a) }
                            .padding(horizontal = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        Icon(a.icono(), contentDescription = null, tint = if (peligro) NxColors.DangerText else c.fg2, modifier = Modifier.size(22.dp))
                        Text(
                            etiqueta,
                            style = MaterialTheme.typography.bodyLarge,
                            color = if (peligro) NxColors.DangerText else c.fg,
                            modifier = Modifier.weight(1f),
                        )
                        if (a == AccionMensaje.REENVIAR) ChatEtiquetaNuevo()
                    }
                    if (i < acciones.lastIndex) HorizontalDivider(Modifier.padding(start = 52.dp), color = c.borderSubtle, thickness = 0.5.dp)
                }
            }
        }
    }
}

/** Un emoji de la barra de reacciones: 48 dp tocables; el que ya pusiste va resaltado. */
@Composable
private fun ChatEmojiBoton(emoji: String, elegido: Boolean, onClick: () -> Unit) {
    val c = NxTheme.colors
    Box(
        Modifier
            .size(NxMedidas.Tactil)
            .clip(CircleShape)
            .then(if (elegido) Modifier.background(c.brandSoft, CircleShape) else Modifier)
            .clickable(role = Role.Button, onClickLabel = "Reaccionar con $emoji", onClick = onClick)
            .semantics { contentDescription = if (elegido) "$emoji, ya reaccionaste" else "Reaccionar con $emoji" },
        contentAlignment = Alignment.Center,
    ) {
        Text(emoji, style = MaterialTheme.typography.titleLarge)
    }
}

/** El mensaje que se va a actuar, en su burbuja, con el texto legible a tres renglones. */
@Composable
private fun ChatMenuVistaPrevia(msg: ChatMessageDto, propio: Boolean) {
    val c = NxTheme.colors
    val autor = if (msg.asistente) ChatAsistente.NOMBRE else msg.author?.nombre ?: "Usuario"
    val texto = remember(msg.id, msg.body) { ChatFijados.resumen(msg, max = 220) }
    val forma = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp, bottomStart = if (propio) 16.dp else 6.dp, bottomEnd = if (propio) 6.dp else 16.dp)
    Column(
        Modifier
            .widthIn(max = 300.dp)
            .clip(forma)
            .background(if (propio) ChatColores.BurbujaPropia else c.card)
            .then(if (propio) Modifier else Modifier.border(1.dp, c.border, forma))
            .padding(horizontal = 12.dp, vertical = 8.dp)
            .semantics(mergeDescendants = true) { contentDescription = "$autor: $texto" },
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        if (!propio) {
            Text(
                autor,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                color = NxTintas.textoDePersona(autor, c.isDark),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Text(
            texto,
            style = MaterialTheme.typography.bodyMedium,
            color = if (propio) Color.White else c.fg,
            maxLines = 3,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** El menú del mensaje como diálogo a pantalla completa, sin la atenuación del sistema (la pone el contenido). */
@Composable
internal fun ChatMenuMensajeDialogo(
    msg: ChatMessageDto,
    acciones: List<AccionMensaje>,
    misReacciones: Set<String>,
    propio: Boolean,
    onReaccionar: (String) -> Unit,
    onAccion: (AccionMensaje) -> Unit,
    onCerrar: () -> Unit,
) {
    Dialog(
        onDismissRequest = onCerrar,
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
    ) {
        val vista = LocalView.current
        SideEffect { (vista.parent as? DialogWindowProvider)?.window?.setDimAmount(0f) }
        ChatMenuMensajeContenido(msg, acciones, misReacciones, propio, onReaccionar, onAccion, onCerrar)
    }
}

/** Superficie opaca (la de las tarjetas de acciones sobre el fondo atenuado): lo de atrás no se transparenta bajo el texto. */
@Composable
private fun Modifier.nxVidrioSolido(forma: androidx.compose.ui.graphics.Shape): Modifier {
    val c = NxTheme.colors
    return this.clip(forma).background(c.card.copy(alpha = 1f), forma).border(1.dp, c.border, forma)
}

// ── Reenviar a… ──────────────────────────────────────────────────────────────

/**
 * Lo que va dentro de la hoja «Reenviar a…»: qué se reenvía, un buscador de conversaciones y la lista de destinos. Tocar un destino
 * manda el mensaje allá (con su origen y el adjunto si traía) y cierra la hoja; mientras sale, esa fila muestra el avance.
 */
@Composable
internal fun ChatReenviarContenido(
    msg: ChatMessageDto,
    destinos: List<ChatChannelDto>,
    consulta: String,
    onConsulta: (String) -> Unit,
    enviandoA: Long?,
    error: String?,
    onElegir: (ChatChannelDto) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = NxTheme.colors
    val resumen = remember(msg.id, msg.body) { ChatFijados.resumen(msg, max = 140) }
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        // Lo que se va a reenviar.
        Row(
            Modifier
                .padding(horizontal = NxMedidas.MargenLateral)
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(c.sunken)
                .padding(12.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.AutoMirrored.Outlined.Forward, contentDescription = null, tint = c.brandText, modifier = Modifier.size(20.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    msg.author?.nombre ?: "Mensaje",
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = c.fg2,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(resumen, style = MaterialTheme.typography.bodyMedium, color = c.fg, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        // Buscador.
        Row(
            Modifier
                .padding(horizontal = NxMedidas.MargenLateral)
                .fillMaxWidth()
                .heightIn(min = NxMedidas.Tactil)
                .nxVidrioSolido(NxShapes.Pill)
                .padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(Icons.Default.Search, contentDescription = null, tint = c.muted, modifier = Modifier.size(20.dp))
            BasicTextField(
                value = consulta,
                onValueChange = onConsulta,
                singleLine = true,
                textStyle = MaterialTheme.typography.bodyMedium.copy(color = c.fg),
                cursorBrush = SolidColor(c.brand),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                modifier = Modifier.weight(1f).heightIn(min = NxMedidas.Tactil).semantics { contentDescription = "Buscar conversación" },
                decorationBox = { campo ->
                    Box(Modifier.heightIn(min = NxMedidas.Tactil), contentAlignment = Alignment.CenterStart) {
                        if (consulta.isEmpty()) Text("Buscar conversación", style = MaterialTheme.typography.bodyMedium, color = c.muted)
                        campo()
                    }
                },
            )
            if (consulta.isNotEmpty()) {
                Box(
                    Modifier.size(NxMedidas.Tactil).clip(CircleShape).clickable(role = Role.Button, onClickLabel = "Limpiar búsqueda") { onConsulta("") },
                    contentAlignment = Alignment.Center,
                ) { Icon(Icons.Default.Close, contentDescription = null, tint = c.muted, modifier = Modifier.size(18.dp)) }
            }
        }
        if (error != null) {
            Text(error, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText, modifier = Modifier.padding(horizontal = NxMedidas.MargenLateral))
        }
        if (destinos.isEmpty()) {
            Text(
                if (consulta.isBlank()) "No tienes otras conversaciones a donde reenviar." else "Ninguna conversación coincide con «${consulta.trim()}».",
                style = MaterialTheme.typography.bodyMedium,
                color = c.muted,
                modifier = Modifier.padding(horizontal = NxMedidas.MargenLateral, vertical = 12.dp),
            )
        } else {
            LazyColumn(Modifier.fillMaxWidth().heightIn(max = 420.dp)) {
                items(destinos, key = { it.id }) { ch ->
                    val enviando = enviandoA == ch.id
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 60.dp)
                            .clickable(enabled = enviandoA == null, role = Role.Button, onClickLabel = "Reenviar a ${ch.name}") { onElegir(ch) }
                            .padding(horizontal = NxMedidas.MargenLateral, vertical = 8.dp)
                            .semantics(mergeDescendants = true) { contentDescription = "Reenviar a ${ch.name}" },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        AvatarCanal(ch, lado = 44.dp)
                        Column(Modifier.weight(1f)) {
                            Text(
                                "${chatPrefijoCanal(ch.kind)}${ch.name}",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.SemiBold,
                                color = c.fg,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                ChatFormato.etiquetaTipo(ch.kind),
                                style = MaterialTheme.typography.bodySmall,
                                color = c.muted,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        if (enviando) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp, color = c.brand)
                    }
                    HorizontalDivider(Modifier.padding(start = 72.dp), color = c.borderSubtle, thickness = 0.5.dp)
                }
            }
        }
    }
}
