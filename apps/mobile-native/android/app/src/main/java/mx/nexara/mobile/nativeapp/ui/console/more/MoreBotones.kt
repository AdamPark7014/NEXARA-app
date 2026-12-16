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
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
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
    containerColor: Color = Color.Unspecified,
    contentPadding: PaddingValues = PaddingValues(horizontal = 20.dp, vertical = 12.dp),
    content: @Composable RowScope.() -> Unit,
) {
    // Como NxPrimaryButton: tinta por omisión (maquetas 16-12-2026); un color dado conserva letra blanca.
    val tinta = containerColor == Color.Unspecified
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier.heightIn(min = NxDimens.PrimaryButtonHeight),
        shape = NxShapes.BotonPrincipal,
        colors = ButtonDefaults.buttonColors(
            containerColor = if (tinta) NxColors.Slate else containerColor,
            contentColor = if (tinta) NxColors.Card else Color.White,
            // Deshabilitado legible: gris sobre gris con contraste AA.
            disabledContainerColor = NxColors.Border,
            // En oscuro el gris de apoyo sobre el gris del botón da 4.36:1: se sube a fg-2 para llegar a AA (4.5:1).
            disabledContentColor = if (NxTheme.colors.isDark) NxColors.Fg2 else NxColors.Muted,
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
            // En oscuro el gris de apoyo sobre el gris del botón da 4.36:1: se sube a fg-2 para llegar a AA (4.5:1).
            disabledContentColor = if (NxTheme.colors.isDark) NxColors.Fg2 else NxColors.Muted,
        ),
        contentPadding = contentPadding,
        content = content,
    )
}

/**
 * Botón suave (tonal) para las acciones de una fila de lista: fondo verde claro de marca y texto de marca, 40 dp de
 * alto (48 de toque). Capataz de apps 06-12: las filas con dos botones de contorno a todo lo ancho se veían como
 * tarjetas de formulario; iOS ya usaba este estilo. El relleno sólido sigue siendo solo del primario de la pantalla.
 */
@Composable
fun MoreBotonSuave(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    content: @Composable RowScope.() -> Unit,
) {
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier.heightIn(min = 40.dp),
        shape = NxShapes.Button,
        colors = ButtonDefaults.buttonColors(
            containerColor = NxColors.BrandSoft,
            contentColor = NxColors.BrandDark,
        ),
        elevation = null,
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
        content = content,
    )
}
