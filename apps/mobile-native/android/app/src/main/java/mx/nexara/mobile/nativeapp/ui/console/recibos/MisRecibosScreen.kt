package mx.nexara.mobile.nativeapp.ui.console.recibos

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ReceiptLong
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.ReciboNominaDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlert
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlertBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * «Mis recibos de nómina»: los recibos de la persona, los que esperan su firma primero. Se llega desde Perfil (con el contador de
 * pendientes) o desde el aviso. Estados: cargando (esqueleto), vacío, error con reintento (sin señal o servidor), sin permiso, y
 * un aviso si un refresco falla con la lista ya a la vista. No hay copia sin conexión a propósito: un recibo y su firma tienen
 * que ser lo que dice el servidor ahora.
 */
@Composable
fun MisRecibosScreen(onAbrir: (Long) -> Unit) {
    val vm: RecibosNominaListaViewModel = viewModel()
    val ui by vm.state.collectAsState()
    LaunchedEffect(Unit) { vm.arrancar() }

    NxScreenScaffold(isRefreshing = ui.refrescando, onRefresh = vm::cargar) {
        when {
            ui.cargando && !ui.cargado -> Column(Modifier.padding(16.dp)) { NxSkeletonList(itemCount = 5, itemHeight = 72.dp) }
            ui.error != null && !ui.cargado -> {
                if (ui.sinPermiso) {
                    NxEmptyState(
                        title = "Sin permiso",
                        subtitle = "Tu cuenta no puede ver recibos de nómina. Si crees que es un error, avísale a RH.",
                        icon = Icons.Outlined.Lock,
                    )
                } else {
                    Column(Modifier.padding(16.dp)) { NxErrorBlock(ui.error.orEmpty(), onRetry = vm::cargar) }
                }
            }
            ui.items.isEmpty() -> NxEmptyState(
                title = "Aún no tienes recibos",
                subtitle = "Cuando te paguen la nómina de una semana, aquí aparece tu recibo para que lo revises y lo firmes.",
                icon = Icons.AutoMirrored.Outlined.ReceiptLong,
            )
            else -> LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
            ) {
                ui.avisoRefresco?.let { msg ->
                    item(key = "refresco") {
                        NxAlertBanner(
                            NxAlert(
                                id = "recibos-refresco",
                                title = "No se pudo actualizar",
                                subtitle = "$msg Abajo sigue lo último que se pudo leer.",
                                tone = NxTone.Warning,
                                actionLabel = "Reintentar",
                                onAction = vm::cargar,
                            ),
                        )
                    }
                }
                if (ui.pendientes > 0) {
                    item(key = "pendientes") { AvisoPorFirmar(ui.pendientes) }
                }
                val (porFirmar, resto) = ui.items.partition { it.estado == RecibosNominaRules.PENDIENTE_FIRMA }
                if (porFirmar.isNotEmpty()) {
                    item(key = "por-firmar") { GrupoDeRecibos("Por firmar", porFirmar, onAbrir) }
                }
                if (resto.isNotEmpty()) {
                    item(key = "anteriores") { GrupoDeRecibos(if (porFirmar.isEmpty()) "Mis recibos" else "Anteriores", resto, onAbrir) }
                }
            }
        }
    }
}

@Composable
private fun AvisoPorFirmar(pendientes: Int) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            if (pendientes == 1) "Tienes 1 recibo por firmar" else "Tienes $pendientes recibos por firmar",
            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
            color = NxColors.WarningText,
        )
    }
}

@Composable
private fun GrupoDeRecibos(titulo: String, recibos: List<ReciboNominaDto>, onAbrir: (Long) -> Unit) {
    NxGrupo(titulo = titulo) {
        recibos.forEachIndexed { i, r ->
            NxFila(
                principal = "Semana del ${RecibosNominaRules.semanaCorta(r.semana)}",
                secundario = listOfNotNull(r.folio?.takeIf { it.isNotBlank() }, r.emitidoAt?.let { "Emitido ${NxFormat.date(it)}" }).joinToString(" · "),
                fin = {
                    Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        NxDineroText(
                            NxFormat.money(r.total, r.moneda),
                            style = MaterialTheme.typography.titleSmall,
                            color = NxColors.Slate,
                        )
                        NxStatusChip(RecibosNominaRules.etiquetaEstado(r.estado), RecibosNominaRules.tonoEstado(r.estado).aNx())
                    }
                },
                onClick = r.id?.let { id -> { onAbrir(id) } },
                separador = i < recibos.lastIndex,
                maxLineasSecundario = 1,
            )
        }
    }
}
