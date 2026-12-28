package mx.nexara.mobile.nativeapp.ui.chat

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.ChatMessageDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAccionDeslizable
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDeslizable
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLoadingBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoProfundo

/**
 * Un hilo a pantalla completa (Adam, 27-12-2026: «que todo el tema de hilos aparezca adecuado»): el mensaje de arriba, cuántas
 * respuestas lleva y el mismo redactor de la conversación. Antes era una hoja que no se podía desplazar.
 */
@Composable
internal fun ChatHiloPantalla(
    raiz: ChatMessageDto,
    respuestas: List<ChatMessageDto>,
    cargando: Boolean,
    error: String?,
    conversacion: String,
    onVolver: () -> Unit,
    onReintentar: () -> Unit,
    onInfo: (ChatMessageDto) -> Unit,
    mensaje: @Composable (ChatMessageDto) -> Unit,
    redactor: @Composable () -> Unit,
) {
    val c = NxTheme.colors
    val lista = rememberLazyListState()
    BackHandler(onBack = onVolver)
    // Lo último a la vista al abrir y con cada respuesta nueva: la raíz y el renglón de la cuenta van antes.
    LaunchedEffect(respuestas.size) { if (respuestas.isNotEmpty()) lista.animateScrollToItem(respuestas.size + 1) }
    Column(Modifier.fillMaxSize().nxFondoProfundo().imePadding()) {
        ChatBarraVolver("Hilo", onVolver, subtitulo = conversacion)
        LazyColumn(
            Modifier.weight(1f).fillMaxWidth(),
            state = lista,
            contentPadding = PaddingValues(horizontal = NxMedidas.MargenLateral, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            item(key = "raiz") { ConInfoAlDeslizar(raiz, onInfo) { mensaje(raiz) } }
            item(key = "cuenta") {
                Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(
                        when (respuestas.size) {
                            0 -> if (cargando) "Respuestas" else "Sin respuestas todavía"
                            1 -> "1 respuesta"
                            else -> "${respuestas.size} respuestas"
                        },
                        style = MaterialTheme.typography.labelMedium,
                        color = c.muted,
                    )
                    HorizontalDivider(Modifier.weight(1f), color = c.border)
                }
            }
            items(respuestas, key = { it.id }) { r -> ConInfoAlDeslizar(r, onInfo) { mensaje(r) } }
            if (cargando && respuestas.isEmpty()) item(key = "cargando") { NxLoadingBlock("Cargando respuestas…") }
            if (error != null) item(key = "error") { NxErrorBlock(error, onReintentar) }
        }
        redactor()
    }
}

@Composable
private fun ConInfoAlDeslizar(msg: ChatMessageDto, onInfo: (ChatMessageDto) -> Unit, contenido: @Composable () -> Unit) = NxDeslizable(
    accionesFin = listOf(NxAccionDeslizable("Info", Icons.Outlined.Info, NxColors.Info, { onInfo(msg) })),
    completarConGesto = true,
    fondoContenido = Color.Transparent,
    contenido = contenido,
)
