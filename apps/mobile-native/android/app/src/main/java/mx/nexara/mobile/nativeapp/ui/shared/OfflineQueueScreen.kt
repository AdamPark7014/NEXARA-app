package mx.nexara.mobile.nativeapp.ui.shared

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Assignment
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.outlined.CloudSync
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.Event
import androidx.compose.material.icons.outlined.GpsFixed
import androidx.compose.material.icons.outlined.Payments
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Sync
import androidx.compose.material.icons.outlined.SyncProblem
import androidx.compose.material3.AlertDialog
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedButton
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.Text
import androidx.compose.material3.rememberSwipeToDismissBoxState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.offline.NetworkMonitor
import mx.nexara.mobile.nativeapp.data.offline.NexaraOffline
import mx.nexara.mobile.nativeapp.data.offline.OfflineSyncCoordinator
import mx.nexara.mobile.nativeapp.data.offline.OfflineSyncStatus
import mx.nexara.mobile.nativeapp.data.offline.QueuedMutation
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFamilia
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.tinta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlyph
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.icon
import androidx.compose.material3.IconButton
import androidx.compose.ui.text.style.TextOverflow
import java.net.URI
import java.time.Instant
import java.time.ZoneId

private val FORMATO_COLA = NxFormat.patron("dd MMM HH:mm")

private fun formatoCola(epochMillis: Long): String =
    Instant.ofEpochMilli(epochMillis).atZone(ZoneId.systemDefault()).format(FORMATO_COLA)

enum class OfflineMutationKind(
    val label: String,
    val icon: ImageVector,
    /** Familia de color: se traduce al tema vigente al pintar (claro u oscuro). */
    val familia: NxFamilia,
) {
    Evidence("Evidencia", Icons.Outlined.PhotoCamera, NxFamilia.AZUL),
    Activity("Actividad", Icons.Outlined.Event, NxFamilia.MARCA),
    Chat("Chat", Icons.AutoMirrored.Outlined.Chat, NxFamilia.MORADO),
    Attendance("Asistencia", Icons.AutoMirrored.Outlined.Assignment, NxFamilia.MARCA),
    Gps("GPS", Icons.Outlined.GpsFixed, NxFamilia.MARCA),
    Viatico("Viático", Icons.Outlined.Payments, NxFamilia.AMBAR),
    Gasto("Gasto", Icons.Outlined.Payments, NxFamilia.AMBAR),
    Nota("Nota del historial", Icons.AutoMirrored.Outlined.Chat, NxFamilia.MARCA),
    Generic("Cambio pendiente", Icons.Outlined.CloudSync, NxFamilia.GRIS),
}

fun classifyOfflineMutation(item: QueuedMutation): OfflineMutationKind {
    val path = runCatching { URI(item.url).path }.getOrNull()?.lowercase() ?: item.url.lowercase()
    return when {
        // Primero la nota: la de una actividad también dice «activity» en la ruta.
        "/expediente/" in path && path.endsWith("/notas") -> OfflineMutationKind.Nota
        "viatic" in path || "viatico" in path -> OfflineMutationKind.Viatico
        "expense" in path || "gasto" in path -> OfflineMutationKind.Gasto
        "evidencia" in path || "evidence" in path -> OfflineMutationKind.Evidence
        "actividad" in path || "activity" in path || "activities" in path -> OfflineMutationKind.Activity
        "chat" in path || "message" in path -> OfflineMutationKind.Chat
        "asistencia" in path || "attendance" in path || "lunch" in path -> OfflineMutationKind.Attendance
        "gps" in path || "location" in path -> OfflineMutationKind.Gps
        else -> OfflineMutationKind.Generic
    }
}

/**
 * Cola de mutaciones offline: timeline visual, swipe para descartar/reintentar, auto-sync al volver online.
 */
@Composable
fun OfflineQueueScreen(
    contentPadding: PaddingValues = PaddingValues(16.dp),
) {
    val context = LocalContext.current
    val queue = remember { NexaraOffline.mutationQueue() }
    val auth = remember(context) { AuthRepository(context) }
    val scope = rememberCoroutineScope()
    var items by remember { mutableStateOf(queue.load()) }
    var syncing by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    var messageError by remember { mutableStateOf(false) }
    var wasOffline by remember { mutableStateOf(!NetworkMonitor.isOnline.value) }
    var autoSyncPulse by remember { mutableStateOf(false) }
    var confirmarVaciar by remember { mutableStateOf(false) }
    var porDescartar by remember { mutableStateOf<QueuedMutation?>(null) }
    val isOnline by NetworkMonitor.isOnline.collectAsState()
    val syncStatus by OfflineSyncCoordinator.syncStatus.collectAsState()

    fun refresh() {
        items = queue.load()
    }

    val rechazadas = items.count { it.rechazo != null }
    val porEnviar = items.size - rechazadas
    val isSyncing = syncing || syncStatus.isSyncing

    DisposableEffect(queue) {
        val listener = { refresh() }
        queue.addListener(listener)
        refresh()
        onDispose { queue.removeListener(listener) }
    }

    LaunchedEffect(isOnline) {
        if (isOnline && wasOffline && items.isNotEmpty()) {
            autoSyncPulse = true
            OfflineSyncCoordinator.replay(queue, auth.token())
            refresh()
            autoSyncPulse = false
        }
        wasOffline = !isOnline
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(contentPadding),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            // El título ya lo pone la barra («Cambios pendientes»): aquí solo el estado.
            Text(
                if (isOnline) "Con conexión: los cambios se envían solos"
                else "Sin conexión: tus cambios se guardan aquí y se envían al volver la señal",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
        }

        if (isSyncing || autoSyncPulse) {
            item { AutoSyncIndicator() }
        }

        if (!message.isNullOrBlank()) {
            item {
                NxIconText(
                    text = message!!,
                    icon = if (messageError) Icons.Outlined.ErrorOutline else NxGlyph.APPROVED.icon,
                    color = if (messageError) NxColors.DangerText else NxColors.SuccessText,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }

        item {
            SyncStatusCard(
                pending = porEnviar,
                rechazadas = rechazadas,
                isOnline = isOnline,
                syncStatus = syncStatus,
            )
        }

        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(
                    onClick = {
                        scope.launch {
                            syncing = true
                            message = null
                            OfflineSyncCoordinator.replay(queue, auth.token(), forzar = true)
                            refresh()
                            val faltan = queue.load().count { it.rechazo == null }
                            messageError = false
                            message = if (faltan == 0) null else "Quedan $faltan por enviar. Se vuelve a intentar solo."
                            syncing = false
                        }
                    },
                    enabled = !isSyncing && isOnline && porEnviar > 0,
                ) {
                    Text(if (isSyncing) "Enviando…" else "Enviar ahora")
                }
                if (items.isNotEmpty()) {
                    OutlinedButton(onClick = { confirmarVaciar = true }) { Text("Descartar todo") }
                }
            }
        }

        if (items.isEmpty()) {
            item {
                NxEmptyState(
                    title = "Todo está enviado",
                    subtitle = "",
                )
            }
        } else {
            item {
                Text(
                    "Desliza a la derecha para reintentar, a la izquierda para descartar",
                    style = MaterialTheme.typography.labelSmall,
                    color = NxColors.Muted,
                )
            }
            itemsIndexed(items, key = { _, it -> it.id }) { index, item ->
                OfflineTimelineItem(
                    item = item,
                    isFirst = index == 0,
                    isLast = index == items.lastIndex,
                    isOnline = isOnline,
                    onDiscard = { porDescartar = item },
                    onRetry = {
                        scope.launch {
                            val ok = OfflineSyncCoordinator.replaySingle(queue, auth.token(), item.id)
                            refresh()
                            messageError = !ok
                            message = if (ok) "Enviado" else "No se pudo enviar. Abajo dice por qué."
                        }
                    },
                )
            }
        }

        item { Spacer(Modifier.height(24.dp)) }
    }

    if (confirmarVaciar) {
        AlertDialog(
            onDismissRequest = { confirmarVaciar = false },
            title = { Text("¿Descartar todo?", fontWeight = FontWeight.Bold) },
            text = {
                Text(
                    "Se pierden los ${items.size} cambios que no se han enviado desde este teléfono " +
                        "(fotos, cambios de actividad) y no se pueden recuperar.",
                    fontSize = 13.sp,
                    color = NxColors.Muted,
                )
            },
            confirmButton = {
                Button(onClick = {
                    items.forEach { NexaraOffline.mediaStore().purgeRefsInBody(it.body) }
                    queue.clear()
                    refresh()
                    message = "Cambios descartados"
                    confirmarVaciar = false
                }) { Text("Descartar todo") }
            },
            dismissButton = {
                OutlinedButton(onClick = { confirmarVaciar = false }) { Text("Cancelar") }
            },
        )
    }

    porDescartar?.let { pendiente ->
        val tipo = classifyOfflineMutation(pendiente).label.lowercase()
        AlertDialog(
            onDismissRequest = { porDescartar = null },
            title = { Text("¿Descartar este cambio?", fontWeight = FontWeight.Bold) },
            text = {
                Text(
                    "No se va a enviar ($tipo) y no se puede recuperar.",
                    fontSize = 13.sp,
                    color = NxColors.Muted,
                )
            },
            confirmButton = {
                Button(onClick = {
                    NexaraOffline.mediaStore().purgeRefsInBody(pendiente.body)
                    queue.removeIds(setOf(pendiente.id))
                    refresh()
                    messageError = false
                    message = "Cambio descartado"
                    porDescartar = null
                }) { Text("Descartar") }
            },
            dismissButton = {
                OutlinedButton(onClick = { porDescartar = null }) { Text("Cancelar") }
            },
        )
    }
}

@Composable
private fun AutoSyncIndicator() {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(NxColors.BrandSoft, MaterialTheme.shapes.small)
            .padding(horizontal = 14.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        CircularProgressIndicator(modifier = Modifier.size(18.dp), color = NxColors.Brand, strokeWidth = 2.dp)
        Text(
            "Volvió la señal: enviando…",
            style = MaterialTheme.typography.labelMedium,
            color = NxColors.Brand,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

@Composable
private fun SyncStatusCard(
    pending: Int,
    rechazadas: Int,
    isOnline: Boolean,
    syncStatus: OfflineSyncStatus,
) {
    val lastSyncLabel = syncStatus.lastSyncAt?.let(::formatoCola)
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = if (pending + rechazadas == 0) NxColors.SuccessSoft else NxColors.WarningSoft,
        ),
    ) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            DatoCola("Por enviar", "$pending")
            if (rechazadas > 0) DatoCola("No se pudieron enviar", "$rechazadas", NxColors.DangerText)
            DatoCola(
                "Señal",
                if (isOnline) "Con conexión" else "Sin conexión",
                if (isOnline) NxColors.Success else NxColors.Warning,
            )
            if (lastSyncLabel != null) {
                DatoCola("Último intento", lastSyncLabel)
            }
        }
    }
}

/** Un dato por renglón: etiqueta a la izquierda, valor a la derecha. */
@Composable
private fun DatoCola(etiqueta: String, valor: String, color: Color = NxColors.Slate) {
    Row(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(etiqueta, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        Text(
            valor,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.Bold,
            color = color,
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun OfflineTimelineItem(
    item: QueuedMutation,
    isFirst: Boolean,
    isLast: Boolean,
    isOnline: Boolean,
    onDiscard: () -> Unit,
    onRetry: () -> Unit,
) {
    val kind = remember(item.url) { classifyOfflineMutation(item) }
    val whenCreated = remember(item.createdAt) { formatoCola(item.createdAt) }
    val dismissState = rememberSwipeToDismissBoxState(
        confirmValueChange = { value ->
            when (value) {
                // Regresa a su lugar: el diálogo de confirmación decide si se borra.
                SwipeToDismissBoxValue.EndToStart -> {
                    onDiscard()
                    false
                }
                SwipeToDismissBoxValue.StartToEnd -> {
                    if (isOnline) onRetry()
                    false
                }
                else -> false
            }
        },
    )

    Row(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.width(44.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            if (!isFirst) {
                Box(
                    modifier = Modifier
                        .width(2.dp)
                        .height(8.dp)
                        .background(NxColors.Muted.copy(alpha = 0.35f)),
                )
            }
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(CircleShape)
                    .background(NxTheme.colors.tinta(kind.familia).copy(alpha = 0.12f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(kind.icon, kind.label, modifier = Modifier.size(20.dp), tint = NxTheme.colors.tinta(kind.familia))
            }
            if (!isLast) {
                Box(
                    modifier = Modifier
                        .width(2.dp)
                        .height(24.dp)
                        .background(NxColors.Muted.copy(alpha = 0.35f)),
                )
            }
        }

        Spacer(Modifier.width(8.dp))

        SwipeToDismissBox(
            state = dismissState,
            modifier = Modifier.weight(1f),
            enableDismissFromStartToEnd = isOnline,
            enableDismissFromEndToStart = true,
            backgroundContent = {
                val direction = dismissState.dismissDirection
                val color = when (direction) {
                    SwipeToDismissBoxValue.StartToEnd -> NxColors.Brand
                    SwipeToDismissBoxValue.EndToStart -> NxColors.Danger
                    else -> Color.Transparent
                }
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(color, MaterialTheme.shapes.medium)
                        .padding(horizontal = 16.dp),
                    contentAlignment = when (direction) {
                        SwipeToDismissBoxValue.StartToEnd -> Alignment.CenterStart
                        SwipeToDismissBoxValue.EndToStart -> Alignment.CenterEnd
                        else -> Alignment.Center
                    },
                ) {
                    when (direction) {
                        SwipeToDismissBoxValue.StartToEnd ->
                            Icon(Icons.Outlined.Refresh, "Reintentar", tint = Color.White)
                        SwipeToDismissBoxValue.EndToStart ->
                            Icon(Icons.Outlined.Delete, "Descartar", tint = Color.White)
                        SwipeToDismissBoxValue.Settled -> { /* settled — no icon */ }
                    }
                }
            },
            content = {
                NxPanelShell(contentPadding = PaddingValues(12.dp)) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(kind.label, fontWeight = FontWeight.SemiBold, color = NxColors.Slate)
                            Text(whenCreated, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
                            if (item.rechazo != null) {
                                Text(item.rechazo, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText)
                            } else if (item.attempts > 0) {
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Icon(
                                        Icons.Outlined.SyncProblem,
                                        null,
                                        modifier = Modifier.size(14.dp),
                                        tint = NxColors.Warning,
                                    )
                                    Text(
                                        if (item.attempts == 1) "Se intentó una vez. Se vuelve a intentar solo." else "Se intentó ${item.attempts} veces. Se vuelve a intentar solo.",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = NxColors.Warning,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                            if (item.body?.contains("nexara-media") == true) {
                                Text("Con foto o archivo", style = MaterialTheme.typography.labelSmall, color = NxColors.Info)
                            }
                        }
                        if (isOnline) {
                            IconButton(onClick = onRetry) {
                                Icon(Icons.Outlined.Sync, "Reintentar", tint = NxColors.Brand)
                            }
                        }
                        IconButton(onClick = onDiscard) {
                            Icon(Icons.Outlined.Delete, "Descartar", tint = NxColors.Danger)
                        }
                    }
                }
            },
        )
    }
}
