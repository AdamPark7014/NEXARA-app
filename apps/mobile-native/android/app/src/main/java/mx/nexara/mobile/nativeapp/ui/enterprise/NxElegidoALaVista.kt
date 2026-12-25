package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.foundation.ScrollState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInParent
import kotlinx.coroutines.flow.collectLatest

/** El desplazamiento de la fila de chips que envuelve a quien lo lee ([NxChipCarousel]). */
internal val LocalNxFilaDeChips = compositionLocalOf<ScrollState?> { null }

/**
 * La pestaña elegida siempre se ve: si un aviso o un enlace abre una que quedó fuera de la pantalla, la fila se desliza hasta
 * centrarla. Solo se mueve al cambiar lo elegido o el tamaño de la fila, así que no pelea con el dedo. Gemelo de lo que hace
 * `NxUnderlineTabs` en iPhone.
 */
@Composable
internal fun Modifier.nxElegidoALaVista(elegido: Boolean, fila: ScrollState? = LocalNxFilaDeChips.current): Modifier {
    if (fila == null) return this
    var centro by remember { mutableIntStateOf(-1) }
    var acomodada by remember { mutableStateOf(false) }
    LaunchedEffect(elegido, fila) {
        if (!elegido) {
            acomodada = true
            return@LaunchedEffect
        }
        snapshotFlow { Triple(centro, fila.viewportSize, fila.maxValue) }.collectLatest { (medio, ancho, tope) ->
            if (medio < 0 || ancho <= 0 || tope == Int.MAX_VALUE) return@collectLatest
            val destino = (medio - ancho / 2).coerceIn(0, tope)
            // Al abrir ya aparece en su lugar; después, se ve cómo llega.
            if (acomodada) fila.animateScrollTo(destino) else fila.scrollTo(destino)
            acomodada = true
        }
    }
    return onGloballyPositioned { centro = it.positionInParent().x.toInt() + it.size.width / 2 }
}
