package mx.nexara.mobile.nativeapp.ui.console.more

import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FloatingActionButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxCabeceraAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCabeceraAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/**
 * «Crear nuevo» de las pantallas de «Módulos»: el «+» de la barra superior, igual que en iPhone (`nxAddButton`, Adam 24-12-2026:
 * las dos apps idénticas). Nada flota encima de la lista. Donde no hay barra que lo reciba queda el botón flotante de siempre.
 */
@Composable
fun BoxScope.MoreFab(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: ImageVector = Icons.Default.Add,
) {
    if (LocalNxCabeceraAcciones.current != null) {
        NxCabeceraAcciones {
            IconButton(onClick = onClick) { Icon(Icons.Default.Add, contentDescription = text, tint = NxTheme.colors.brandText) }
        }
        return
    }
    ExtendedFloatingActionButton(
        onClick = onClick,
        icon = { Icon(icon, contentDescription = null) },
        text = { Text(text, style = MaterialTheme.typography.labelLarge) },
        containerColor = NxTheme.colors.brand,
        contentColor = Color.White,
        shape = NxShapes.Boton,
        elevation = FloatingActionButtonDefaults.elevation(defaultElevation = 2.dp, pressedElevation = 4.dp),
        modifier = modifier
            .align(Alignment.BottomEnd)
            .padding(NxMedidas.MargenLateral)
            .heightIn(min = 56.dp),
    )
}

/** Relleno inferior de una lista con «+» en la barra: solo aire, ya nada la tapa. */
val RellenoConFab = 24.dp
