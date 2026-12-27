package mx.nexara.mobile.nativeapp.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.offline.LecturaGuardada
import mx.nexara.mobile.nativeapp.data.offline.NetworkMonitor
import mx.nexara.mobile.nativeapp.data.offline.NexaraOffline
import mx.nexara.mobile.nativeapp.data.offline.OfflineSyncCoordinator
import mx.nexara.mobile.nativeapp.data.offline.ReglasDeCola
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxVentanaCompleta
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.shared.OfflineBanner
import mx.nexara.mobile.nativeapp.ui.shared.OfflineQueueScreen

@Composable
fun NexaraScaffold(content: @Composable () -> Unit) {
    val context = LocalContext.current
    val isOnline by NetworkMonitor.isOnline.collectAsState()
    var pending by remember { mutableIntStateOf(0) }
    var rechazadas by remember { mutableIntStateOf(0) }
    var revisando by remember { mutableStateOf(false) }
    val repo = remember(context) { AuthRepository(context) }
    val scope = rememberCoroutineScope()
    val queue = remember { NexaraOffline.mutationQueue() }

    fun refreshPending() {
        val (negadas, porEnviar) = queue.load().partition { it.rechazo != null }
        pending = porEnviar.size
        rechazadas = negadas.size
    }

    DisposableEffect(queue) {
        val listener = { refreshPending() }
        queue.addListener(listener)
        refreshPending()
        onDispose { queue.removeListener(listener) }
    }

    // Mientras quede algo por enviar y haya señal, se vuelve a intentar: antes solo salía al cambiar la conexión, y con señal
    // débil un cambio se quedaba en el teléfono hasta que alguien tocara «Reintentar».
    LaunchedEffect(isOnline, pending > 0) {
        refreshPending()
        while (isOnline) {
            OfflineSyncCoordinator.replay(queue, repo.token())
            refreshPending()
            if (pending == 0) break
            delay(ReglasDeCola.REVISAR_CADA_MS)
        }
    }

    val viendoGuardado by LecturaGuardada.app.viendo.collectAsState()
    var guardado by remember { mutableStateOf(false) }
    // Con señal que va y viene, el aviso se queda un momento: si no, la pantalla brincaría con cada respuesta.
    LaunchedEffect(viendoGuardado) {
        if (!viendoGuardado) delay(4_000)
        guardado = viendoGuardado
    }

    val bannerVisible = !isOnline || pending > 0 || rechazadas > 0 || guardado
    Column(modifier = Modifier.fillMaxSize()) {
        OfflineBanner(
            isOffline = !isOnline,
            pendingMutations = pending,
            onSyncNow = {
                scope.launch {
                    OfflineSyncCoordinator.replay(queue, repo.token(), forzar = true)
                    refreshPending()
                }
            },
            rechazadas = rechazadas,
            onRevisar = { revisando = true },
            guardado = guardado,
        )
        // Con aviso visible, el aviso ya ocupa la barra de estado: la barra superior no la repite.
        Box(
            if (bannerVisible) Modifier.consumeWindowInsets(WindowInsets.statusBars) else Modifier,
        ) {
            content()
        }
    }

    if (revisando) {
        Dialog(
            onDismissRequest = { revisando = false },
            properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
        ) {
            NxVentanaCompleta()
            Column(
                Modifier
                    .fillMaxSize()
                    .background(NxColors.Surface)
                    .statusBarsPadding()
                    .navigationBarsPadding(),
            ) {
                Row(
                    Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp, top = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        "Cambios por enviar",
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold,
                        color = NxColors.Slate,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = { revisando = false }) { Text("Cerrar") }
                }
                OfflineQueueScreen()
            }
        }
    }
}
