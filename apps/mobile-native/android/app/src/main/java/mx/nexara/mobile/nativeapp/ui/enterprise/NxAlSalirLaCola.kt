package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.offline.NexaraOffline

private const val ESPERA_MS = 800L

/**
 * Volvió la señal y salió lo que esperaba en el teléfono: la lista que se está viendo se vuelve a leer sola, para que
 * lo pedido sin red aparezca sin salir y volver a entrar. Gemelo de `nxRecargable` en iOS.
 */
@Composable
internal fun NxAlSalirLaCola(alSalir: (quedan: Int) -> Unit) {
    val accion by rememberUpdatedState(alSalir)
    LaunchedEffect(Unit) {
        val cola = NexaraOffline.colaSiHay() ?: return@LaunchedEffect
        var pendientes = withContext(Dispatchers.IO) { cola.load().size }
        callbackFlow {
            val aviso: () -> Unit = { trySend(Unit) }
            cola.addListener(aviso)
            awaitClose { cola.removeListener(aviso) }
        }.collectLatest {
            // Salen varios seguidos: se relee una vez, al terminar.
            delay(ESPERA_MS)
            val quedan = withContext(Dispatchers.IO) { cola.load().size }
            val salieron = quedan < pendientes
            pendientes = quedan
            if (salieron) accion(quedan)
        }
    }
}
