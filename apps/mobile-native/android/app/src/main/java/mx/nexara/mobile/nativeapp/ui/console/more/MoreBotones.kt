package mx.nexara.mobile.nativeapp.ui.console.more

import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.ButtonDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDimens
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedButton

/**
 * Botones de contenido libre con el estilo único de las apps: el primario en tinta y el secundario con contorno
 * `border-strong`, los dos con el radio único [NxShapes.Boton] (Ola 1 de UI/UX, 19-12-2026). Existen para las filas que arman su
 * contenido (texto + ícono + contador) y por eso no pueden usar `NxPrimaryButton(text = …)`. Un solo verde: nada de botones `success`.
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
        modifier = Modifier.widthIn(max = NxDimens.BotonAnchoMaximo).then(modifier).heightIn(min = NxDimens.PrimaryButtonHeight),
        shape = NxShapes.Boton,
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
    contentColor: Color = NxColors.BrandDark,
    contentPadding: PaddingValues = PaddingValues(horizontal = 18.dp, vertical = 12.dp),
    content: @Composable RowScope.() -> Unit,
) {
    OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.widthIn(max = NxDimens.BotonAnchoMaximo).then(modifier).heightIn(min = NxDimens.PrimaryButtonHeight),
        shape = NxShapes.Boton,
        // El mismo secundario neutro que `NxSecondaryButton`: el color va en la letra, no en el fondo.
        border = androidx.compose.foundation.BorderStroke(0.75.dp, NxColors.Border),
        colors = ButtonDefaults.outlinedButtonColors(
            containerColor = NxColors.Sunken,
            disabledContainerColor = NxColors.Sunken,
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
        modifier = modifier.heightIn(min = NxDimens.BotonCompactoAlto),
        shape = NxShapes.Boton,
        colors = ButtonDefaults.buttonColors(
            // El verde de marca, igual que en iPhone.
            containerColor = NxTheme.colors.brandSoft,
            contentColor = NxTheme.colors.brandText,
        ),
        elevation = null,
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
        content = content,
    )
}
