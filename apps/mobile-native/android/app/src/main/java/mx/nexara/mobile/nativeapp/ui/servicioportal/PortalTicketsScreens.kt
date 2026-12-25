package mx.nexara.mobile.nativeapp.ui.servicioportal

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.resolveProtectedUploadUrl
import mx.nexara.mobile.nativeapp.ui.common.NxAsyncImage
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalTicketDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxInfoNote
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip

/** Aviso verde de arriba («Listo. Tu folio es…»): se toca para quitarlo. */
@Composable
internal fun PortalAviso(texto: String?, quitar: () -> Unit) {
    if (texto == null) return
    Box(Modifier.fillMaxWidth().clickable(onClick = quitar).testTag("portal-aviso")) { NxInfoNote(texto) }
}

@Composable
internal fun PortalTicketsScreen(
    state: ServicioPortalUiState,
    vm: PortalAcciones,
    abrir: (Long) -> Unit,
    nuevo: () -> Unit,
) {
    val filas = state.tickets
    LazyColumn(
        modifier = Modifier.fillMaxSize().testTag("portal-tickets"),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(NxMedidas.MargenLateral),
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
    ) {
        item { PortalAviso(state.aviso) { vm.avisar(null) } }
        item {
            NxPrimaryButton(text = "Levantar ticket", icon = Icons.Filled.Add, onClick = nuevo, modifier = Modifier.fillMaxWidth().testTag("portal-levantar"))
        }
        item {
            NxSegmented(
                options = listOf("Abiertos", "Cerrados"),
                selectedIndex = if (state.verCerrados) 1 else 0,
                onSelect = { vm.cambiarVista(it == 1) },
            )
        }
        if (!state.verCerrados) {
            ServicioPortalRules.avisoPorRevisar(ServicioPortalRules.porRevisar(filas.orEmpty()))?.let { a ->
                item { NxStatusChip(a, mx.nexara.mobile.nativeapp.ui.enterprise.NxTone.Warning) }
            }
        }
        when {
            filas == null && state.errorTickets != null -> item { NxErrorState(state.errorTickets, onRetry = { vm.cargarTickets() }) }
            filas == null -> item { NxSkeletonList(itemCount = 4) }
            filas.isEmpty() -> item {
                NxEmptyState(
                    title = if (state.verCerrados) "Aún no hay tickets cerrados" else "No tienes tickets abiertos",
                    subtitle = "Si algo falla, levanta un ticket y te asignamos un técnico.",
                )
            }
            else -> item {
                state.errorTickets?.let { Text(it, color = NxColors.DangerText, style = MaterialTheme.typography.bodyMedium) }
                NxGrupo {
                    filas.forEachIndexed { i, f ->
                        NxFila(
                            principal = f.titulo?.ifBlank { null } ?: "Sin título",
                            secundario = listOfNotNull(
                                ServicioPortalRules.estado(f.estado),
                                listOfNotNull(
                                    f.folio,
                                    if (!state.esSucursal) ServicioPortalRules.sucursalCorta(f.sucursal) else null,
                                    f.creado?.let { NxFormat.dateTime(it) },
                                ).joinToString(" · "),
                            ).joinToString("\n"),
                            separador = i < filas.lastIndex,
                            onClick = { abrir(f.id) },
                            modifier = Modifier.testTag("portal-ticket-${f.id}"),
                        )
                    }
                }
            }
        }
    }
}

@Composable
@OptIn(ExperimentalMaterial3Api::class)
internal fun PortalNuevoScreen(state: ServicioPortalUiState, vm: PortalAcciones, alCrear: (Long) -> Unit) {
    val sucursales = state.yo?.sucursales.orEmpty()
    val pide = ServicioPortalRules.pideSucursal(state.esSucursal, sucursales)
    var sucursalId by rememberSaveable { mutableStateOf<Long?>(null) }
    var titulo by rememberSaveable { mutableStateOf("") }
    var detalle by rememberSaveable { mutableStateOf("") }
    var quien by rememberSaveable { mutableStateOf("") }
    var abierto by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(Unit) { vm.avisar(null) }

    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(NxMedidas.MargenLateral).testTag("portal-nuevo"),
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
    ) {
        if (pide) {
            val elegida = sucursales.firstOrNull { it.id == sucursalId }
            ExposedDropdownMenuBox(expanded = abierto, onExpandedChange = { abierto = it }) {
                OutlinedTextField(
                    value = elegida?.let { ServicioPortalRules.sucursalLarga(it) } ?: "",
                    onValueChange = {},
                    readOnly = true,
                    label = { Text("Sucursal") },
                    placeholder = { Text("Elige la sucursal") },
                    trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = abierto) },
                    modifier = Modifier.fillMaxWidth().menuAnchor(MenuAnchorType.PrimaryNotEditable).testTag("portal-sucursal"),
                )
                ExposedDropdownMenu(expanded = abierto, onDismissRequest = { abierto = false }) {
                    sucursales.forEach { s ->
                        DropdownMenuItem(text = { Text(ServicioPortalRules.sucursalLarga(s)) }, onClick = {
                            sucursalId = s.id
                            abierto = false
                        })
                    }
                }
            }
        }
        OutlinedTextField(
            value = titulo,
            onValueChange = { titulo = it.take(ServicioPortalRules.TITULO_MAX) },
            label = { Text("¿Qué falla?") },
            placeholder = { Text("La caja 2 no enciende") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth().testTag("portal-titulo"),
        )
        OutlinedTextField(
            value = detalle,
            onValueChange = { detalle = it.take(ServicioPortalRules.DETALLE_MAX) },
            label = { Text("Detalles (opcional)") },
            placeholder = { Text("Desde cuándo, qué se ve, si afecta la venta…") },
            minLines = 4,
            modifier = Modifier.fillMaxWidth(),
        )
        OutlinedTextField(
            value = quien,
            onValueChange = { quien = it.take(ServicioPortalRules.QUIEN_MAX) },
            label = { Text("Tu nombre (opcional)") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        state.errorAccion?.let { Text(it, modifier = Modifier.nxSeVe(it), color = NxColors.DangerText, style = MaterialTheme.typography.bodyMedium) }
        NxPrimaryButton(
            text = "Levantar ticket",
            loading = state.ocupado,
            enabled = ServicioPortalRules.puedeLevantar(titulo, pide, sucursalId),
            onClick = { vm.levantar(titulo, detalle, quien, if (pide) sucursalId else null, alCrear) },
            modifier = Modifier.fillMaxWidth().testTag("portal-enviar-ticket"),
        )
    }
}

@Composable
internal fun PortalTicketScreen(id: Long, state: ServicioPortalUiState, vm: PortalAcciones) {
    LaunchedEffect(id) { vm.abrirTicket(id) }
    val t = state.ticket?.takeIf { it.id == id }
    if (t == null) {
        if (state.errorTicket != null) NxErrorState(state.errorTicket, onRetry = { vm.abrirTicket(id) }) else NxSkeletonList(itemCount = 4, modifier = Modifier.padding(NxMedidas.MargenLateral))
        return
    }
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(NxMedidas.MargenLateral).testTag("portal-ficha"),
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
    ) {
        PortalAviso(state.aviso) { vm.avisar(null) }
        Text(
            listOfNotNull(t.folio, ServicioPortalRules.sucursalCorta(t.sucursal), ServicioPortalRules.categoria(t.categoria), ServicioPortalRules.prioridad(t.prioridad)).joinToString(" · "),
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Muted,
        )
        Text(t.titulo ?: "Sin título", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold, color = NxColors.Slate)
        NxStatusChip(ServicioPortalRules.estado(t.estado), ServicioPortalRules.tono(t.estado))
        t.descripcion?.ifBlank { null }?.let { Text(it, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate) }
        t.atiende?.nombre?.ifBlank { null }?.let { Text("Lo atiende $it.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted) }
        state.errorAccion?.let { Text(it, modifier = Modifier.nxSeVe(it), color = NxColors.DangerText, style = MaterialTheme.typography.bodyMedium) }

        if (t.estado == "RESUELTO") VistoBueno(t, state, vm)
        else t.resolucion?.ifBlank { null }?.let { r ->
            NxGrupo(titulo = "Qué se hizo", pie = t.calificacion?.let { "Tu calificación: ${"★".repeat(it.coerceIn(1, 5))}" }) {
                Text(r, Modifier.padding(16.dp), style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
            }
        }

        val fotos = t.evidencias.orEmpty().filter { !it.url.isNullOrBlank() }
        if (fotos.isNotEmpty()) {
            Text("Fotos", style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(fotos, key = { it.id ?: it.url.hashCode().toLong() }) { f ->
                    val etiqueta = if (f.momento == "ANTES") "Antes" else "Después"
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        NxAsyncImage(
                            model = resolveProtectedUploadUrl(f.url),
                            contentDescription = "Foto de ${etiqueta.lowercase()}",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.size(120.dp).clip(RoundedCornerShape(12.dp)),
                        )
                        Text(etiqueta, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
                    }
                }
            }
        }

        val seguimiento = ServicioPortalRules.seguimiento(t.eventos)
        if (seguimiento.isNotEmpty()) {
            NxGrupo(titulo = "Seguimiento") {
                seguimiento.forEachIndexed { i, e ->
                    NxFila(
                        principal = ServicioPortalRules.evento(e.tipo),
                        secundario = listOfNotNull(e.fecha?.let { NxFormat.dateTime(it) }, ServicioPortalRules.detalleVisible(e)).joinToString("\n"),
                        separador = i < seguimiento.lastIndex,
                        negrita = false,
                        maxLineasSecundario = 4,
                    )
                }
            }
        }
    }
}

@Composable
private fun VistoBueno(t: ServicioPortalTicketDto, state: ServicioPortalUiState, vm: PortalAcciones) {
    var estrellas by rememberSaveable(t.id) { mutableIntStateOf(5) }
    var comentario by rememberSaveable(t.id) { mutableStateOf("") }
    var regresar by rememberSaveable(t.id) { mutableStateOf(false) }
    NxGrupo(titulo = "¿Quedó bien?", modifier = Modifier.testTag("portal-visto-bueno")) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            t.resolucion?.ifBlank { null }?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) }
            if (regresar) {
                OutlinedTextField(
                    value = comentario,
                    onValueChange = { comentario = it.take(ServicioPortalRules.COMENTARIO_MAX) },
                    label = { Text("¿Qué sigue mal?") },
                    minLines = 3,
                    modifier = Modifier.fillMaxWidth().testTag("portal-que-sigue-mal"),
                )
                NxPrimaryButton(
                    text = "Regresar al técnico",
                    loading = state.ocupado,
                    enabled = comentario.isNotBlank(),
                    containerColor = NxColors.Danger,
                    onClick = { vm.responder(t.id, conforme = false, estrellas = estrellas, comentario = comentario) { regresar = false; comentario = "" } },
                )
                NxSecondaryButton(text = "Atrás", enabled = !state.ocupado, onClick = { regresar = false }, modifier = Modifier.fillMaxWidth())
            } else {
                Row(horizontalArrangement = Arrangement.Center, modifier = Modifier.fillMaxWidth()) {
                    (1..5).forEach { n ->
                        IconButton(onClick = { estrellas = n }, modifier = Modifier.semantics { contentDescription = "$n de 5" }) {
                            Icon(
                                if (n <= estrellas) Icons.Filled.Star else Icons.Outlined.StarOutline,
                                contentDescription = null,
                                tint = if (n <= estrellas) NxColors.Warning else NxColors.Muted,
                                modifier = Modifier.size(32.dp),
                            )
                        }
                    }
                }
                OutlinedTextField(
                    value = comentario,
                    onValueChange = { comentario = it.take(ServicioPortalRules.COMENTARIO_MAX) },
                    label = { Text("Comentario (opcional)") },
                    modifier = Modifier.fillMaxWidth(),
                )
                NxPrimaryButton(
                    text = "Sí, dar visto bueno",
                    loading = state.ocupado,
                    onClick = { vm.responder(t.id, conforme = true, estrellas = estrellas, comentario = comentario) { comentario = "" } },
                    modifier = Modifier.fillMaxWidth().testTag("portal-conforme"),
                )
                NxSecondaryButton(text = "No, sigue fallando", enabled = !state.ocupado, onClick = { regresar = true }, modifier = Modifier.fillMaxWidth())
            }
        }
    }
}
