package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.RowScope
import androidx.compose.material3.ButtonColors
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ButtonElevation
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Shape

/**
 * Los botones de Material con el idioma del sistema (Ola 1 de UI/UX de teléfono, 19-12-2026, punto 5).
 *
 * Material 3 pinta `Button`, `OutlinedButton` y `TextButton` como una píldora entera y en el color primario; el resto de la app
 * usaba `NxPrimaryButton` (radio de botón, tinta). Resultado: cinco idiomas de botón. Estas tres funciones tienen la MISMA firma
 * que las de Material pero con las omisiones del sistema —radio único [NxShapes.Boton]; principal en tinta, secundario
 * tintado sin contorno, texto en el acento del módulo—, de modo que las pantallas solo cambian la línea del `import`
 * (`androidx.compose.material3.Button` → `mx.nexara.mobile.nativeapp.ui.enterprise.Button`) y quien pasa `shape` o `colors`
 * propios los conserva.
 *
 * Las pantallas nuevas deberían usar [NxPrimaryButton], [NxSecondaryButton] y [NxTextButton], que además traen carga y ícono.
 */
@Composable
fun Button(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    shape: Shape = NxShapes.Boton,
    colors: ButtonColors = nxColoresPrincipal(),
    elevation: ButtonElevation? = ButtonDefaults.buttonElevation(),
    border: BorderStroke? = null,
    contentPadding: PaddingValues = ButtonDefaults.ContentPadding,
    interactionSource: MutableInteractionSource? = null,
    content: @Composable RowScope.() -> Unit,
) {
    androidx.compose.material3.Button(
        onClick = onClick,
        modifier = modifier,
        enabled = enabled,
        shape = shape,
        colors = colors,
        elevation = elevation,
        border = border,
        contentPadding = contentPadding,
        interactionSource = interactionSource,
        content = content,
    )
}

@Composable
fun OutlinedButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    shape: Shape = NxShapes.Boton,
    colors: ButtonColors = ButtonDefaults.outlinedButtonColors(
        contentColor = NxColors.BrandDark,
        disabledContentColor = NxColors.Muted,
    ),
    elevation: ButtonElevation? = null,
    border: BorderStroke? = null,
    contentPadding: PaddingValues = ButtonDefaults.ContentPadding,
    interactionSource: MutableInteractionSource? = null,
    content: @Composable RowScope.() -> Unit,
) {
    androidx.compose.material3.OutlinedButton(
        onClick = onClick,
        modifier = modifier,
        enabled = enabled,
        shape = shape,
        // Relleno suave del color de su letra, como [NxSecondaryButton] y iOS. Quien pasa su propio relleno lo conserva.
        colors = if (colors.containerColor.alpha > 0f) {
            colors
        } else {
            colors.copy(containerColor = colors.contentColor.copy(alpha = 0.11f), disabledContainerColor = NxColors.Sunken)
        },
        elevation = elevation,
        border = border,
        contentPadding = contentPadding,
        interactionSource = interactionSource,
        content = content,
    )
}

@Composable
fun TextButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    shape: Shape = NxShapes.Boton,
    colors: ButtonColors = ButtonDefaults.textButtonColors(
        contentColor = NxTheme.colors.brandText,
        disabledContentColor = NxColors.Muted,
    ),
    elevation: ButtonElevation? = null,
    border: BorderStroke? = null,
    contentPadding: PaddingValues = ButtonDefaults.TextButtonContentPadding,
    interactionSource: MutableInteractionSource? = null,
    content: @Composable RowScope.() -> Unit,
) {
    androidx.compose.material3.TextButton(
        onClick = onClick,
        modifier = modifier,
        enabled = enabled,
        shape = shape,
        colors = colors,
        elevation = elevation,
        border = border,
        contentPadding = contentPadding,
        interactionSource = interactionSource,
        content = content,
    )
}

/** Los colores del botón principal: tinta sobre claro, claro sobre tinta; deshabilitado en gris legible (como [NxPrimaryButton]). */
@Composable
internal fun nxColoresPrincipal(): ButtonColors = ButtonDefaults.buttonColors(
    containerColor = NxColors.Slate,
    contentColor = NxColors.Card,
    disabledContainerColor = NxColors.Border,
    disabledContentColor = NxColors.Muted,
)
