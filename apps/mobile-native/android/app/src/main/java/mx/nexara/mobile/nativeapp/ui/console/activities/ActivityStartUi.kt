package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.background
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTinta
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton

/**
 * «Iniciar actividad» en el detalle (ahí cae el push de «actividad nueva»).
 *
 * Regla del dueño (18-09): quien recibe una actividad no la acepta ni la rechaza,
 * únicamente la inicia. Hay una sola acción, que marca la hora real de inicio; si
 * no puede hacerla, lo habla con su jefe, que es quien la reasigna. Quién lo ve lo
 * decide [ActivitySemaforo.puedeIniciar].
 */
@Composable
fun IniciarActividadBanner(
    onIniciar: () -> Unit,
    guardando: Boolean,
    modifier: Modifier = Modifier,
    error: String? = null,
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(nxTinta(CoreActivityRules.AZUL).copy(alpha = 0.07f))
            .border(1.dp, nxTinta(CoreActivityRules.AZUL).copy(alpha = 0.3f), RoundedCornerShape(16.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            "Te asignaron esta actividad",
            fontSize = 13.sp,
            fontWeight = FontWeight.Bold,
            color = NxColors.Slate,
        )
        Text(
            "Iníciala cuando empieces: queda registrada tu hora real de inicio. " +
                "Si no puedes hacerla, habla con tu jefe para que la reasigne.",
            fontSize = 13.sp,
            color = NxColors.Muted,
        )
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 13.sp, color = nxTinta(CoreActivityRules.ROJO)) }
        NxPrimaryButton(
            text = if (guardando) "Iniciando…" else ActivitySemaforo.ACCION_INICIAR,
            onClick = onIniciar,
            enabled = !guardando,
            modifier = Modifier,
        )
    }
}
