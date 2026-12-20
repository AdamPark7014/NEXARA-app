package mx.nexara.mobile.nativeapp.ui.console.more

import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FloatingActionButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/**
 * El botón de «crear nuevo» de las pantallas de «Más» (sistema de apps, 03-12-2026): FAB extendido en
 * el acento del módulo (verde de marca fuera de uno), radio único de botón, a 16 dp del borde. Es el único de la app en estas pantallas; la lista de cada
 * pantalla lleva ≥ 88 dp de relleno inferior para que nunca tape la última fila.
 */
@Composable
fun BoxScope.MoreFab(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: ImageVector = Icons.Default.Add,
) {
    ExtendedFloatingActionButton(
        onClick = onClick,
        icon = { Icon(icon, contentDescription = null) },
        text = { Text(text, style = MaterialTheme.typography.labelLarge) },
        containerColor = NxTheme.acento,
        contentColor = Color.White,
        shape = NxShapes.Boton,
        elevation = FloatingActionButtonDefaults.elevation(defaultElevation = 2.dp, pressedElevation = 4.dp),
        modifier = modifier
            .align(Alignment.BottomEnd)
            .padding(NxMedidas.MargenLateral)
            .heightIn(min = 56.dp),
    )
}

/** Relleno inferior de una lista con FAB: 56 de botón + 16 de margen + 16 de aire. */
val RellenoConFab = 88.dp
