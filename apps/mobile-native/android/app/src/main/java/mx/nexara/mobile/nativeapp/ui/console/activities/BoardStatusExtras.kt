package mx.nexara.mobile.nativeapp.ui.console.activities

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * Debajo del estado de una persona en la pizarra: con qué atraso terminó su
 * última actividad (si está libre) y los avisos de evidencia en espera o en
 * corrección. Espejo de PersonCard en apps/web/app/(panels)/erp/pizarra/page.tsx.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun BoardStatusExtras(user: TeamBoardUserDto, centered: Boolean) {
    val fin = user.lastFinished
    val enCorreccion = user.enCorreccion ?: 0
    val enEspera = user.enEsperaAprobacion ?: 0
    if ((user.status != "libre" || fin == null) && enCorreccion <= 0 && enEspera <= 0) return

    Column(
        modifier = Modifier.padding(top = 8.dp),
        horizontalAlignment = if (centered) Alignment.CenterHorizontally else Alignment.Start,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (user.status == "libre" && fin != null) {
            val tarde = (fin.lateMinutes ?: 0.0) > 0
            Text(
                CoreActivityRules.boardTerminoTexto(fin.finishedAt, fin.lateMinutes),
                style = MaterialTheme.typography.labelMedium,
                color = if (tarde) NxColors.DangerText else NxColors.SuccessText,
                textAlign = if (centered) TextAlign.Center else TextAlign.Start,
            )
        }
        if (enCorreccion > 0 || enEspera > 0) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp, if (centered) Alignment.CenterHorizontally else Alignment.Start),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (enCorreccion > 0) NxStatusChip("Corrigiendo evidencia", NxTone.Warning)
                if (enEspera > 0) NxStatusChip(CoreActivityRules.boardEnEsperaTexto(enEspera), NxTone.Info)
            }
        }
    }
}
