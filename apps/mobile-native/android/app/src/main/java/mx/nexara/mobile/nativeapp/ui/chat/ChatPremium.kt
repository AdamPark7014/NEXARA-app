package mx.nexara.mobile.nativeapp.ui.chat

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.Forward
import androidx.compose.material.icons.automirrored.outlined.FormatListBulleted
import androidx.compose.material.icons.automirrored.outlined.InsertDriveFile
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Campaign
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.OpenInNew
import androidx.compose.material.icons.outlined.Photo
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material.icons.outlined.Receipt
import androidx.compose.material.icons.outlined.Tag
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.data.api.ChatChannelDto
import mx.nexara.mobile.nativeapp.data.api.ChatMessageDto
import mx.nexara.mobile.nativeapp.ui.common.AvatarFoto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxProfundidad
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.nxVidrio

/*
 * Chat premium (Adam, 20-12-2026; maqueta `pantallas-premium/chat.html`): las piezas visuales comunes de la lista y la conversación.
 * Sistema de diseño de siempre (tokens de NxTheme), con la profundidad de Inicio: vidrio, degradado de marca y baldosas de glifo.
 * La lógica (qué se muestra, cómo se reenvía, qué es una ubicación) está en `ChatPremiumReglas.kt` y se prueba en la JVM.
 */

private val BaldosaBrillo = Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.34f), Color.White.copy(alpha = 0f)))

/** El degradado de marca del botón principal, para lo seleccionado y lo que envía. */
internal fun chatDegradadoMarca(): Brush = Brush.verticalGradient(listOf(NxProfundidad.BotonArriba, NxProfundidad.BotonMedio, NxProfundidad.BotonAbajo))

// ── Botón circular de vidrio ─────────────────────────────────────────────────

/** Botón redondo de la cabecera de la conversación: 48 dp tocables, 40 de vidrio. */
@Composable
internal fun ChatBotonCircular(
    icono: ImageVector,
    descripcion: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    tinte: Color = NxTheme.colors.fg,
) {
    Box(
        modifier
            .size(NxMedidas.Tactil)
            .clip(CircleShape)
            .clickable(enabled = enabled, role = Role.Button, onClickLabel = descripcion, onClick = onClick)
            .semantics { contentDescription = descripcion },
        contentAlignment = Alignment.Center,
    ) {
        Box(Modifier.size(40.dp).nxVidrio(CircleShape), contentAlignment = Alignment.Center) {
            Icon(icono, contentDescription = null, tint = if (enabled) tinte else NxTheme.colors.muted, modifier = Modifier.size(22.dp))
        }
    }
}

// ── Píldora de filtro ────────────────────────────────────────────────────────

/**
 * Filtro en píldora: el elegido va con el degradado de marca y letra blanca; el resto, de vidrio. 36 dp visibles, 48 tocables
 * (con letra grande crece). [conteo] es la cuenta del filtro cuando sirve a la decisión («No leídos 4»).
 */
@Composable
internal fun ChatPildora(
    texto: String,
    seleccionado: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    conteo: Int? = null,
    nuevo: Boolean = false,
) {
    val c = NxTheme.colors
    val forma = NxShapes.Pill
    val color = if (seleccionado) Color.White else c.fg2
    Box(
        modifier
            .heightIn(min = NxMedidas.Tactil)
            .clip(forma)
            .clickable(role = Role.Tab, onClick = onClick)
            .semantics { this.selected = seleccionado },
        contentAlignment = Alignment.Center,
    ) {
        Row(
            Modifier
                .heightIn(min = 36.dp)
                .then(if (seleccionado) Modifier.clip(forma).background(chatDegradadoMarca(), forma) else Modifier.nxVidrio(forma))
                .padding(horizontal = 14.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(texto, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold, color = color, maxLines = 1)
            if (conteo != null && conteo > 0) {
                Text(
                    conteo.toString(),
                    style = MaterialTheme.typography.labelMedium.copy(fontFeatureSettings = "tnum"),
                    color = if (seleccionado) Color.White.copy(alpha = 0.85f) else c.muted,
                    maxLines = 1,
                )
            }
            if (nuevo) ChatEtiquetaNuevo()
        }
    }
}

/** La insignia «Nuevo» de lo estrenado en esta versión (Archivos, Reenviar, Ubicación). */
@Composable
internal fun ChatEtiquetaNuevo(modifier: Modifier = Modifier) {
    Text(
        "Nuevo",
        style = MaterialTheme.typography.labelSmall,
        fontWeight = FontWeight.Bold,
        color = Color.White,
        maxLines = 1,
        modifier = modifier
            .background(NxTheme.colors.brand, NxShapes.Pill)
            .padding(horizontal = 6.dp, vertical = 1.dp),
    )
}

// ── Baldosa de glifo por canal ───────────────────────────────────────────────

internal fun GlifoCanal.icono(): ImageVector = when (this) {
    GlifoCanal.HERRAMIENTA -> Icons.Filled.Build
    GlifoCanal.CANDADO -> Icons.Filled.Lock
    GlifoCanal.ANUNCIOS -> Icons.Outlined.Campaign
    GlifoCanal.NUMERAL -> Icons.Outlined.Tag
    GlifoCanal.PERSONA -> Icons.Filled.Person
}

/**
 * El ícono propio de cada canal: su foto si la tiene; el emoji que le eligió la IA sobre su color; y si no, el glifo de su tipo
 * (llave de operaciones, candado de lo privado, megáfono de avisos, # del resto) sobre un degradado. Cada uno distinto de un vistazo.
 */
@Composable
internal fun ChatBaldosaCanal(ch: ChatChannelDto, lado: Dp, modifier: Modifier = Modifier) {
    // Estilo de listas v4 (maqueta de Chat aprobada 21-12-2026): círculo; el glifo va en su color sobre un tinte suave.
    val forma = CircleShape
    val glifo = remember(ch.kind, ch.name, ch.slug) { ChatGlifos.glifo(ch) }
    val base = remember(ch.icono, ch.iconoColor, glifo) { ChatGlifos.colorDelCanal(ch) }
    val soloGlifo = ch.fotoUrl.isNullOrBlank() && ch.icono.isNullOrBlank()
    val degradado = remember(base, soloGlifo) {
        if (soloGlifo) Brush.linearGradient(listOf(Color(base).copy(alpha = 0.14f), Color(base).copy(alpha = 0.14f)))
        else Brush.linearGradient(listOf(Color(base), Color(ChatGlifos.oscurecer(base, 0.24f))))
    }
    Box(
        modifier
            .size(lado)
            .clip(forma)
            .background(degradado, forma),
        contentAlignment = Alignment.Center,
    ) {
        when {
            !ch.fotoUrl.isNullOrBlank() -> AvatarFoto(url = ch.fotoUrl, modifier = Modifier.size(lado))
            !ch.icono.isNullOrBlank() -> Text(ch.icono, fontSize = (lado.value * 0.5f).sp)
            else -> Icon(glifo.icono(), contentDescription = null, tint = Color(base), modifier = Modifier.size(lado * 0.46f))
        }
    }
}

// ── Franja de mensaje fijado ─────────────────────────────────────────────────

/**
 * «Fijado · 1 de 2» y de qué trata, bajo la cabecera de la conversación. Tocar la franja lleva al mensaje y pasa al siguiente fijado;
 * el botón de la derecha abre la lista completa. Sin fijados no se pinta.
 */
@Composable
internal fun ChatFranjaFijado(
    fijados: List<ChatMessageDto>,
    indice: Int,
    onIr: () -> Unit,
    onVerTodos: () -> Unit,
    modifier: Modifier = Modifier,
) {
    if (fijados.isEmpty()) return
    val c = NxTheme.colors
    val i = ChatFijados.indiceValido(indice, fijados.size)
    val msg = fijados[i]
    val resumen = remember(msg.id, msg.body, msg.attachmentName, msg.attachmentUrl) { ChatFijados.resumen(msg) }
    val etiqueta = ChatFijados.etiqueta(i, fijados.size)
    Row(
        modifier
            .fillMaxWidth()
            .padding(horizontal = NxMedidas.MargenLateral, vertical = 6.dp)
            .nxVidrio(RoundedCornerShape(16.dp)),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(
            Modifier
                .weight(1f)
                .heightIn(min = 52.dp)
                .clickable(role = Role.Button, onClickLabel = "Ir al mensaje fijado", onClick = onIr)
                .padding(start = 12.dp, top = 6.dp, bottom = 6.dp)
                .semantics(mergeDescendants = true) { contentDescription = "Fijado, $etiqueta. $resumen" },
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(Modifier.size(28.dp).clip(CircleShape).background(c.brandSoft), contentAlignment = Alignment.Center) {
                Icon(Icons.Outlined.PushPin, contentDescription = null, tint = c.brandText, modifier = Modifier.size(16.dp))
            }
            Column(Modifier.weight(1f)) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("Fijado", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold, color = c.brandText, maxLines = 1)
                    Text("·", style = MaterialTheme.typography.labelMedium, color = c.muted)
                    Text(
                        etiqueta,
                        style = MaterialTheme.typography.labelMedium.copy(fontFeatureSettings = "tnum"),
                        color = c.muted,
                        maxLines = 1,
                    )
                }
                Text(resumen, style = MaterialTheme.typography.bodyMedium, color = c.fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        Box(
            Modifier
                .size(NxMedidas.Tactil)
                .clip(CircleShape)
                .clickable(role = Role.Button, onClickLabel = "Ver los mensajes fijados", onClick = onVerTodos)
                .semantics { contentDescription = "Ver los mensajes fijados" },
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.AutoMirrored.Outlined.FormatListBulleted, contentDescription = null, tint = c.fg2, modifier = Modifier.size(22.dp))
        }
    }
}

// ── Cabecera de la conversación ──────────────────────────────────────────────

/**
 * La cabecera de la conversación como en la maqueta: atrás en círculo de vidrio, la baldosa del canal con su nombre y debajo quién
 * escribe («Fernanda escribe…», en verde de marca) o de qué trata, y a la derecha las acciones en círculos de vidrio.
 */
@Composable
internal fun ChatCabeceraConversacion(
    canal: ChatChannelDto,
    subtitulo: String,
    escribiendo: Boolean,
    onVolver: () -> Unit,
    modifier: Modifier = Modifier,
    acciones: @Composable RowScope.() -> Unit,
) {
    val c = NxTheme.colors
    Row(
        modifier
            .fillMaxWidth()
            .windowInsetsPadding(WindowInsets.statusBars)
            .padding(horizontal = 8.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ChatBotonCircular(Icons.AutoMirrored.Filled.ArrowBack, "Volver a las conversaciones", onVolver)
        Spacer(Modifier.width(4.dp))
        Row(
            Modifier.weight(1f).padding(end = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            AvatarCanal(canal, lado = 40.dp)
            Column(Modifier.weight(1f)) {
                Text(
                    "${chatPrefijoCanal(canal.kind)}${canal.name}",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = c.fg,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    subtitulo,
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = if (escribiendo) FontWeight.SemiBold else FontWeight.Normal,
                    color = if (escribiendo) c.brandText else c.muted,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        acciones()
    }
}

/** `#` para los canales; los privados llevan candado en la baldosa y los directos no llevan nada (igual que la lista de siempre). */
internal fun chatPrefijoCanal(kind: String): String = when (kind.uppercase()) {
    "DIRECT", "PRIVATE" -> ""
    else -> "# "
}

// ── Hoja «Adjuntar» ──────────────────────────────────────────────────────────

/** Una baldosa de la hoja «Adjuntar»: el ícono sobre su degradado y debajo lo que hace. */
@Composable
internal fun ChatBaldosaAccion(
    icono: ImageVector,
    etiqueta: String,
    color: Long,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    nuevo: Boolean = false,
) {
    val c = NxTheme.colors
    val forma = RoundedCornerShape(18.dp)
    Column(
        modifier
            .clip(RoundedCornerShape(12.dp))
            .clickable(role = Role.Button, onClickLabel = etiqueta, onClick = onClick)
            .padding(vertical = 6.dp, horizontal = 2.dp)
            .semantics(mergeDescendants = true) { contentDescription = if (nuevo) "$etiqueta, nuevo" else etiqueta },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(Modifier.size(56.dp)) {
            Box(
                Modifier
                    .matchParentSize()
                    .clip(forma)
                    .background(Brush.linearGradient(listOf(Color(color), Color(ChatGlifos.oscurecer(color, 0.24f)))), forma)
                    .border(1.dp, BaldosaBrillo, forma),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icono, contentDescription = null, tint = Color.White, modifier = Modifier.size(26.dp))
            }
            if (nuevo) ChatEtiquetaNuevo(Modifier.align(Alignment.TopEnd).offset(x = 8.dp, y = (-6).dp))
        }
        Text(
            etiqueta,
            style = MaterialTheme.typography.labelMedium,
            color = c.fg2,
            maxLines = 2,
            textAlign = TextAlign.Center,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/**
 * Lo que va dentro de la hoja «Adjuntar»: cuatro formas de meter algo al chat (cámara, fotos, archivo y ubicación) y las ligas del
 * sistema (cotización, actividad, evidencia, más). Aparte del contenedor modal para pintarla completa en las capturas.
 */
@Composable
internal fun ChatAdjuntarContenido(
    onCamara: () -> Unit,
    onFotos: () -> Unit,
    onArchivo: () -> Unit,
    onUbicacion: () -> Unit,
    onCotizacion: () -> Unit,
    onActividad: () -> Unit,
    onEvidencia: () -> Unit,
    onMasLigas: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = NxTheme.colors
    Column(modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            ChatBaldosaAccion(Icons.Outlined.PhotoCamera, "Cámara", 0xFF3F72A8, onCamara, Modifier.weight(1f))
            ChatBaldosaAccion(Icons.Outlined.Photo, "Fotos", 0xFF2F8A5B, onFotos, Modifier.weight(1f))
            ChatBaldosaAccion(Icons.AutoMirrored.Outlined.InsertDriveFile, "Archivo", 0xFFB8732E, onArchivo, Modifier.weight(1f))
            ChatBaldosaAccion(Icons.Filled.LocationOn, "Ubicación", 0xFFC1463D, onUbicacion, Modifier.weight(1f), nuevo = true)
        }
        Text(
            "LIGAS DEL SISTEMA",
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.Bold,
            color = c.muted,
            modifier = Modifier.padding(top = 8.dp, start = 4.dp).semantics { contentDescription = "Ligas del sistema" },
        )
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            ChatBaldosaAccion(Icons.Outlined.Receipt, "Cotización", 0xFF168570, onCotizacion, Modifier.weight(1f))
            ChatBaldosaAccion(Icons.Outlined.Tag, "Actividad", 0xFF3F72A8, onActividad, Modifier.weight(1f))
            ChatBaldosaAccion(Icons.Outlined.Photo, "Evidencia", 0xFF7B52A6, onEvidencia, Modifier.weight(1f))
            ChatBaldosaAccion(Icons.Outlined.MoreHoriz, "Más ligas", 0xFF5B6B7A, onMasLigas, Modifier.weight(1f))
        }
        Row(
            Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 12.dp).heightIn(min = 44.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(Icons.Outlined.Mic, contentDescription = null, tint = c.muted, modifier = Modifier.size(18.dp))
            Text(
                "Nota de voz: mantén presionado el micrófono.",
                style = MaterialTheme.typography.bodySmall,
                color = c.muted,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

// ── Mensaje reenviado y ubicación dentro de la burbuja ───────────────────────

/** «↪ Reenviado de Diego · operaciones», la línea de origen sobre un mensaje reenviado. */
@Composable
internal fun ChatEtiquetaReenviado(origen: String, color: Color, modifier: Modifier = Modifier) {
    Row(
        modifier.semantics(mergeDescendants = true) { contentDescription = origen },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Icon(Icons.AutoMirrored.Outlined.Forward, contentDescription = null, tint = color, modifier = Modifier.size(14.dp))
        Text(
            origen,
            style = MaterialTheme.typography.labelSmall,
            fontStyle = androidx.compose.ui.text.font.FontStyle.Italic,
            color = color,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/**
 * La ubicación compartida dentro de la burbuja: un mapa dibujado (calles y alfiler, sin pedir nada a Google), «Ubicación compartida»,
 * las coordenadas y «Abrir en Maps». El mensaje de verdad es solo texto con la liga (`ChatUbicacion`); esto es cómo se lee.
 */
@Composable
internal fun ChatTarjetaUbicacion(
    punto: PuntoMapa,
    propio: Boolean,
    onAbrir: () -> Unit,
    modifier: Modifier = Modifier,
    nota: String? = null,
) {
    val c = NxTheme.colors
    val texto = if (propio) Color.White else c.fg
    val suave = if (propio) Color.White.copy(alpha = 0.85f) else c.muted
    val coordenadas = remember(punto) { ChatUbicacion.coordenadas(punto) }
    Column(
        modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(if (propio) Color.White.copy(alpha = 0.14f) else c.sunken)
            .semantics(mergeDescendants = true) { contentDescription = "Ubicación compartida. $coordenadas" },
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        ChatMapaDibujado(Modifier.fillMaxWidth().height(96.dp))
        Column(Modifier.padding(horizontal = 12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(ChatUbicacion.COMPARTIDA, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = texto)
            Text(coordenadas, style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"), color = suave)
            if (!nota.isNullOrBlank()) Text(nota, style = MaterialTheme.typography.bodySmall, color = texto)
        }
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = NxMedidas.Tactil)
                .clickable(role = Role.Button, onClickLabel = "Abrir la ubicación en Google Maps", onClick = onAbrir)
                .padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                "Abrir en Maps",
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight.SemiBold,
                color = if (propio) Color.White else c.brandText,
                modifier = Modifier.weight(1f),
            )
            Icon(Icons.Outlined.OpenInNew, contentDescription = null, tint = if (propio) Color.White else c.brandText, modifier = Modifier.size(18.dp))
        }
    }
}

/** Un mapa de mentira, fino y sin datos: manzanas, dos avenidas y el alfiler al centro. Nunca promete más de lo que sabe. */
@Composable
private fun ChatMapaDibujado(modifier: Modifier = Modifier) {
    val c = NxTheme.colors
    val fondo = if (c.isDark) Color(0xFF1B2A2A) else Color(0xFFE3EFE9)
    val calle = if (c.isDark) Color(0xFF2E4242) else Color.White
    val agua = if (c.isDark) Color(0xFF1D3544) else Color(0xFFCFE4EE)
    Box(modifier.clip(RoundedCornerShape(topStart = 14.dp, topEnd = 14.dp)), contentAlignment = Alignment.Center) {
        Canvas(Modifier.matchParentSize()) {
            drawRect(fondo)
            drawRect(agua, topLeft = Offset(size.width * 0.70f, 0f), size = Size(size.width * 0.30f, size.height * 0.46f))
            val ancho = size.height * 0.085f
            drawLine(calle, Offset(0f, size.height * 0.62f), Offset(size.width, size.height * 0.34f), strokeWidth = ancho, cap = StrokeCap.Round)
            drawLine(calle, Offset(size.width * 0.30f, 0f), Offset(size.width * 0.46f, size.height), strokeWidth = ancho, cap = StrokeCap.Round)
            drawLine(calle, Offset(size.width * 0.78f, size.height * 0.46f), Offset(size.width * 0.9f, size.height), strokeWidth = ancho * 0.7f, cap = StrokeCap.Round)
        }
        Icon(Icons.Filled.LocationOn, contentDescription = null, tint = Color(0xFFD1453B), modifier = Modifier.size(40.dp).offset(y = (-8).dp))
    }
}

// ── Cabecera de la lista ─────────────────────────────────────────────────────

/** «Nexi» a un toque desde la cabecera de la lista: la píldora de vidrio con la chispa de la IA (solo a quien lo tiene encendido). */
@Composable
internal fun ChatPildoraAsistente(onClick: () -> Unit, modifier: Modifier = Modifier) {
    val c = NxTheme.colors
    val etiqueta = "Abrir el chat con ${ChatAsistente.NOMBRE}"
    Box(
        modifier
            .heightIn(min = NxMedidas.Tactil)
            .clip(NxShapes.Pill)
            .clickable(role = Role.Button, onClickLabel = etiqueta, onClick = onClick)
            .semantics { contentDescription = etiqueta },
        contentAlignment = Alignment.Center,
    ) {
        Row(
            Modifier.heightIn(min = 36.dp).nxVidrio(NxShapes.Pill).padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(Icons.Outlined.AutoAwesome, contentDescription = null, tint = c.brandText, modifier = Modifier.size(18.dp))
            Text(ChatAsistente.NOMBRE, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold, color = c.fg, maxLines = 1)
        }
    }
}

/** El botón redondo con el degradado de marca (el «+» de nueva conversación): 40 dp visibles, 48 tocables. */
@Composable
/** «Nuevo»: píldora de tinta con lápiz, como la maqueta de Chat aprobada (estilo de listas v4, 21-12-2026). */
@Composable
internal fun ChatBotonNuevo(onClick: () -> Unit, modifier: Modifier = Modifier) {
    val c = NxTheme.colors
    Box(
        modifier
            .heightIn(min = NxMedidas.Tactil)
            .clip(NxShapes.Pill)
            .clickable(role = Role.Button, onClickLabel = "Nueva conversación", onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Row(
            Modifier.height(40.dp).clip(NxShapes.Pill).background(c.fg, NxShapes.Pill).padding(horizontal = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(Icons.Outlined.Edit, contentDescription = null, tint = c.surface, modifier = Modifier.size(18.dp))
            Text("Nuevo", color = c.surface, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
internal fun ChatBotonMarca(icono: ImageVector, descripcion: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Box(
        modifier
            .size(NxMedidas.Tactil)
            .clip(CircleShape)
            .clickable(role = Role.Button, onClickLabel = descripcion, onClick = onClick)
            .semantics { contentDescription = descripcion },
        contentAlignment = Alignment.Center,
    ) {
        Box(
            Modifier.size(40.dp).clip(CircleShape).background(chatDegradadoMarca(), CircleShape).border(1.dp, BaldosaBrillo, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icono, contentDescription = null, tint = Color.White, modifier = Modifier.size(22.dp))
        }
    }
}

/** «Buscar «parcheo» en los mensajes ›»: abre la pantalla de búsqueda con filtros. */
@Composable
internal fun ChatBotonBuscarEnMensajes(termino: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val c = NxTheme.colors
    Row(
        modifier
            .fillMaxWidth()
            .heightIn(min = NxMedidas.Tactil)
            .nxVidrio(NxShapes.Pill)
            .clickable(role = Role.Button, onClickLabel = "Buscar «$termino» en los mensajes", onClick = onClick)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(Icons.Filled.Search, contentDescription = null, tint = c.brandText, modifier = Modifier.size(18.dp))
        Text(
            "Buscar «$termino» en los mensajes",
            style = MaterialTheme.typography.labelLarge,
            fontWeight = FontWeight.SemiBold,
            color = c.brandText,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        Text("›", style = MaterialTheme.typography.titleMedium, color = c.brandText)
    }
}
