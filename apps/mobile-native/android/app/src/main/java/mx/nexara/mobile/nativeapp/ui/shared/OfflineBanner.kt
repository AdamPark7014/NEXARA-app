package mx.nexara.mobile.nativeapp.ui.shared

import androidx.compose.foundation.background
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.CloudUpload
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.Alignment
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/** Un dato por renglón. Lo que el servidor negó va antes que lo que está por salir: eso no se arregla solo. */
internal fun lineasOfflineBanner(isOffline: Boolean, pendingMutations: Int, rechazadas: Int = 0, guardado: Boolean = false): List<String> = when {
    isOffline && pendingMutations > 0 ->
        listOf("Sin conexión", "$pendingMutations por enviar (con fotos)")
    isOffline ->
        listOf("Sin conexión", "Tus cambios y fotos se enviarán al volver la señal")
    rechazadas > 0 ->
        listOf(if (rechazadas == 1) "Un cambio no se pudo enviar" else "$rechazadas cambios no se pudieron enviar", "Siguen guardados en tu teléfono")
    guardado ->
        listOf(
            "El servidor no contesta",
            if (pendingMutations > 0) "Ves lo último guardado · $pendingMutations por enviar" else "Ves lo último guardado; puede haber cambiado",
        )
    pendingMutations > 0 ->
        listOf("Pendientes de enviar: $pendingMutations")
    else -> emptyList()
}

internal const val ACCION_REINTENTAR_OFFLINE = "Reintentar"
internal const val ACCION_REVISAR_OFFLINE = "Revisar"

/**
 * Reintentar solo con señal y algo en cola, como antes: sin red, `replay` no sale y el botón
 * no haría nada.
 */
internal fun ofreceReintentarOffline(isOffline: Boolean, pendingMutations: Int): Boolean =
    !isOffline && pendingMutations > 0

@Composable
fun OfflineBanner(
    isOffline: Boolean,
    pendingMutations: Int,
    onSyncNow: (() -> Unit)? = null,
    rechazadas: Int = 0,
    onRevisar: (() -> Unit)? = null,
    guardado: Boolean = false,
) {
    val lineas = lineasOfflineBanner(isOffline, pendingMutations, rechazadas, guardado)
    if (lineas.isEmpty()) return
    // Banda suave con ícono, no un bloque café de letras blancas: avisa sin gritar y se lee igual en claro y oscuro.
    // El primer renglón dice qué pasa (en el color del tono) y el segundo qué sigue (en gris de apoyo).
    val revisar = !isOffline && rechazadas > 0 && onRevisar != null
    val avisa = isOffline || revisar || guardado
    val fondo = if (avisa) NxColors.WarningSoft else NxColors.InfoSoft
    val tinta = if (avisa) NxColors.WarningText else NxColors.InfoText
    val icono = if (avisa) Icons.Outlined.CloudOff else Icons.Outlined.CloudUpload
    val sync = if (revisar) onRevisar else onSyncNow?.takeIf { ofreceReintentarOffline(isOffline, pendingMutations) }
    val accion = if (revisar) ACCION_REVISAR_OFFLINE else ACCION_REINTENTAR_OFFLINE
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(fondo)
            .statusBarsPadding()
            // Toda la banda es el botón, como antes: el área táctil no se encoge al renglón «Reintentar».
            .then(
                if (sync != null) {
                    Modifier.clickable(role = Role.Button, onClickLabel = accion) { sync() }
                } else {
                    Modifier
                },
            ),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Icon(icono, contentDescription = null, tint = tinta, modifier = Modifier.size(20.dp))
            Column(Modifier.weight(1f)) {
                lineas.forEachIndexed { i, linea ->
                    Text(
                        text = linea,
                        color = if (i == 0) tinta else NxColors.Fg2,
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = if (i == 0) FontWeight.SemiBold else FontWeight.Normal,
                    )
                }
            }
            if (sync != null) {
                Text(
                    text = accion,
                    color = tinta,
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
        HorizontalDivider(color = tinta.copy(alpha = 0.18f), thickness = 0.5.dp)
    }
}
