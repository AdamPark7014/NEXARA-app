package mx.nexara.mobile.nativeapp.ui.console.aprobaciones

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import mx.nexara.mobile.nativeapp.ui.console.util.AbrirFicha
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import mx.nexara.mobile.nativeapp.ui.console.util.NxRenglonFicha
import mx.nexara.mobile.nativeapp.ui.console.util.con

/**
 * Lo que se firma, completo y a un toque: antes la hoja solo lo nombraba. El proyecto de ventas no se abre desde aquí: su id no es el
 * del proyecto en operación. `null` si no hay ficha o la cuenta no la abre.
 */
internal fun AbrirFicha.deLoQueSeFirma(entidad: String?, id: Long?): (() -> Unit)? = when (entidad?.trim()?.uppercase()) {
    "VIATIC", "VIATICS", "VIATICO" -> viatico.con(id)
    "COTIZACION", "COTIZACION_MONTO" -> cotizacion.con(id)
    else -> null
}

/** «Ver completo — Viático 12 ›»; sin ficha que abrir no se pinta nada. [alAbrir] cierra la hoja que lo tapa. */
@Composable
internal fun VerLoQueSeFirma(titulo: String, entidad: String?, id: Long?, modifier: Modifier = Modifier, alAbrir: () -> Unit = {}) {
    val abrir = LocalAbrirFicha.current.deLoQueSeFirma(entidad, id) ?: return
    NxRenglonFicha("Ver completo", titulo, modifier) {
        alAbrir()
        abrir()
    }
}
