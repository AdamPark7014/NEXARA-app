package mx.nexara.mobile.nativeapp.ui.console.desempeno

import mx.nexara.mobile.nativeapp.ui.console.util.NxPersonaAcciones
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.AtencionPersonaDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoDetalleDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoFilaDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoRankingDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.DesempenoRepository
import mx.nexara.mobile.nativeapp.ui.console.activities.PersonAvatar
import mx.nexara.mobile.nativeapp.ui.console.desempeno.DesempenoRules.Periodo
import mx.nexara.mobile.nativeapp.ui.console.desempeno.DesempenoRules.Tono
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxInfoNote
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPeriodNavigator
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/**
 * Desempeño por rango contra lo planeado (12.3), como `/erp/desempeno` de la web: «Campo y soporte» y
 * «Administración y mandos» por semana o mes, tu lugar, el ranking, quien aún no tiene lugar y, al final,
 * «Atención a solicitudes» (Liz). Tocar a alguien abre sus actividades medidas. La API decide qué rango ve
 * cada quien y quién se mide; aquí solo se presenta.
 */
@Composable
fun DesempenoScreen() {
    val context = LocalContext.current
    val repo = remember(context) { DesempenoRepository(context) }
    val hoy = remember { NxReloj.hoy() }

    var periodo by rememberSaveable { mutableStateOf(Periodo.SEMANA) }
    var desde by rememberSaveable { mutableStateOf(DesempenoRules.periodoDe(Periodo.SEMANA, hoy).desde.toString()) }
    var grupo by rememberSaveable { mutableStateOf<String?>(null) }
    var personaId by rememberSaveable { mutableStateOf<Long?>(null) }
    var recarga by remember { mutableIntStateOf(0) }

    val rango = DesempenoRules.periodoDe(periodo, java.time.LocalDate.parse(desde))

    var datos by remember { mutableStateOf<DesempenoRankingDto?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var cargando by remember { mutableStateOf(true) }
    var atencion by remember { mutableStateOf<List<AtencionPersonaDto>>(emptyList()) }

    LaunchedEffect(periodo, desde, grupo, recarga) {
        cargando = true
        error = null
        try {
            datos = repo.ranking(rango.desde.toString(), rango.hasta.toString(), grupo)
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudo cargar el desempeño.")
        } finally {
            cargando = false
        }
    }
    LaunchedEffect(recarga) { atencion = repo.atencion() }

    personaId?.let { id ->
        BackHandler { personaId = null }
        DetallePersona(repo = repo, id = id, periodo = periodo, rango = rango, hoy = hoy, onVolver = { personaId = null })
        return
    }

    NxScreenScaffold(
        isRefreshing = cargando && datos != null,
        onRefresh = { recarga++ },
        cabeceraFija = {
            Column(Modifier.padding(horizontal = NxMedidas.MargenLateral, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                NxSegmented(
                    options = Periodo.entries.map { it.etiqueta },
                    selectedIndex = Periodo.entries.indexOf(periodo),
                    onSelect = { i ->
                        periodo = Periodo.entries[i]
                        desde = DesempenoRules.periodoDe(periodo, hoy).desde.toString()
                    },
                )
                NxPeriodNavigator(
                    etiqueta = DesempenoRules.etiquetaPeriodo(periodo, rango, hoy),
                    onAnterior = { desde = DesempenoRules.moverPeriodo(periodo, rango.desde, -1).desde.toString() },
                    onSiguiente = { desde = DesempenoRules.moverPeriodo(periodo, rango.desde, 1).desde.toString() },
                    siguienteHabilitado = !DesempenoRules.esActual(periodo, rango, hoy),
                )
            }
            val grupos = datos?.grupos.orEmpty()
            if (grupos.size > 1) {
                NxTabs(
                    options = grupos.map { it.titulo ?: it.id },
                    selectedIndex = grupos.indexOfFirst { it.id == datos?.grupo }.coerceAtLeast(0),
                    onSelect = { grupo = grupos[it].id },
                )
            }
        },
    ) {
        val d = datos
        val conLugar = d?.filas.orEmpty().filter { it.lugar != null }
        val sinLugar = d?.filas.orEmpty().filter { it.lugar == null }
        val yo = d?.filas.orEmpty().firstOrNull { it.soyYo }
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (d != null) {
                val titulo = d.grupos?.firstOrNull { it.id == d.grupo }?.titulo
                item(key = "sub") {
                    Text(
                        if (titulo != null) "$titulo: contra lo planeado" else "Contra lo planeado",
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                    )
                }
            }
            error?.let { e -> item(key = "error") { NxErrorBlock(e, onRetry = { recarga++ }) } }
            if (d == null && error == null) item(key = "esq") { NxSkeletonList(itemCount = 6, itemHeight = 64.dp) }
            if (d != null && yo != null) item(key = "yo") { TuLugar(yo, conLugar.size, d.minimoMedidas) }
            if (d != null && conLugar.isNotEmpty()) {
                items(conLugar, key = { "f${it.persona.id}" }) { f -> FilaRanking(f) { personaId = f.persona.id } }
            }
            if (d != null && conLugar.isEmpty()) {
                item(key = "vacio") {
                    NxEmptyState(
                        title = DesempenoRules.vacioTitulo(sinLugar.any { it.resumen.medidas > 0 }),
                        subtitle = DesempenoRules.vacioDetalle(d.minimoMedidas),
                        actionLabel = if (DesempenoRules.esActual(periodo, rango, hoy)) {
                            if (periodo == Periodo.SEMANA) "Ver la semana pasada" else "Ver el mes pasado"
                        } else {
                            null
                        },
                        onAction = { desde = DesempenoRules.moverPeriodo(periodo, rango.desde, -1).desde.toString() },
                    )
                }
            }
            if (d != null && sinLugar.isNotEmpty()) {
                item(key = "sin-titulo") { NxSectionTitle(title = "Sin lugar todavía (menos de ${d.minimoMedidas} actividades medidas)") }
                items(sinLugar, key = { "s${it.persona.id}" }) { f ->
                    NxCard(onClick = { personaId = f.persona.id }, contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            PersonAvatar(f.persona.nombre, f.persona.avatarUrl, size = 32.dp)
                            Text(
                                "${f.persona.nombre.orEmpty().split(" ").take(2).joinToString(" ")} · ${f.resumen.medidas}",
                                style = MaterialTheme.typography.bodyMedium,
                            )
                        }
                    }
                }
            }
            if (d != null && !d.comoSeCalcula.isNullOrEmpty()) {
                item(key = "como") { NxInfoNote("Cómo se calcula: " + d.comoSeCalcula.joinToString(" ")) }
            }
            if (atencion.isNotEmpty()) {
                item(key = "at-titulo") { NxSectionTitle(title = "Atención a solicitudes · últimos 30 días") }
                items(atencion, key = { "a${it.userId}" }) { a -> TarjetaAtencion(a) }
            }
        }
    }
}

@Composable
private fun TuLugar(f: DesempenoFilaDto, total: Int, minimo: Int) {
    NxCard(color = NxColors.BrandSoft, borderColor = NxColors.Brand.copy(alpha = 0.25f)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Text(
                f.lugar?.let { "#$it" } ?: "—",
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
                color = NxColors.Brand,
            )
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    DesempenoRules.tuLugarTitulo(f.lugar, total, minimo, f.resumen.medidas),
                    style = MaterialTheme.typography.titleSmall,
                )
                Text(DesempenoRules.tuLugarDetalle(f.resumen), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
            DesempenoRules.nivel(f.resumen.nivel)?.let { (t, tono) -> NxStatusChip(t, tono.nx()) }
        }
    }
}

@Composable
private fun FilaRanking(f: DesempenoFilaDto, onClick: () -> Unit) {
    val r = f.resumen
    NxCard(
        onClick = onClick,
        borderColor = if (f.soyYo) NxColors.Brand.copy(alpha = 0.5f) else NxColors.Border,
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            val podio = (f.lugar ?: 99) <= 3
            Box(
                Modifier.size(28.dp).clip(CircleShape).background(if (podio) NxColors.BrandSoft else NxColors.Sunken),
                contentAlignment = Alignment.Center,
            ) {
                Text("${f.lugar ?: ""}", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold, color = if (podio) NxColors.Brand else NxColors.Slate)
            }
            PersonAvatar(f.persona.nombre, f.persona.avatarUrl, size = 40.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    f.persona.nombre.orEmpty() + if (f.soyYo) " (tú)" else "",
                    style = MaterialTheme.typography.titleSmall,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(DesempenoRules.lecturaFila(r), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                Barra(DesempenoRules.anchoBarra(r.indice), DesempenoRules.nivel(r.nivel)?.second)
            }
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(DesempenoRules.indiceTexto(r.indice), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                DesempenoRules.nivel(r.nivel)?.let { (t, tono) -> NxStatusChip(t, tono.nx()) }
            }
        }
    }
}

/** La barra del índice con la marca del plan (100) a la mitad, como la web. */
@Composable
private fun Barra(fraccion: Float, tono: Tono?) {
    val color = when (tono) {
        Tono.EXITO -> NxColors.Success
        Tono.AVISO -> NxColors.Warning
        else -> NxColors.Info
    }
    Box(Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(3.dp)).background(NxColors.Sunken)) {
        Box(Modifier.fillMaxWidth(fraccion).fillMaxHeight().clip(RoundedCornerShape(3.dp)).background(color))
        Box(Modifier.fillMaxWidth(0.5f).fillMaxHeight()) {
            Box(Modifier.align(Alignment.CenterEnd).width(2.dp).fillMaxHeight().background(NxColors.Slate.copy(alpha = 0.5f)))
        }
    }
}

@Composable
private fun TarjetaAtencion(a: AtencionPersonaDto) {
    val tono = DesempenoRules.tonoAtencion(a)
    NxCard {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.border(3.dp, tono.color(), CircleShape).padding(3.dp)) {
                PersonAvatar(a.nombre, a.avatarUrl, size = 44.dp)
            }
            Column(Modifier.weight(1f)) {
                Text(a.nombre.orEmpty(), style = MaterialTheme.typography.titleSmall)
                Text(DesempenoRules.subtituloAtencion(a), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
        }
        Column(Modifier.padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            DesempenoRules.cifrasAtencion(a).chunked(2).forEach { par ->
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    par.forEach { c ->
                        Column(
                            Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).background(NxColors.Sunken).padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Text(c.etiqueta, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
                            Text(c.valor, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = c.tono?.color() ?: NxColors.Slate)
                            c.pie?.let { Text(it, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted) }
                        }
                    }
                    if (par.size == 1) Box(Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
private fun DetallePersona(
    repo: DesempenoRepository,
    id: Long,
    periodo: Periodo,
    rango: DesempenoRules.Rango,
    hoy: java.time.LocalDate,
    onVolver: () -> Unit,
) {
    var datos by remember(id) { mutableStateOf<DesempenoDetalleDto?>(null) }
    var error by remember(id) { mutableStateOf<String?>(null) }
    var recarga by remember { mutableIntStateOf(0) }
    val contexto = androidx.compose.ui.platform.LocalContext.current
    val yoId = remember(contexto) { mx.nexara.mobile.nativeapp.data.AuthRepository(contexto).loadSession()?.id }
    LaunchedEffect(id, recarga) {
        error = null
        try {
            datos = repo.detalle(id, rango.desde.toString(), rango.hasta.toString())
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudo cargar el desempeño de esta persona.")
        }
    }
    val d = datos
    LazyColumn(
        modifier = Modifier.fillMaxSize().background(NxColors.Surface),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 32.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(key = "cabeza") {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                IconButton(onClick = onVolver) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Volver a Desempeño") }
                if (d?.persona != null) PersonAvatar(d.persona.nombre, d.persona.avatarUrl, size = 40.dp)
                Column(Modifier.weight(1f)) {
                    Text(d?.persona?.nombre ?: "Desempeño", style = MaterialTheme.typography.titleMedium)
                    Text(
                        listOfNotNull(d?.persona?.puesto, DesempenoRules.etiquetaPeriodo(periodo, rango, hoy)).joinToString(" · "),
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                    )
                }
                DesempenoRules.nivel(d?.resumen?.nivel)?.let { (t, tono) -> NxStatusChip(t, tono.nx()) }
            }
        }
        // Hablarle a la persona cuyo desempeño se revisa, sin salir a Chat (a uno mismo no se ofrece).
        item(key = "escribir") { NxPersonaAcciones(personaId = id, yoId = yoId, nombre = d?.persona?.nombre, telefono = d?.persona?.telefono) }
        error?.let { e -> item(key = "error") { NxErrorBlock(e, onRetry = { recarga++ }) } }
        if (d == null && error == null) item(key = "esq") { NxSkeletonList(itemCount = 5, itemHeight = 64.dp) }
        if (d != null) {
            val r = d.resumen
            item(key = "cifras") {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(
                        "Índice" to DesempenoRules.indiceTexto(r.indice),
                        "Horas plan" to DesempenoRules.horas(r.horasPlan),
                        "Horas reales" to DesempenoRules.horas(r.horasReales),
                        "No cumplidas" to "${r.noCumplidas}",
                    ).forEach { (t, v) ->
                        Column(Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).background(NxColors.Card).border(1.dp, NxColors.Border, RoundedCornerShape(12.dp)).padding(10.dp)) {
                            Text(t, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted, maxLines = 1)
                            Text(v, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
            val acts = d.actividades.orEmpty()
            if (acts.isEmpty()) {
                item(key = "vacio") { NxEmptyState(title = "Sin actividades terminadas en este periodo", subtitle = "Cambia el periodo en Desempeño para ver otro.") }
            } else {
                items(acts, key = { "a${it.id}" }) { a ->
                    val (txt, tono) = DesempenoRules.resultado(a.resultado)
                    NxCard(contentPadding = PaddingValues(horizontal = 14.dp, vertical = 12.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(
                                listOfNotNull(a.folio, a.titulo).joinToString(" · "),
                                style = MaterialTheme.typography.titleSmall,
                                modifier = Modifier.weight(1f),
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                            NxStatusChip(txt, tono.nx())
                        }
                        Text(
                            DesempenoRules.tiemposActividad(a.dia, a.planMin, a.realMin, a.desviacionPct, a.resultado),
                            style = MaterialTheme.typography.bodySmall,
                            color = NxColors.Muted,
                            modifier = Modifier.padding(top = 4.dp),
                        )
                    }
                }
            }
        }
    }
}

private fun Tono.nx(): NxTone = when (this) {
    Tono.EXITO -> NxTone.Success
    Tono.INFO -> NxTone.Info
    Tono.AVISO -> NxTone.Warning
    Tono.PELIGRO -> NxTone.Danger
    Tono.NEUTRO -> NxTone.Neutral
}

@Composable
private fun Tono.color(): Color = when (this) {
    Tono.EXITO -> NxColors.Success
    Tono.INFO -> NxColors.Info
    Tono.AVISO -> NxColors.Warning
    Tono.PELIGRO -> NxColors.Danger
    Tono.NEUTRO -> NxColors.Muted
}
