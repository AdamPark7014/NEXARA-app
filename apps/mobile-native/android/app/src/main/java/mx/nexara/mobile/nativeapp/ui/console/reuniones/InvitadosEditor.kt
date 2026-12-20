package mx.nexara.mobile.nativeapp.ui.console.reuniones

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton

/**
 * Invitados de fuera (Arturo de Arta Producciones, alguien del IPADE): nombre, empresa, puesto y correo. No tienen
 * cuenta; salen en los asistentes y en la minuta. Se usa al convocar y desde la reunión. Misma regla que la web
 * (`InvitadosExternos.tsx`) y el API (`normalizarInvitados`): el nombre es obligatorio y el correo, si se pone,
 * tiene que ser válido.
 */
@Composable
internal fun InvitadosEditor(
    lista: List<ConvocarRules.InvitadoEditable>,
    onCambio: (List<ConvocarRules.InvitadoEditable>) -> Unit,
    mostrarErrores: Boolean,
    modifier: Modifier = Modifier,
) {
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        lista.forEachIndexed { i, inv ->
            val error = if (mostrarErrores && !inv.vacio) ConvocarRules.errorDeInvitado(inv) else null
            NxCard(contentPadding = androidx.compose.foundation.layout.PaddingValues(12.dp)) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Invitado ${i + 1}", style = MaterialTheme.typography.labelLarge, color = NxColors.Muted, modifier = Modifier.weight(1f))
                        IconButton(
                            onClick = { onCambio(lista.filterIndexed { j, _ -> j != i }) },
                            modifier = Modifier.heightIn(min = NxMedidas.Tactil),
                        ) { Icon(Icons.Outlined.Delete, contentDescription = "Quitar al invitado ${i + 1}", tint = NxColors.Muted) }
                    }
                    NxFormTextField(
                        value = inv.nombre,
                        onValueChange = { onCambio(lista.replace(i, inv.copy(nombre = it.take(120)))) },
                        label = "Nombre",
                        error = if (error != null && inv.nombre.isBlank()) error else null,
                    )
                    NxFormTextField(value = inv.empresa, onValueChange = { onCambio(lista.replace(i, inv.copy(empresa = it.take(120)))) }, label = "Empresa (opcional)")
                    NxFormTextField(value = inv.puesto, onValueChange = { onCambio(lista.replace(i, inv.copy(puesto = it.take(80)))) }, label = "Puesto (opcional)")
                    NxFormTextField(
                        value = inv.correo,
                        onValueChange = { onCambio(lista.replace(i, inv.copy(correo = it.take(160)))) },
                        label = "Correo (opcional)",
                        keyboardType = KeyboardType.Email,
                        imeAction = ImeAction.Done,
                        error = if (error != null && inv.nombre.isNotBlank()) error else null,
                    )
                }
            }
        }
        if (lista.size < ConvocarRules.MAX_INVITADOS) {
            NxTextButton(
                text = if (lista.isEmpty()) "Agregar invitado de fuera" else "Agregar otro invitado",
                onClick = { onCambio(lista + ConvocarRules.InvitadoEditable()) },
                icon = Icons.Default.Add,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

private fun <T> List<T>.replace(i: Int, nuevo: T): List<T> = mapIndexed { j, v -> if (j == i) nuevo else v }
