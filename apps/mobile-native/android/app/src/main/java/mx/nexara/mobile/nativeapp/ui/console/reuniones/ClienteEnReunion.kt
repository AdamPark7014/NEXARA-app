package mx.nexara.mobile.nativeapp.ui.console.reuniones

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.ClienteInvitableDto
import mx.nexara.mobile.nativeapp.data.api.ResumenClienteDto
import mx.nexara.mobile.nativeapp.llamadas.LlamadaTextos
import mx.nexara.mobile.nativeapp.llamadas.ResumenClienteRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet

/**
 * «Invitar cliente» a la reunión (como en la web): solo salen los clientes que quien mira puede invitar, siempre por su
 * cuenta principal. Al invitarlo la reunión se vuelve videollamada y le llega el enlace a su portal y a su correo.
 */
@Composable
internal fun HojaInvitarCliente(
    clientes: List<ClienteInvitableDto>,
    enviando: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onInvitar: (Long) -> Unit,
    elegidoInicial: Long? = null,
) {
    var buscar by rememberSaveable { mutableStateOf("") }
    var elegido by rememberSaveable { mutableStateOf(elegidoInicial) }
    val lista = remember(clientes, buscar) { LlamadaTextos.filtrarClientes(clientes, buscar).take(MAX_CLIENTES) }
    val cliente = clientes.firstOrNull { it.clienteId == elegido }
    NxSheet(
        onDismiss = onDismiss,
        titulo = "Invitar cliente",
        subtitulo = "Se invita a su cuenta principal. Entra sin sala de espera desde su portal.",
        fraccionDeAlto = 0.85f,
        etiquetaAccion = cliente?.let { "Invitar a ${it.nombre.orEmpty()}" } ?: "Elige al cliente",
        onAccion = { cliente?.let { onInvitar(it.clienteId) } },
        accionHabilitada = cliente != null && !enviando,
        accionCargando = enviando,
    ) {
        NxSearchField(value = buscar, onValueChange = { buscar = it }, placeholder = "Buscar cliente")
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
        if (lista.isEmpty()) {
            Text("Ningún cliente tuyo con ese nombre.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted, modifier = Modifier.padding(vertical = 16.dp))
        }
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            lista.forEach { c ->
                val esEl = c.clienteId == elegido
                Row(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = 56.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(if (esEl) NxColors.InfoSoft else Color.Transparent)
                        .selectable(selected = esEl, enabled = !enviando, role = Role.RadioButton) { elegido = c.clienteId }
                        .padding(horizontal = 8.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    NxAvatar(nombre = c.nombre, lado = 40.dp)
                    Column(Modifier.weight(1f)) {
                        Text(c.nombre.orEmpty(), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(
                            listOfNotNull(c.contacto?.takeIf { it.isNotBlank() }, LlamadaTextos.comoLlegaInvitacion(c)).joinToString(" · "),
                            style = MaterialTheme.typography.bodySmall,
                            color = NxColors.Muted,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    if (esEl) Icon(Icons.Filled.Check, contentDescription = null, tint = NxColors.Brand, modifier = Modifier.size(22.dp))
                }
            }
        }
    }
}

/** En la reunión de una llamada de cliente: el resumen corto que se le manda a su sala, o que ya se le mandó. */
@Composable
internal fun ResumenClienteBloque(v: ResumenClienteDto, carril: String?, onRevisar: () -> Unit) {
    NxCard {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Resumen para el cliente", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
            val mandado = ResumenClienteRules.yaSeMando(v.enviadoAt, carril)
            if (mandado != null) {
                Text(mandado, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
                return@Column
            }
            Text(ResumenClienteRules.explicacion(v.minuta), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            v.borrador?.trim()?.takeIf { it.isNotEmpty() }?.let {
                Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2, maxLines = 4, overflow = TextOverflow.Ellipsis)
            }
            NxPrimaryButton(text = "Revisar y mandar", onClick = onRevisar)
        }
    }
}

/** Revisar, corregir y mandar. Si el guardia ve algo delicado, avisa y pide confirmar antes de que le llegue al cliente. */
@Composable
internal fun HojaResumenCliente(
    v: ResumenClienteDto,
    guardia: String?,
    enviando: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onCorregir: () -> Unit,
    onMandar: (String, Boolean) -> Unit,
) {
    var texto by rememberSaveable(v.llamadaId) { mutableStateOf(v.borrador.orEmpty()) }
    NxSheet(
        onDismiss = onDismiss,
        titulo = "Resumen para el cliente",
        subtitulo = ResumenClienteRules.explicacion(v.minuta),
        fraccionDeAlto = 0.9f,
        etiquetaAccion = if (guardia == null) "Mandar al cliente" else null,
        onAccion = if (guardia == null) ({ onMandar(texto, false) }) else null,
        accionHabilitada = ResumenClienteRules.sePuedeMandar(texto) && !enviando,
        accionCargando = enviando,
        etiquetaCancelar = "Cancelar",
    ) {
        // El aviso va arriba del texto: con el teclado abierto o un resumen largo, abajo no se vería.
        guardia?.let {
            NxCard(color = NxColors.WarningSoft, borderColor = NxColors.Warning.copy(alpha = 0.35f)) {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        NxSecondaryButton(text = "Corregirlo", onClick = onCorregir, enabled = !enviando, modifier = Modifier.weight(1f))
                        NxPrimaryButton(text = "Mandarlo así", onClick = { onMandar(texto, true) }, loading = enviando, enabled = !enviando, modifier = Modifier.weight(1f))
                    }
                }
            }
        }
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
        NxFormTextField(
            value = texto,
            onValueChange = { texto = it.take(ResumenClienteRules.MAXIMO) },
            label = "Lo que va a leer el cliente",
            singleLine = false,
            minLines = 10,
            readOnly = enviando,
        )
    }
}

private const val MAX_CLIENTES = 30
