package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.ui.persona.abrePersona
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DirectionsBus
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.TrasladoEquipoDto
import mx.nexara.mobile.nativeapp.data.api.TrasladosDeHoyDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterBar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetricStrip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPullToRefreshBox
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/** Cada minuto, como la web: «en vivo» sin martillar al servidor; solo mientras la vista está abierta. */
private const val REFRESCO_MS = 60_000L

/**
 * Operativo › Traslados para quien tiene gente a cargo (maqueta «Traslados en vivo», aprobada el 16-12-2026):
 * quién va en camino, quién se salió de la ruta, quién está por salir y cuánto se lleva de pasajes. Sin mapa
 * todavía (igual que la web, hasta que el servidor tenga Routes): la ruta se lee por pasos.
 */
@Composable
internal fun TrasladosEquipoContent(
    repo: CoreActivitiesRepository,
    onOpenActivity: (Long, String?) -> Unit,
) {
    var datos by remember { mutableStateOf<TrasladosDeHoyDto?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var cargando by remember { mutableStateOf(true) }
    var recargar by remember { mutableIntStateOf(0) }

    LaunchedEffect(recargar) {
        cargando = true
        try {
            datos = withContext(Dispatchers.IO) { repo.trasladosDeHoy() }
            error = null
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudieron cargar los traslados")
        } finally {
            cargando = false
        }
        while (true) {
            delay(REFRESCO_MS)
            runCatching { withContext(Dispatchers.IO) { repo.trasladosDeHoy() } }.onSuccess { datos = it }
        }
    }
    // «De qué es» el traslado (Adam, 17-12-2026: «es muy importante que pongas de qué servicio o proyecto, o si es solo de oficina»).
    var ligando by remember { mutableStateOf<TrasladoEquipoDto?>(null) }
    ligando?.let { t ->
        LigarSheet(
            repo = repo,
            activityId = t.activityId,
            titulo = t.titulo,
            onCerrar = { ligando = null },
            onListo = { ligando = null; recargar++ },
        )
    }
    TrasladosEquipoVista(
        datos = datos,
        cargando = cargando,
        error = error,
        onRefresh = { recargar++ },
        onOpenActivity = onOpenActivity,
        onLigar = { ligando = it },
    )
}

/** La vista sin red, para pruebas y capturas. */
@Composable
internal fun TrasladosEquipoVista(
    datos: TrasladosDeHoyDto?,
    cargando: Boolean,
    error: String?,
    onRefresh: () -> Unit,
    onOpenActivity: (Long, String?) -> Unit,
    onLigar: ((TrasladoEquipoDto) -> Unit)? = null,
) {
    var filtro by rememberSaveable { mutableStateOf(TrasladosEquipoRules.Filtro.TODOS) }
    var abierto by rememberSaveable { mutableStateOf<String?>(null) }
    NxPullToRefreshBox(isRefreshing = cargando && datos != null, onRefresh = onRefresh, modifier = Modifier.fillMaxSize()) {
        LazyVerticalGrid(
            columns = GridCells.Adaptive(minSize = 320.dp),
            contentPadding = PaddingValues(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, top = 12.dp, bottom = NxMedidas.RellenoFab),
            horizontalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
            modifier = Modifier.fillMaxSize(),
        ) {
            val d = datos
            when {
                d == null && error != null -> item(span = { GridItemSpan(maxLineSpan) }) { NxErrorState(message = error, onRetry = onRefresh) }
                d == null -> item(span = { GridItemSpan(maxLineSpan) }) { NxSkeletonList(itemCount = 4, itemHeight = 96.dp) }
                else -> {
                    val r = d.resumen ?: mx.nexara.mobile.nativeapp.data.api.TrasladosResumenDto()
                    item(span = { GridItemSpan(maxLineSpan) }) {
                        NxMetricStrip(
                            items = listOf(
                                NxMetric("ahora", "en traslado ahora", (r.enRuta + r.fueraDeRuta).toString()),
                                NxMetric("fuera", "fuera de ruta", r.fueraDeRuta.toString(), color = if (r.fueraDeRuta > 0) 0xFFDC2626 else null),
                                NxMetric("pasajes", "pasajes de hoy", TrasladosEquipoRules.pasaje(r.pasajesHoy), pista = "cada uno a su proyecto"),
                                NxMetric("a-tiempo", "llegadas a tiempo este mes", r.llegadasATiempoMes?.let { "$it %" } ?: "—"),
                            ),
                        )
                    }
                    if (r.todos == 0) {
                        item(span = { GridItemSpan(maxLineSpan) }) {
                            NxEmptyState(
                                title = "Nadie tiene traslados hoy",
                                subtitle = "Cuando alguien de tu equipo inicie un trayecto desde su teléfono, aquí verás su ruta, si se sale de ella y su pasaje.",
                                icon = Icons.Outlined.DirectionsBus,
                            )
                        }
                    } else {
                        item(span = { GridItemSpan(maxLineSpan) }) {
                            NxFilterBar(sangrado = NxMedidas.MargenLateral) {
                                val cuentas = mapOf(
                                    TrasladosEquipoRules.Filtro.TODOS to r.todos,
                                    TrasladosEquipoRules.Filtro.EN_RUTA to r.enRuta,
                                    TrasladosEquipoRules.Filtro.FUERA_DE_RUTA to r.fueraDeRuta,
                                    TrasladosEquipoRules.Filtro.POR_SALIR to r.porSalir,
                                    TrasladosEquipoRules.Filtro.LLEGARON to r.llegaron,
                                )
                                TrasladosEquipoRules.Filtro.entries.forEach { f ->
                                    NxFilterPill(label = f.etiqueta, count = cuentas[f], selected = filtro == f, onClick = { filtro = f })
                                }
                            }
                        }
                        val lista = TrasladosEquipoRules.filtrar(d.traslados.orEmpty(), filtro)
                        items(lista, key = { "${it.activityId}:${it.persona.id}" }) { t ->
                            val clave = "${t.activityId}:${t.persona.id}"
                            RenglonTraslado(
                                t = t,
                                abierto = abierto == clave,
                                onAlternar = { abierto = if (abierto == clave) null else clave },
                                onAbrir = { onOpenActivity(t.activityId, null) },
                                onLigar = onLigar?.let { f -> { f(t) } },
                            )
                        }
                    }
                    val reglas = d.reglas
                    item(span = { GridItemSpan(maxLineSpan) }) {
                        Text(
                            "Fuera de ruta es estar a más de ${reglas?.desvioMetros ?: 300} m del camino por varios minutos. " +
                                "La distancia y la tarifa del pasaje (${TrasladosEquipoRules.pasaje(reglas?.tarifa ?: 0.0)}) se cambian en Parámetros › Traslados. " +
                                "Solo se sigue a la persona durante el traslado, nunca fuera de jornada.",
                            style = MaterialTheme.typography.bodySmall,
                            color = NxColors.Muted,
                            modifier = Modifier.padding(top = 8.dp),
                        )
                    }
                }
            }
        }
    }
}

private fun tonoDe(e: TrasladosEquipoRules.Estado): NxTone = when (e) {
    TrasladosEquipoRules.Estado.FUERA_DE_RUTA -> NxTone.Danger
    TrasladosEquipoRules.Estado.EN_RUTA -> NxTone.Info
    TrasladosEquipoRules.Estado.LLEGO -> NxTone.Success
    else -> NxTone.Neutral
}

@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
private fun RenglonTraslado(t: TrasladoEquipoDto, abierto: Boolean, onAlternar: () -> Unit, onAbrir: () -> Unit, onLigar: (() -> Unit)? = null) {
    val estado = TrasladosEquipoRules.Estado.de(t.estado)
    val nota = TrasladosEquipoRules.quePasaCon(t)
    val pasos = t.pasos.orEmpty()
    val fuera = estado == TrasladosEquipoRules.Estado.FUERA_DE_RUTA
    NxCard(
        borderColor = if (fuera) NxColors.Danger else NxColors.Border,
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 6.dp),
    ) {
        Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            NxAvatar(nombre = t.persona.nombre, modifier = Modifier.abrePersona(t.persona.id, t.persona.nombre), fotoUrl = t.persona.avatarUrl, lado = 40.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    listOfNotNull(t.persona.nombre, t.destino?.let { "a $it" }).joinToString(" "),
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = NxColors.Slate,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(TrasladosEquipoRules.lineaDeTiempo(t), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                val deQuien = listOfNotNull(t.cliente, t.proyecto?.takeIf { it != t.cliente }).joinToString(" · ").ifBlank { null }
                if (deQuien != null) {
                    Text(deQuien, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                } else if (onLigar != null) {
                    // Sin proyecto ni cliente: que se note, porque el pasaje no tendría a dónde cargarse.
                    Text("Sin proyecto ni servicio: ¿de qué es?", style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText, maxLines = 1)
                }
            }
            NxStatusChip(estado.etiqueta, tonoDe(estado))
        }
        if (fuera && nota != null) {
            Text(nota, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText, modifier = Modifier.padding(top = 8.dp))
        }
        val conDetalle = pasos.isNotEmpty() || (nota != null && !fuera)
        if (abierto) {
            Column(Modifier.fillMaxWidth().padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                pasos.forEach { p ->
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(p.texto.orEmpty(), style = MaterialTheme.typography.bodySmall, color = NxColors.Slate, modifier = Modifier.weight(1f))
                        Text(TrasladosEquipoRules.datoDePaso(p), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                    }
                }
                if (nota != null && !fuera) Text(nota, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
        }
        androidx.compose.foundation.layout.FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            if (conDetalle) TextButton(onClick = onAlternar) { Text(if (abierto) "Ocultar la ruta" else "Ver la ruta") }
            TextButton(onClick = onAbrir) { Text("Abrir la actividad") }
            if (onLigar != null) TextButton(onClick = onLigar) { Text("De qué es") }
        }
    }
}
