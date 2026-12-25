package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.KpiExtraPorDecidirDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton

/** Todo el extra por decidir en una hoja: por persona, un día por renglón, con lo que se autoriza a la vista. */
@Composable
internal fun HojaHorasExtra(
    personas: List<HorasExtraRules.Persona>,
    state: HorasExtraUiState,
    onDecidir: (HorasExtraRules.Persona, KpiExtraPorDecidirDto, Int, Boolean) -> Unit,
    onAprobarTodo: (HorasExtraRules.Persona) -> Unit,
    onCerrar: () -> Unit,
) {
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Horas extra por aprobar",
        subtitulo = "Solo lo aprobado llega a la nómina",
        fraccionDeAlto = 0.88f,
    ) {
        state.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
        state.hecho?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.SuccessText) }
        if (personas.isEmpty()) {
            NxEmptyState(title = "Todo decidido", subtitle = "Si te equivocaste en alguno, «Corregir horas extra» lo regresa a pendiente en la tarjeta de la persona.")
        }
        personas.forEach { p ->
            NxGrupo(titulo = p.nombre, color = NxColors.Surface) {
                p.dias.forEachIndexed { i, d ->
                    if (i > 0) HorizontalDivider(color = NxColors.Border)
                    DiaPorDecidir(
                        d,
                        ocupado = state.ocupado == HorasExtraRules.clave(p.id, d.fecha),
                        habilitado = state.ocupado == null,
                        onDecidir = { min, aprobar -> onDecidir(p, d, min, aprobar) },
                    )
                }
            }
            if (p.dias.size > 1) {
                NxTextButton(
                    text = "Aprobar los ${p.dias.size} días como salieron",
                    onClick = { onAprobarTodo(p) },
                    modifier = Modifier.fillMaxWidth(),
                    enabled = state.ocupado == null,
                )
            }
        }
    }
}

@Composable
private fun DiaPorDecidir(d: KpiExtraPorDecidirDto, ocupado: Boolean, habilitado: Boolean, onDecidir: (Int, Boolean) -> Unit) {
    val calculado = d.minutos ?: 0
    var minutos by remember(d.fecha, calculado) { mutableIntStateOf(HorasExtraRules.porOmision(calculado)) }
    Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Column {
            Text(HorasExtraRules.dia(d.fecha), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
            Text(HorasExtraRules.detalle(d), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        }
        HorasExtraRules.aviso(calculado)?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Autorizar", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted, modifier = Modifier.weight(1f))
            NxSecondaryButton(
                text = "−",
                onClick = { minutos = HorasExtraRules.menos(minutos) },
                modifier = Modifier.widthIn(min = NxMedidas.Tactil).semantics { contentDescription = "15 minutos menos" },
                enabled = habilitado && HorasExtraRules.menos(minutos) < minutos,
            )
            Text(
                HorasExtraRules.horas(minutos),
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                color = NxColors.Slate,
                textAlign = TextAlign.Center,
                modifier = Modifier.widthIn(min = 88.dp),
            )
            NxSecondaryButton(
                text = "+",
                onClick = { minutos = HorasExtraRules.mas(minutos, calculado) },
                modifier = Modifier.widthIn(min = NxMedidas.Tactil).semantics { contentDescription = "15 minutos más" },
                enabled = habilitado && HorasExtraRules.mas(minutos, calculado) > minutos,
            )
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            NxSecondaryButton(text = "Rechazar", onClick = { onDecidir(calculado, false) }, modifier = Modifier.weight(1f), enabled = habilitado)
            NxPrimaryButton(text = "Aprobar", onClick = { onDecidir(minutos, true) }, modifier = Modifier.weight(1f), enabled = habilitado, loading = ocupado)
        }
    }
}
