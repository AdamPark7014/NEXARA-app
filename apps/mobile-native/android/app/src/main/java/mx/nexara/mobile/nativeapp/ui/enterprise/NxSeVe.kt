package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import kotlinx.coroutines.delay

/**
 * Un aviso que sale al final de un formulario largo quedaba debajo del botón: se tocaba «Guardar» y parecía que no pasaba nada.
 * Con esto la pantalla se desplaza sola hasta él, una vez por mensaje. Gemelo de `nxSeVe` en iPhone.
 */
@OptIn(ExperimentalFoundationApi::class)
fun Modifier.nxSeVe(mensaje: String?): Modifier = composed {
    val pedir = remember { BringIntoViewRequester() }
    var visto by rememberSaveable(mensaje) { mutableStateOf(false) }
    LaunchedEffect(mensaje) {
        if (!visto && !mensaje.isNullOrBlank()) {
            visto = true
            // Un instante, para que ya tenga su lugar en la pantalla.
            delay(80)
            pedir.bringIntoView()
        }
    }
    bringIntoViewRequester(pedir)
}
