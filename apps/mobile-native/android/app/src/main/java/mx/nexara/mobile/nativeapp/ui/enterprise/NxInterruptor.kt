package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp

/**
 * El interruptor de toda la app, con la misma forma que en iPhone: pastilla de 51 × 31 y botón blanco. Sustituye al de Material
 * (mismo nombre, para que cambiar de uno a otro sea solo el import). Con [onCheckedChange] nulo, el toque es de la fila.
 */
@Composable
fun Switch(checked: Boolean, onCheckedChange: ((Boolean) -> Unit)?, modifier: Modifier = Modifier, enabled: Boolean = true) {
    val c = NxTheme.colors
    val pista by animateColorAsState(if (checked) c.brand else if (c.isDark) Color(0xFF39393D) else Color(0xFFE3E4E8), label = "pista")
    val corrido by animateDpAsState(if (checked) 22.dp else 2.dp, label = "boton")
    val toque = if (onCheckedChange == null) Modifier else {
        Modifier.toggleable(value = checked, enabled = enabled, role = Role.Switch, onValueChange = onCheckedChange).padding(vertical = 8.dp)
    }
    Box(modifier.then(toque).alpha(if (enabled) 1f else 0.5f)) {
        Box(Modifier.size(width = 51.dp, height = 31.dp).background(pista, CircleShape), contentAlignment = Alignment.CenterStart) {
            Box(Modifier.offset(x = corrido).size(27.dp).shadow(2.dp, CircleShape).background(Color.White, CircleShape))
        }
    }
}

/** Una opción de sí o no en su renglón blanco (iOS `NxFormGroup { NxFormRow { Toggle } }`): se toca en cualquier parte. */
@Composable
fun NxFilaInterruptor(
    titulo: String,
    valor: Boolean,
    onCambio: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    detalle: String? = null,
    habilitado: Boolean = true,
) {
    NxGrupo(modifier) {
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 52.dp)
                .toggleable(value = valor, enabled = habilitado, role = Role.Switch, onValueChange = onCambio)
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f).padding(end = 12.dp)) {
                Text(titulo, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                if (detalle != null) Text(detalle, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
            Switch(checked = valor, onCheckedChange = null, enabled = habilitado)
        }
    }
}
