package mx.nexara.mobile.nativeapp.ui.console.more

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDimens
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes

/**
 * Botones de contenido libre con el estilo único de las apps (sistema de apps, 03-12-2026): el
 * primario lleno en `brand` con radio 12 y 50 dp de alto, y el secundario con contorno
 * `border-strong`. Existen para las filas que arman su contenido (texto + ícono + contador) y por
 * eso no pueden usar `NxPrimaryButton(text = …)`. Un solo verde: nada de botones `success`.
 */
@Composable
fun MoreBoton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    containerColor: Color = NxColors.Brand,
    contentPadding: PaddingValues = PaddingValues(horizontal = 20.dp, vertical = 12.dp),
    content: @Composable RowScope.() -> Unit,
) {
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier.heightIn(min = NxDimens.PrimaryButtonHeight),
        shape = NxShapes.Button,
        colors = ButtonDefaults.buttonColors(
            containerColor = containerColor,
            contentColor = Color.White,
            // Deshabilitado legible: gris sobre gris con contraste AA.
            disabledContainerColor = NxColors.Border,
            disabledContentColor = NxColors.Muted,
        ),
        contentPadding = contentPadding,
        content = content,
    )
}

@Composable
fun MoreBotonContorno(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    contentColor: Color = NxColors.Slate,
    contentPadding: PaddingValues = PaddingValues(horizontal = 18.dp, vertical = 12.dp),
    content: @Composable RowScope.() -> Unit,
) {
    OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier.heightIn(min = NxDimens.PrimaryButtonHeight),
        shape = NxShapes.Button,
        border = BorderStroke(1.dp, if (enabled) NxColors.BorderStrong else NxColors.Border),
        colors = ButtonDefaults.outlinedButtonColors(
            contentColor = contentColor,
            disabledContentColor = NxColors.Muted,
        ),
        contentPadding = contentPadding,
        content = content,
    )
}
