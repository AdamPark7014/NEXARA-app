package mx.nexara.mobile.nativeapp.ui.console.ventas

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.ClienteReconocidoDto
import mx.nexara.mobile.nativeapp.data.api.ProspectoDto
import mx.nexara.mobile.nativeapp.ui.console.more.MoreTarjeta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxModalSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * La tarjeta de un prospecto, la misma en Ventas y en Operativo: quién es, su estado, de dónde llegó, lo que escribió
 * y quién lo lleva. Las acciones van debajo, en [acciones], porque cambian según el módulo.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TarjetaProspecto(
    p: ProspectoDto,
    conEstado: Boolean,
    acciones: @Composable () -> Unit,
) {
    MoreTarjeta {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Top) {
            Text(
                VentasRules.quienEs(p),
                style = MaterialTheme.typography.titleSmall,
                color = NxColors.Slate,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            if (conEstado) NxStatusChip(VentasRules.etiquetaEstado(p.estado), VentasRules.tonoEstado(p.estado))
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            if (p.yaEsCliente.orEmpty().isNotEmpty()) NxStatusChip("Ya es cliente", NxTone.Success)
            else if (!conEstado) NxStatusChip("Cliente nuevo", NxTone.Neutral)
        }
        Text(
            VentasRules.lineaDeDatos(p),
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Muted,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        p.mensaje?.trim()?.ifEmpty { null }?.let {
            Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate, maxLines = 4, overflow = TextOverflow.Ellipsis)
        }
        acciones()
    }
}

/** «Lo lleva Iván» en gris, bajo la tarjeta. */
@Composable
fun LineaSecundaria(texto: String) {
    Text(texto, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
}

/**
 * Mandar a un cliente que ya existe (punto 5.4): abre un proyecto o levanta un ticket de servicio con lo que escribió.
 * El título parte de la primera frase de su mensaje.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HojaMandarProspecto(
    prospecto: ProspectoDto,
    cliente: ClienteReconocidoDto,
    guardando: Boolean,
    error: String?,
    onMandar: (String) -> Unit,
    onCerrar: () -> Unit,
) {
    val aProyecto = cliente.vertiente == "proyecto"
    var titulo by rememberSaveable(prospecto.id) { mutableStateOf(VentasRules.tituloSugerido(prospecto.mensaje)) }
    NxModalSheet(onDismissRequest = { if (!guardando) onCerrar() }) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text(
                if (aProyecto) "Proyecto para ${cliente.nombre.orEmpty()}" else "Ticket de servicio para ${cliente.nombre.orEmpty()}",
                style = MaterialTheme.typography.titleLarge,
                color = NxColors.Slate,
            )
            Text(
                "${VentasRules.quienEs(prospecto)} ya es cliente (${VentasRules.razonEnPalabras(cliente.por)}): no hace falta tratarlo como prospecto nuevo.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Muted,
            )
            NxFormTextField(
                value = titulo,
                onValueChange = { titulo = it.take(200) },
                label = if (aProyecto) "Nombre del proyecto" else "Qué pide",
                error = error,
                imeAction = ImeAction.Done,
                onImeAction = { onMandar(titulo) },
            )
            Text(
                if (aProyecto) "Queda planeado y a tu nombre; lo completas en su ficha." else "Queda abierto en los tickets de este cliente.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
            NxGrupo(titulo = "Lo que dejó") {
                NxFila(principal = prospecto.mensaje?.trim()?.ifEmpty { null } ?: "No dejó mensaje.", secundario = "Lo que escribió", negrita = false)
                NxFila(principal = prospecto.correo?.trim()?.ifEmpty { null } ?: "Sin correo", secundario = "Correo", negrita = false)
                NxFila(principal = prospecto.telefono?.trim()?.ifEmpty { null } ?: "Sin teléfono", secundario = "Teléfono", separador = false, negrita = false)
            }
            NxPrimaryButton(
                text = if (aProyecto) "Abrir proyecto" else "Levantar ticket",
                loading = guardando,
                enabled = !guardando && titulo.isNotBlank(),
                onClick = { onMandar(titulo) },
            )
            NxSecondaryButton(text = "Cancelar", onClick = onCerrar, enabled = !guardando, modifier = Modifier.fillMaxWidth())
        }
    }
}
