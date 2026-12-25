package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.offline.NetworkMonitor

private val pedidos = MutableSharedFlow<Any>(extraBufferCapacity = 4)

/**
 * Lo que hace «Reintentar» cuando algo no se pudo LEER: un toque vuelve a leer todo lo que falló en la pantalla, y al
 * volver la señal se lee solo. Con [solo] en `false` se queda en su botón: lo que cuesta o abre algo. Gemelo de `NxReintento.swift`.
 */
@Composable
internal fun nxReintentar(accion: (() -> Unit)?, solo: Boolean = true): (() -> Unit)? {
    if (accion == null || !solo) return accion
    val actual by rememberUpdatedState(accion)
    val yo = remember { Any() }
    LaunchedEffect(yo) {
        launch { pedidos.collect { quien -> if (quien !== yo) actual() } }
        NetworkMonitor.isOnline.drop(1).collectLatest { hay ->
            if (hay) {
                // El sistema avisa antes de que la red conteste.
                delay(1_000)
                actual()
            }
        }
    }
    return {
        actual()
        pedidos.tryEmit(yo)
    }
}
