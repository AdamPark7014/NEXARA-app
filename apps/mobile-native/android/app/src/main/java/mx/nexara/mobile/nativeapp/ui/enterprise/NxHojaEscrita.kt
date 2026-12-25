package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextFieldColors
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.VisualTransformation

/**
 * Qué campos de una hoja tienen algo escrito por la persona. Con eso, [NxSheet] no se cierra por jalarla o tocar afuera sin querer, y
 * «Cancelar» pregunta antes de tirarlo. Lo que se llenó solo no cuenta, ni el campo que se vació al enviarse. Gemelo de `NxHojaEscrita.swift`.
 */
internal class NxHojaEscrita {
    private val campos = mutableStateMapOf<Any, Boolean>()
    val conAlgo: Boolean get() = campos.values.any { it }
    fun poner(campo: Any, escrito: Boolean) {
        if (escrito) campos[campo] = true else campos.remove(campo)
    }
}

internal val LocalNxHojaEscrita = compositionLocalOf<NxHojaEscrita?> { null }

/** El mismo [onChange], y además le dice a la hoja que aquí se escribió. */
@Composable
internal fun nxAlEscribir(valor: String, onChange: (String) -> Unit): (String) -> Unit {
    val hoja = LocalNxHojaEscrita.current ?: return onChange
    val campo = remember { Any() }
    var escribio by remember { mutableStateOf(false) }
    val conAlgo = escribio && valor.isNotBlank()
    LaunchedEffect(conAlgo) { hoja.poner(campo, conAlgo) }
    return { nuevo ->
        if (nuevo != valor) escribio = true
        onChange(nuevo)
    }
}

/** El campo de Material de siempre; dentro de una [NxSheet] protege lo escrito. Las pantallas importan este. */
@Composable
fun OutlinedTextField(
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    readOnly: Boolean = false,
    textStyle: TextStyle = LocalTextStyle.current,
    label: @Composable (() -> Unit)? = null,
    placeholder: @Composable (() -> Unit)? = null,
    leadingIcon: @Composable (() -> Unit)? = null,
    trailingIcon: @Composable (() -> Unit)? = null,
    prefix: @Composable (() -> Unit)? = null,
    suffix: @Composable (() -> Unit)? = null,
    supportingText: @Composable (() -> Unit)? = null,
    isError: Boolean = false,
    visualTransformation: VisualTransformation = VisualTransformation.None,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    keyboardActions: KeyboardActions = KeyboardActions.Default,
    singleLine: Boolean = false,
    maxLines: Int = if (singleLine) 1 else Int.MAX_VALUE,
    minLines: Int = 1,
    interactionSource: MutableInteractionSource? = null,
    shape: Shape = OutlinedTextFieldDefaults.shape,
    colors: TextFieldColors = OutlinedTextFieldDefaults.colors(),
) = androidx.compose.material3.OutlinedTextField(
    value = value,
    onValueChange = nxAlEscribir(value, onValueChange),
    modifier = modifier,
    enabled = enabled,
    readOnly = readOnly,
    textStyle = textStyle,
    label = label,
    placeholder = placeholder,
    leadingIcon = leadingIcon,
    trailingIcon = trailingIcon,
    prefix = prefix,
    suffix = suffix,
    supportingText = supportingText,
    isError = isError,
    visualTransformation = visualTransformation,
    keyboardOptions = keyboardOptions,
    keyboardActions = keyboardActions,
    singleLine = singleLine,
    maxLines = maxLines,
    minLines = minLines,
    interactionSource = interactionSource ?: remember { MutableInteractionSource() },
    shape = shape,
    colors = colors,
)

@Composable
internal fun NxPreguntaSalir(onSalir: () -> Unit, onSeguir: () -> Unit) {
    AlertDialog(
        onDismissRequest = onSeguir,
        title = { Text("¿Salir sin guardar?") },
        text = { Text("Se pierde lo que escribiste.") },
        confirmButton = {
            TextButton(modifier = Modifier.heightIn(min = NxMedidas.Tactil), onClick = onSalir) {
                Text("Salir", color = NxColors.DangerText, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(modifier = Modifier.heightIn(min = NxMedidas.Tactil), onClick = onSeguir) { Text("Seguir") }
        },
    )
}
