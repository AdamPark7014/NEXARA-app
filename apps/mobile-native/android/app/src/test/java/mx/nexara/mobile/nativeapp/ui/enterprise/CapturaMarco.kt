package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.BatteryFull
import androidx.compose.material.icons.filled.SignalCellularAlt
import androidx.compose.material.icons.filled.Wifi
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

/** Marco común de las capturas en la JVM: un teléfono de 390 × 844 dp (la pantalla real) con su barra de estado. */
internal object CapturaMarco {
    const val PANTALLA_DP = 844
    const val COMPLETA_DP = 1180
}

/** La barra de estado del teléfono (hora, wifi, señal, batería): sin ella la cabecera de la app se ve pegada al borde. */
@Composable
internal fun BarraDeEstadoDeCaptura() {
    Row(Modifier.fillMaxWidth().height(28.dp).padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically) {
        // Siempre las 09:41 (la entrada del técnico es 08:52 y lleva 0:49 h): las capturas cuentan la misma mañana.
        Text("09:41", style = MaterialTheme.typography.labelMedium, color = NxColors.Slate)
        Spacer(Modifier.weight(1f))
        Icon(Icons.Filled.Wifi, null, tint = NxColors.Slate, modifier = Modifier.size(14.dp))
        Spacer(Modifier.width(6.dp))
        Icon(Icons.Filled.SignalCellularAlt, null, tint = NxColors.Slate, modifier = Modifier.size(14.dp))
        Spacer(Modifier.width(6.dp))
        Icon(Icons.Filled.BatteryFull, null, tint = NxColors.Slate, modifier = Modifier.size(15.dp))
    }
}

/**
 * La hoja modal COMPLETA tal como la ve quien usa el teléfono (asa, título centrado, contenido que se desplaza y la
 * acción fija abajo) sobre la pantalla atenuada: las capturas de hojas no deben mostrar solo su contenido.
 */
@androidx.compose.runtime.Composable
@androidx.compose.material3.ExperimentalMaterial3Api
internal fun HojaDeCaptura(
    titulo: String,
    subtitulo: String?,
    etiquetaAccion: String? = null,
    etiquetaCancelar: String? = if (etiquetaAccion != null) "Cancelar" else "Cerrar",
    /** La segunda decisión bajo la primaria («Rechazar»), como en la hoja real. */
    etiquetaDestructiva: String? = null,
    /** La pantalla de la que sale la hoja (se ve atenuada detrás, como en el teléfono): sin ella la hoja flota sobre gris plano y se pierde el contexto. */
    fondo: (@androidx.compose.runtime.Composable () -> Unit)? = null,
    contenido: @androidx.compose.runtime.Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit,
) {
    androidx.compose.foundation.layout.Box(Modifier.fillMaxSize()) {
        if (fondo != null) androidx.compose.foundation.layout.Box(Modifier.fillMaxSize()) { fondo() }
        // El velo de la hoja real (Material, de borde a borde) cubre también la barra de estado: aquí se pinta 28 dp hacia arriba,
        // encima de [BarraDeEstadoDeCaptura], para que la captura no enseñe una franja clara sobre la pantalla atenuada.
        androidx.compose.foundation.layout.Box(
            Modifier.fillMaxSize().drawBehind {
                val arriba = 28.dp.toPx()
                drawRect(
                    androidx.compose.ui.graphics.Color.Black.copy(alpha = 0.32f),
                    topLeft = androidx.compose.ui.geometry.Offset(0f, -arriba),
                    size = androidx.compose.ui.geometry.Size(size.width, size.height + arriba),
                )
            },
        )
        androidx.compose.foundation.layout.Column(
            Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .heightIn(max = 760.dp)
                .clip(androidx.compose.foundation.shape.RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp))
                .background(NxColors.Card),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            androidx.compose.material3.BottomSheetDefaults.DragHandle(color = NxColors.BorderStrong)
            NxHojaContenido(
                onDismiss = {},
                titulo = titulo,
                subtitulo = subtitulo,
                etiquetaAccion = etiquetaAccion,
                onAccion = etiquetaAccion?.let { {} },
                accionHabilitada = true,
                accionCargando = false,
                etiquetaDestructiva = etiquetaDestructiva,
                onDestructiva = etiquetaDestructiva?.let { {} },
                etiquetaCancelar = etiquetaCancelar,
                contenido = contenido,
            )
        }
    }
}
