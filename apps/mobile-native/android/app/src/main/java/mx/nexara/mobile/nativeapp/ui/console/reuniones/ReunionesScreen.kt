package mx.nexara.mobile.nativeapp.ui.console.reuniones

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.AcuerdoDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDto
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.console.more.MoreCabecera
import mx.nexara.mobile.nativeapp.ui.console.more.MoreFab
import mx.nexara.mobile.nativeapp.ui.console.more.RellenoConFab
import mx.nexara.mobile.nativeapp.ui.console.more.MoreTarjeta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.fg

/**
 * Reuniones en el teléfono (Adam, 12-12-2026). Dos pestañas: las reuniones (próximas arriba, luego las pasadas) y
 * «Mis acuerdos», donde cada quien avanza lo que le tocó con un toque. Quien conduce juntas (dirección, coordinación,
 * RH, líder de diseño…) convoca con «Nueva reunión» y, desde la ficha, graba con el micrófono, pasa lista y manda la
 * minuta, igual que en la web. El permiso de verdad lo decide el servidor.
 */
@Composable
fun ReunionesScreen(
    vm: ReunionesViewModel = viewModel(),
    onOpenReunion: (Long) -> Unit = {},
    onNueva: (() -> Unit)? = null,
    /** Una reunión creada o cambiada en otra pantalla: se vuelve a leer la lista al regresar. */
    recargar: Boolean = false,
    onRecargaConsumida: () -> Unit = {},
) {
    val state by vm.state.collectAsState()
    var pestana by rememberSaveable { mutableIntStateOf(0) }
    LaunchedEffect(Unit) { vm.arrancar() }
    LaunchedEffect(recargar) {
        if (recargar) {
            vm.refrescar()
            onRecargaConsumida()
        }
    }
    val conFab = onNueva != null && vm.puedeConducir && pestana == 0

    val partes = remember(state.reuniones) { ReunionesRules.partir(state.reuniones.orEmpty(), NxReloj.hoyEn(java.time.ZoneId.of("America/Mexico_City"))) }
    val acuerdos = remember(state.acuerdos) { ReunionesRules.ordenarAcuerdos(state.acuerdos.orEmpty()) }
    val abiertos = acuerdos.count { it.estado == "PENDIENTE" || it.estado == "EN_PROCESO" }

    NxScreenScaffold(
        isRefreshing = state.refrescando,
        onRefresh = vm::refrescar,
        cabeceraFija = {
            NxTabs(
                options = ReunionesRules.Pestana.entries.map { it.etiqueta },
                selectedIndex = pestana,
                onSelect = { pestana = it },
                conteos = listOf(partes.proximas.size.takeIf { it > 0 }, abiertos.takeIf { it > 0 }),
            )
        },
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = if (conFab) RellenoConFab else 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            state.aviso?.let { aviso -> item(key = "aviso") { MoreAvisoDesactualizado(aviso, onCerrar = vm::descartarAviso) } }

            if (state.cargando && !state.hayDatos) {
                item(key = "esqueleto") { NxSkeletonList(itemCount = 4, itemHeight = 88.dp) }
            } else if (state.error != null && !state.hayDatos) {
                item(key = "error") {
                    NxEmptyState(title = state.error ?: "", subtitle = "", actionLabel = "Reintentar", onAction = vm::refrescar, icon = IconosModulo.Reuniones)
                }
            } else if (pestana == 0) {
                if (state.reuniones.isNullOrEmpty()) {
                    item(key = "vacio") {
                        NxEmptyState(
                            title = "Todavía no hay reuniones",
                            subtitle = if (vm.puedeConducir) "Convoca la primera: se puede grabar con el micrófono y sale la minuta." else "Aquí ves las reuniones a las que te convocan, su minuta y tus acuerdos.",
                            actionLabel = "Nueva reunión".takeIf { conFab },
                            onAction = { onNueva?.invoke(); Unit }.takeIf { conFab },
                            icon = IconosModulo.Reuniones,
                        )
                    }
                } else {
                    if (partes.proximas.isNotEmpty()) {
                        item(key = "cab-prox") { MoreCabecera(titulo = "Próximas", trailing = "${partes.proximas.size}") }
                        items(partes.proximas, key = { "p${it.id}" }) { r -> TarjetaReunion(r, onOpenReunion) }
                    }
                    if (partes.pasadas.isNotEmpty()) {
                        item(key = "cab-pas") { MoreCabecera(titulo = "Anteriores", trailing = "${partes.pasadas.size}") }
                        items(partes.pasadas, key = { "a${it.id}" }) { r -> TarjetaReunion(r, onOpenReunion) }
                    }
                }
            } else {
                if (acuerdos.isEmpty()) {
                    item(key = "vacio-ac") {
                        NxEmptyState(title = "No tienes acuerdos", subtitle = "Lo que te toque en una reunión aparece aquí.", icon = IconosModulo.Reuniones)
                    }
                } else {
                    item(key = "cab-ac") {
                        MoreCabecera(
                            titulo = "Lo que me toca",
                            subtitulo = if (state.vencidos > 0) "${state.vencidos} fuera de fecha" else null,
                            trailing = "$abiertos",
                        )
                    }
                    items(acuerdos, key = { "c${it.id}" }) { a ->
                        TarjetaAcuerdo(a, guardando = state.guardando == a.id, ocupado = state.guardando != null, onAvanzar = { vm.avanzar(a) }, onOpenReunion = onOpenReunion)
                    }
                }
            }
        }
        if (conFab) MoreFab(text = "Nueva reunión", onClick = { onNueva?.invoke() })
    }
}

private fun tonoEstado(estado: String?): NxTone = when (estado) {
    "PROGRAMADA" -> NxTone.Info
    "REALIZADA", "CUMPLIDO" -> NxTone.Success
    "EN_PROCESO" -> NxTone.Warning
    "CANCELADA", "CANCELADO" -> NxTone.Neutral
    else -> NxTone.Neutral
}

@Composable
private fun TarjetaReunion(r: ReunionDto, onOpen: (Long) -> Unit) {
    MoreTarjeta(onClick = r.id?.let { id -> { onOpen(id) } }) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
            Text(
                ReunionesRules.titulo(r),
                style = MaterialTheme.typography.titleSmall,
                color = NxColors.Slate,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            NxStatusChip(ReunionesRules.ESTADO[r.estado] ?: "—", tonoEstado(r.estado))
        }
        Text(ReunionesRules.cuando(r.fecha, r.horaInicio), style = MaterialTheme.typography.labelMedium, color = NxColors.Slate)
        ReunionesRules.resumen(r).takeIf { it.isNotBlank() }?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
internal fun TarjetaAcuerdo(
    a: AcuerdoDto,
    guardando: Boolean,
    ocupado: Boolean,
    onAvanzar: (() -> Unit)?,
    onOpenReunion: ((Long) -> Unit)? = null,
) {
    val vencido = a.vencido == true && a.estado != "CUMPLIDO" && a.estado != "CANCELADO"
    MoreTarjeta {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
            Text(
                a.descripcion?.trim().orEmpty().ifEmpty { "Acuerdo sin descripción" },
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Slate,
                maxLines = 4,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            NxStatusChip(ReunionesRules.ESTADO_ACUERDO[a.estado] ?: "—", if (vencido) NxTone.Danger else tonoEstado(a.estado))
        }
        Text(
            ReunionesRules.plazo(a),
            style = MaterialTheme.typography.labelMedium,
            color = if (vencido) NxTone.Danger.fg() else NxColors.Muted,
        )
        val reunion = a.meeting
        if (reunion?.titulo != null) {
            Text(
                "De: ${reunion.titulo} · ${ReunionesRules.cuando(reunion.fecha, null)}",
                style = MaterialTheme.typography.labelSmall,
                color = NxColors.Muted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        val siguiente = ReunionesRules.siguienteEstado(a)
        if (onAvanzar != null && siguiente != null) {
            Column {
                NxSecondaryButton(
                    text = siguiente.second,
                    onClick = onAvanzar,
                    enabled = !ocupado,
                    loading = guardando,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
        if (onOpenReunion != null && reunion?.id != null && siguiente == null) {
            // Sin botón de avance, el toque útil es ver la reunión de la que salió.
            NxSecondaryButton(text = "Ver la reunión", onClick = { onOpenReunion(reunion.id) }, modifier = Modifier.fillMaxWidth())
        }
    }
}
