package mx.nexara.mobile.nativeapp.ui.console.viaticos

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.viaticos.ComprobacionTicketsRules
import mx.nexara.mobile.nativeapp.data.viaticos.ReporteViaticosDto
import mx.nexara.mobile.nativeapp.data.viaticos.ReporteViaticosRepository
import mx.nexara.mobile.nativeapp.data.viaticos.ReporteViaticosRules
import mx.nexara.mobile.nativeapp.data.viaticos.ReporteViaticosRules.Periodo
import mx.nexara.mobile.nativeapp.data.viaticos.TotalesReporteDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCampoFecha
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCuandoRules
import mx.nexara.mobile.nativeapp.ui.console.activities.todayInMexico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlert
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlertBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetricStrip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

private fun pesos(n: Double) = ComprobacionTicketsRules.pesos(n)
private const val NARANJA = 0xFFB45309

/**
 * Reporte de viáticos en la mesa de la gestora (Adam, 18-12-2026: «el versus del total del mes… o dinámico por
 * fechas… y por persona»). Mes con flechas o rango de fechas; tocar a alguien filtra a esa persona.
 */
@Composable
fun ReporteViaticosSeccion() {
    val context = LocalContext.current
    val repo = remember { ReporteViaticosRepository(context.applicationContext) }
    val hoy = remember { todayInMexico().toString() }
    var porFechas by remember { mutableStateOf(false) }
    var mes by remember { mutableStateOf(hoy.take(7)) }
    var desde by remember { mutableStateOf(hoy.take(8) + "01") }
    var hasta by remember { mutableStateOf(hoy) }
    var persona by remember { mutableStateOf<Pair<Long, String>?>(null) }
    var datos by remember { mutableStateOf<ReporteViaticosDto?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var cargando by remember { mutableStateOf(false) }
    var intento by remember { mutableStateOf(0) }
    val periodo: Periodo = if (porFechas) Periodo.Fechas(desde, hasta) else Periodo.Mes(mes)

    LaunchedEffect(periodo, persona, intento) {
        cargando = true
        error = null
        runCatching { repo.reporte(periodo, persona?.first) }
            .onSuccess { datos = it }
            .onFailure { error = it.toUserMessage("No se pudo leer el reporte") }
        cargando = false
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(key = "periodo") {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                // Ola 2 (punto 6): dos opciones que se excluyen = un segmentado (las pastillas de arriba son las vistas de la mesa).
                NxSegmented(
                    options = listOf("Por mes", "Por fechas"),
                    selectedIndex = if (porFechas) 1 else 0,
                    onSelect = { porFechas = it == 1 },
                )
                if (porFechas) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        NxCampoFecha("Desde", desde, { desde = it }, Modifier.weight(1f), hasta = NxCuandoRules.dia(hasta))
                        NxCampoFecha("Hasta", hasta, { hasta = it }, Modifier.weight(1f), desde = NxCuandoRules.dia(desde))
                    }
                } else {
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                        IconButton(onClick = { mes = ReporteViaticosRules.moverMes(mes, -1) }, modifier = Modifier.size(48.dp)) {
                            Icon(Icons.AutoMirrored.Filled.KeyboardArrowLeft, contentDescription = "Mes anterior")
                        }
                        Text(
                            ReporteViaticosRules.nombreMes(mes).replaceFirstChar { it.uppercase() },
                            style = MaterialTheme.typography.titleMedium,
                            modifier = Modifier.weight(1f),
                        )
                        IconButton(
                            onClick = { mes = ReporteViaticosRules.moverMes(mes, 1) },
                            enabled = mes < hoy.take(7),
                            modifier = Modifier.size(48.dp),
                        ) {
                            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = "Mes siguiente")
                        }
                    }
                }
                persona?.let { p ->
                    TextButton(onClick = { persona = null }, modifier = Modifier.heightIn(min = 48.dp)) {
                        Text("${p.second} · Ver a todos")
                    }
                }
            }
        }
        error?.let { msg ->
            item(key = "error") {
                NxAlertBanner(NxAlert(id = "reporte-error", title = msg, tone = NxTone.Danger, actionLabel = "Reintentar", onAction = { intento++ }))
            }
        }
        val d = datos
        if (d == null) {
            if (cargando) item(key = "esqueleto") { NxSkeletonList(itemCount = 2, itemHeight = 96.dp) }
        } else {
            val t = d.totales
            item(key = "totales") { Totales(t) }
            if (t.viaticos == 0) {
                item(key = "vacio") {
                    Text("No hay viáticos solicitados en este periodo.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
                }
            } else {
                item(key = "t-personas") { Text("Por persona", style = MaterialTheme.typography.titleSmall) }
                items(d.personas, key = { "p-${it.usuarioId}" }) { p ->
                    FilaReporte(
                        titulo = p.nombre ?: "Persona",
                        t = p,
                        onClick = p.usuarioId?.let { id -> { persona = if (persona?.first == id) null else id to (p.nombre ?: "Persona") } },
                    )
                }
                if (d.meses.size > 1) {
                    item(key = "t-meses") { Text("Por mes", style = MaterialTheme.typography.titleSmall) }
                    items(d.meses, key = { "m-${it.mes}" }) { m ->
                        FilaReporte(titulo = ReporteViaticosRules.nombreMes(m.mes ?: ""), t = m, onClick = null)
                    }
                }
            }
        }
    }
}

@Composable
private fun Totales(t: TotalesReporteDto) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        NxMetricStrip(
            listOf(
                NxMetric("solicitado", "Solicitado", pesos(t.solicitado), pista = ReporteViaticosRules.viaticos(t.viaticos)),
                NxMetric(
                    "aprobado", "Aprobado", pesos(t.aprobado),
                    pista = if (t.enTramite > 0) "${pesos(t.enTramite)} en trámite" else null,
                ),
                NxMetric("comprobado", "Comprobado", pesos(t.comprobado), pista = "${t.porcentaje} % de lo aprobado"),
                NxMetric(
                    "falta", "Falta comprobar o devolver", pesos(t.porComprobar),
                    pista = if (t.excedente > 0) "${pesos(t.excedente)} gastado de más" else null,
                    color = if (t.porComprobar > 0) NARANJA else null,
                ),
            ),
        )
        // En cero, la barra vacía no decía nada que no diga ya «0 % de lo aprobado».
        if (t.aprobado > 0 && t.porcentaje > 0) {
            LinearProgressIndicator(
                progress = { (t.porcentaje / 100f).coerceIn(0f, 1f) },
                modifier = Modifier.fillMaxWidth().height(8.dp),
                color = NxColors.Success,
                drawStopIndicator = {},
            )
        }
    }
}

@Composable
private fun FilaReporte(titulo: String, t: TotalesReporteDto, onClick: (() -> Unit)?) {
    NxCard(onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                titulo,
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Text(
                if (t.porComprobar > 0) "Falta ${pesos(t.porComprobar)}" else ReporteViaticosRules.sinFaltante(t),
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.SemiBold,
                color = when {
                    t.porComprobar > 0 -> NxColors.WarningText
                    ReporteViaticosRules.sinFaltante(t) == ReporteViaticosRules.AL_DIA -> NxColors.SuccessText
                    else -> NxColors.Muted
                },
            )
        }
        Spacer(Modifier.height(4.dp))
        Text(
            "Pidió ${pesos(t.solicitado)} · aprobado ${pesos(t.aprobado)} · comprobó ${pesos(t.comprobado)}",
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Muted,
        )
        val extra = listOfNotNull(
            ReporteViaticosRules.viaticos(t.viaticos),
            "${t.porcentaje} % comprobado".takeIf { t.aprobado > 0 },
            t.enRevision.takeIf { it > 0 }?.let { "${pesos(it)} en revisión" },
            t.excedente.takeIf { it > 0 }?.let { "${pesos(it)} de más" },
        ).joinToString(" · ")
        Text(extra, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
    }
}
