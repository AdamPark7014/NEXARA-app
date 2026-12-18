package mx.nexara.mobile.nativeapp.ui.console.reuniones

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.ReunionDto
import mx.nexara.mobile.nativeapp.ui.common.PdfViewerScreen
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreCabecera
import mx.nexara.mobile.nativeapp.ui.console.more.MoreTarjeta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.fg

/** Una reunión: cuándo, quién estuvo (de la empresa y de fuera), la agenda, los acuerdos y su acta en PDF. */
@Composable
fun ReunionDetalleScreen(reunionId: Long, vm: ReunionDetalleViewModel = viewModel()) {
    val state by vm.state.collectAsState()
    LaunchedEffect(reunionId) { vm.cargar(reunionId) }

    state.acta?.let { archivo ->
        PdfViewerScreen(file = archivo, title = "Acta de la reunión", onClose = vm::cerrarActa)
        return
    }

    NxScreenScaffold {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            val r = state.reunion
            if (r == null) {
                item(key = "carga") {
                    if (state.cargando) {
                        NxSkeletonList(itemCount = 3, itemHeight = 96.dp)
                    } else {
                        NxEmptyState(title = state.error ?: "No se pudo abrir la reunión", subtitle = "", actionLabel = "Reintentar", onAction = vm::reintentar, icon = IconosModulo.Reuniones)
                    }
                }
                return@LazyColumn
            }
            val resumen = ReunionDto(tipo = r.tipo, titulo = r.titulo, estado = r.estado)
            item(key = "cabeza") {
                MoreTarjeta {
                    Text(ReunionesRules.titulo(resumen), style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
                    Text(ReunionesRules.cuando(r.fecha, r.horaInicio), style = MaterialTheme.typography.labelMedium, color = NxColors.Slate)
                    NxStatusChip(
                        ReunionesRules.ESTADO[r.estado] ?: "—",
                        when (r.estado) { "REALIZADA" -> NxTone.Success; "PROGRAMADA" -> NxTone.Info; else -> NxTone.Neutral },
                    )
                    Text("De qué es: ${ReunionesRules.deQueEsDetalle(r.deQueEs)}", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                    r.facilitador?.nombre?.let { Text("Conduce: $it", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) }
                }
            }
            if (r.videollamada == true && r.estado != "REALIZADA" && r.estado != "CANCELADA" && r.id != null) {
                item(key = "video") {
                    val ctx = androidx.compose.ui.platform.LocalContext.current
                    NxPrimaryButton(
                        text = "Entrar a la videollamada",
                        onClick = { ctx.startActivity(mx.nexara.mobile.nativeapp.llamadas.LlamadaActivity.reunion(ctx, r.id)) },
                        icon = androidx.compose.material.icons.Icons.Outlined.Videocam,
                    )
                }
            }
            if (r.estado == "REALIZADA") {
                item(key = "acta") {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    NxPrimaryButton(
                        text = "Ver el acta (PDF)",
                        onClick = vm::verActa,
                        loading = state.bajandoActa,
                        icon = Icons.Outlined.PictureAsPdf,
                    )
                    state.avisoActa?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxTone.Danger.fg()) }
                }
                }
            }
            r.agenda?.trim()?.takeIf { it.isNotEmpty() }?.let { agenda ->
                item(key = "agenda") {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    MoreCabecera(titulo = "Agenda")
                    MoreTarjeta { Text(agenda, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) }
                }
                }
            }
            val personas = r.asistentes.orEmpty().mapNotNull { a -> a.user?.nombre?.let { n -> if (a.asistio == false && r.estado == "REALIZADA") "$n (no asistió)" else n } }
            val externos = r.invitadosExternos.orEmpty().mapNotNull { i -> i.nombre?.let { n -> listOfNotNull(n, i.empresa?.takeIf { it.isNotBlank() }).joinToString(" · ") } }
            if (personas.isNotEmpty() || externos.isNotEmpty()) {
                item(key = "quienes") {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    MoreCabecera(titulo = "Participantes", trailing = "${personas.size + externos.size}")
                    MoreTarjeta {
                        personas.forEach { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) }
                        if (externos.isNotEmpty()) {
                            Text("Invitados de fuera", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
                            externos.forEach { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) }
                        }
                    }
                }
                }
            }
            val acuerdos = ReunionesRules.ordenarAcuerdos(r.acuerdos.orEmpty())
            if (acuerdos.isNotEmpty()) {
                item(key = "cab-acuerdos") { MoreCabecera(titulo = "Acuerdos", trailing = "${acuerdos.size}") }
                items(acuerdos, key = { "a${it.id}" }) { a ->
                    MoreTarjeta {
                        TarjetaAcuerdoCuerpo(a)
                    }
                }
            }
        }
    }
}

@Composable
private fun TarjetaAcuerdoCuerpo(a: mx.nexara.mobile.nativeapp.data.api.AcuerdoDto) {
    val vencido = a.vencido == true && a.estado != "CUMPLIDO" && a.estado != "CANCELADO"
    Text(a.descripcion?.trim().orEmpty().ifEmpty { "Acuerdo sin descripción" }, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
    Text(
        listOfNotNull(a.responsable?.nombre, ReunionesRules.ESTADO_ACUERDO[a.estado], ReunionesRules.plazo(a)).joinToString(" · "),
        style = MaterialTheme.typography.labelMedium,
        color = if (vencido) NxTone.Danger.fg() else NxColors.Muted,
    )
}
