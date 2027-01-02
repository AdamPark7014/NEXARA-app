package mx.nexara.mobile.nativeapp.ui.console.desempeno

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.data.api.AtencionPersonaDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoDetalleDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoFilaDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoRankingDto
import mx.nexara.mobile.nativeapp.data.api.HerramientaTardeDto
import mx.nexara.mobile.nativeapp.data.api.ResumenFormaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.DesempenoRepository
import mx.nexara.mobile.nativeapp.ui.console.activities.PersonAvatar
import mx.nexara.mobile.nativeapp.ui.console.desempeno.DesempenoRules.Periodo
import mx.nexara.mobile.nativeapp.ui.console.desempeno.DesempenoRules.Tono
import mx.nexara.mobile.nativeapp.ui.console.util.NxPersonaAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxMuelle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAbrirPrimero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCifrasCompactas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEnMuelle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPeriodNavigator
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSeccionMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSoloLista
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoDePantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.nxRenglonAbierto

/**
 * Desempeño por rango contra lo planeado (12.3), como `/erp/desempeno` de la web: «Campo y soporte» y
 * «Administración y mandos» por semana o mes, tu lugar, el ranking, quien aún no tiene lugar y, al final,
 * «Atención a solicitudes» (Liz). Tocar a alguien abre sus actividades medidas. La API decide qué rango ve
 * cada quien y quién se mide; aquí solo se presenta.
 */
@Composable
fun DesempenoScreen(onOpenActivity: (Long) -> Unit = {}) {
    val context = LocalContext.current
    val repo = remember(context) { DesempenoRepository(context) }
    val hoy = remember { NxReloj.hoy() }

    var periodo by rememberSaveable { mutableStateOf(Periodo.SEMANA) }
    var desde by rememberSaveable { mutableStateOf(DesempenoRules.periodoDe(Periodo.SEMANA, hoy).desde.toString()) }
    var grupo by rememberSaveable { mutableStateOf<String?>(null) }
    var verSinNada by rememberSaveable(periodo, desde, grupo) { mutableStateOf(false) }
    var personaId by rememberSaveable { mutableStateOf<Long?>(null) }
    var recarga by remember { mutableIntStateOf(0) }

    val rango = DesempenoRules.periodoDe(periodo, java.time.LocalDate.parse(desde))

    var datos by remember { mutableStateOf<DesempenoRankingDto?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var cargando by remember { mutableStateOf(true) }
    var verComo by remember { mutableStateOf(false) }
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

    val muelle = LocalNxMuelle.current
    personaId?.let { id ->
        // En tableta acostada el ranking se queda a la izquierda y la persona abre a su derecha.
        if (muelle != null) {
            NxEnMuelle(muelle, id, onCerrar = { personaId = null }) {
                DetallePersona(repo = repo, id = id, periodo = periodo, rango = rango, hoy = hoy, onOpenActivity = onOpenActivity)
            }
            return@let
        }
        BackHandler { personaId = null }
        DetallePersona(repo = repo, id = id, periodo = periodo, rango = rango, hoy = hoy, onOpenActivity = onOpenActivity)
        return
    }

    NxScreenScaffold(
        isRefreshing = cargando && datos != null,
        onRefresh = { recarga++ },
        cabeceraFija = {
            Column(Modifier.padding(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, top = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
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
                    motivoSiguiente = if (periodo == Periodo.SEMANA) "Es la semana más reciente" else "Es el mes más reciente",
                    detalle = DesempenoRules.fechasPeriodo(periodo, rango).takeIf { DesempenoRules.esActual(periodo, rango, hoy) },
                )
            }
        },
    ) {
        val d = datos
        val conLugar = d?.filas.orEmpty().filter { it.lugar != null }
        val sinLugar = d?.filas.orEmpty().filter { it.lugar == null }
        // Quien no ha entregado nada no gasta un renglón: van juntos en uno solo, que se abre.
        val (sinNada, conAlgo) = sinLugar.partition { DesempenoRules.sinNada(it) }
        val yo = d?.filas.orEmpty().firstOrNull { it.soyYo }
        NxAbrirPrimero((conLugar.firstOrNull() ?: conAlgo.firstOrNull())?.persona?.id) { personaId = it }
        // Sin nadie que abrir, la lista usa todo el ancho.
        NxSoloLista(d != null && conLugar.isEmpty() && sinLugar.isEmpty())
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (d != null) {
                item(key = "sub") {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        SelectorDeGrupo(d, onGrupo = { grupo = it })
                        Spacer(Modifier.weight(1f))
                        if (!d.comoSeCalcula.isNullOrEmpty()) {
                            Text(
                                "¿Cómo se calcula?",
                                style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                                color = NxTheme.colors.brandText,
                                modifier = Modifier.clickable(role = Role.Button) { verComo = true }.padding(vertical = 12.dp),
                            )
                        }
                    }
                }
            }
            error?.let { e -> item(key = "error") { NxErrorBlock(e, onRetry = { recarga++ }) } }
            if (d == null && error == null) item(key = "esq") { NxSkeletonList(itemCount = 6, itemHeight = 64.dp) }
            if (d?.soloMiGente == true) {
                item(key = "solo-mi-gente") {
                    Text("Solo tu gente; el lugar es entre todos los de su rango.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                }
            }
            d?.equipoForma?.takeIf { it.total >= d.minimoMedidas.coerceAtLeast(1) }?.let { e -> item(key = "equipo") { NxCifrasCompactas(cifrasDeForma(e)) } }
            if (d != null && yo != null) item(key = "yo") { TuLugar(yo, conLugar.size, d.minimoMedidas) }
            if (d != null && conLugar.isNotEmpty()) {
                item(key = "ranking") {
                    NxGrupo(vidrio = true) {
                        conLugar.forEachIndexed { i, f ->
                            if (i > 0) HorizontalDivider(Modifier.padding(start = 14.dp), color = NxColors.BorderSubtle)
                            FilaRanking(f) { personaId = f.persona.id }
                        }
                    }
                }
            }
            // Con gente en «Sin lugar todavía» esa lista ya lo dice; el aviso grande encima solo la empujaba.
            if (d != null && conLugar.isEmpty() && sinLugar.isEmpty()) {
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
                item(key = "sin-lugar") {
                    NxSeccionMaqueta("Sin lugar todavía") {
                        // Si él tampoco tiene lugar, «Te faltan 3…» ya lo dijo arriba.
                        NxGrupo(pie = "Para entrar hacen falta ${d.minimoMedidas} con horas planeadas y tiempo registrado; las demás no cuentan aquí.".takeUnless { sinLugar.any { it.soyYo } }, vidrio = true) {
                            (if (verSinNada) sinLugar else conAlgo).forEachIndexed { i, f ->
                                if (i > 0) HorizontalDivider(Modifier.padding(start = 62.dp), color = NxColors.BorderSubtle)
                                NxFilaMaqueta(
                                    titulo = f.persona.nombre.orEmpty() + if (f.soyYo) " (tú)" else "",
                                    modifier = Modifier.nxRenglonAbierto(f.persona.id).clickable(role = Role.Button) { personaId = f.persona.id },
                                    // Sin porcentaje: lo que aún no cuenta no se califica.
                                    subtitulo = DesempenoForma.cuenta(f.forma) ?: DesempenoRules.lecturaFila(f.resumen),
                                    izquierda = { PersonAvatar(f.persona.nombre, f.persona.avatarUrl, size = 36.dp) },
                                    derecha = { ValorDeFila(DesempenoRules.faltanParaLugar(d.minimoMedidas, f.resumen.medidas)) },
                                )
                            }
                            if (!verSinNada && sinNada.isNotEmpty()) {
                                if (conAlgo.isNotEmpty()) HorizontalDivider(Modifier.padding(start = 62.dp), color = NxColors.BorderSubtle)
                                NxFilaMaqueta(
                                    titulo = DesempenoRules.sinNadaTexto(sinNada.size, conAlgo.isNotEmpty()),
                                    subtitulo = "Sin actividades terminadas",
                                    modifier = Modifier.clickable(role = Role.Button, onClickLabel = "Ver a cada persona") { verSinNada = true },
                                    derecha = { Icon(Icons.Outlined.KeyboardArrowDown, contentDescription = null, tint = NxTheme.colors.muted, modifier = Modifier.size(20.dp)) },
                                )
                            }
                        }
                    }
                }
            }
            if (atencion.isNotEmpty()) {
                items(atencion, key = { "a${it.userId}" }) { a -> SeccionAtencion(a) }
            }
        }
    }

    if (verComo) {
        NxSheet(onDismiss = { verComo = false }, titulo = "Cómo se calcula") {
            Column(Modifier.padding(vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (datos?.equipoForma != null) {
                    Text("La misma regla para todos", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                    Text(DesempenoForma.LA_MISMA_REGLA, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                }
                datos?.comoSeCalcula.orEmpty().forEach { linea ->
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("•", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
                        Text(linea, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                    }
                }
            }
        }
    }
}

/** «Campo y soporte ⌄»: el grupo del ranking. Con uno solo es texto; con dos (dirección y RH) abre el menú. */
@Composable
private fun SelectorDeGrupo(d: DesempenoRankingDto, onGrupo: (String) -> Unit) {
    val grupos = d.grupos.orEmpty()
    val titulo = grupos.firstOrNull { it.id == d.grupo }?.let { it.titulo ?: it.id } ?: "Todos"
    if (grupos.size <= 1) {
        Text(titulo, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        return
    }
    var abierto by remember { mutableStateOf(false) }
    Box {
        Row(
            Modifier
                .clickable(role = Role.DropdownList) { abierto = true }
                .padding(vertical = 12.dp)
                .semantics(mergeDescendants = true) { contentDescription = "Grupo: $titulo" },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                titulo,
                style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                color = NxTheme.colors.brandText,
                modifier = Modifier.clearAndSetSemantics { },
            )
            Icon(Icons.Outlined.KeyboardArrowDown, contentDescription = null, tint = NxTheme.colors.brandText, modifier = Modifier.size(16.dp))
        }
        DropdownMenu(expanded = abierto, onDismissRequest = { abierto = false }) {
            grupos.forEach { g ->
                DropdownMenuItem(
                    text = { Text(g.titulo ?: g.id) },
                    onClick = {
                        abierto = false
                        onGrupo(g.id)
                    },
                    trailingIcon = if (g.id == d.grupo) {
                        { Icon(Icons.Outlined.Check, contentDescription = "Elegido", modifier = Modifier.size(18.dp)) }
                    } else {
                        null
                    },
                )
            }
        }
    }
}

/** El dato de la derecha de una fila: en negritas, con cifras del mismo ancho. */
@Composable
private fun ValorDeFila(texto: String, color: Color = NxTheme.colors.fg) {
    Text(texto, style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = "tnum"), fontSize = 15.sp, fontWeight = FontWeight.Bold, color = color, maxLines = 1)
}

@Composable
private fun TuLugar(f: DesempenoFilaDto, total: Int, minimo: Int) {
    NxCard {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            if (f.lugar == null) {
                mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoColorCuadro("DESEMPENO", lado = 40.dp)
            } else {
                Text("#${f.lugar}", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, color = NxColors.Slate)
            }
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
    val c = NxTheme.colors
    val nivel = DesempenoRules.nivel(r.nivel)
    Row(
        Modifier
            .fillMaxWidth()
            .background(if (f.soyYo && LocalNxMuelle.current == null) c.brandSoft else Color.Transparent)
            .nxRenglonAbierto(f.persona.id)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(
            "${f.lugar ?: ""}",
            fontSize = 15.sp,
            fontWeight = FontWeight.Bold,
            color = if ((f.lugar ?: 99) <= 3) c.brandText else c.fg2,
            textAlign = TextAlign.Center,
            modifier = Modifier.width(20.dp),
        )
        PersonAvatar(f.persona.nombre, f.persona.avatarUrl, size = 36.dp)
        // Dos líneas y la barra; la evidencia y las estrellas de cada quien van en su ficha.
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                f.persona.nombre.orEmpty() + if (f.soyYo) " (tú)" else "",
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
                color = c.fg,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                DesempenoForma.hechas(f.forma) ?: DesempenoRules.lecturaFila(r),
                fontSize = 13.sp,
                color = c.muted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Box(Modifier.padding(top = 3.dp)) { Barra(DesempenoRules.anchoBarra(r.indice), nivel?.second) }
        }
        Column(horizontalAlignment = Alignment.End) {
            ValorDeFila(DesempenoRules.indiceTexto(r.indice))
            nivel?.let { (t, tono) -> Text(t, fontSize = 13.sp, fontWeight = FontWeight.Medium, color = tono.tinta()) }
        }
    }
}

/** La barra del índice con la marca del plan (100) a la mitad, como la web. */
@Composable
private fun Barra(fraccion: Float, tono: Tono?) {
    val color = when (tono) {
        Tono.EXITO -> NxColors.SuccessText
        Tono.AVISO -> NxColors.WarningText
        else -> NxColors.InfoText
    }
    Box(Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(2.dp)).background(NxColors.Border)) {
        Box(Modifier.fillMaxWidth(fraccion).fillMaxHeight().clip(RoundedCornerShape(3.dp)).background(color))
        Box(Modifier.fillMaxWidth(0.5f).fillMaxHeight()) {
            Box(Modifier.align(Alignment.CenterEnd).width(2.dp).fillMaxHeight().background(NxColors.Slate.copy(alpha = 0.5f)))
        }
    }
}

/** «Atención a solicitudes» (Liz): la persona con su cumplimiento a la derecha y sus cuatro cifras en filas, igual que en iPhone. */
@Composable
private fun SeccionAtencion(a: AtencionPersonaDto) {
    val cifras = DesempenoRules.cifrasAtencion(a)
    val meta = cifras.first()
    NxSeccionMaqueta("Solicitudes, últimos 30 días") {
        NxGrupo(pie = DesempenoRules.subtituloAtencion(a), vidrio = true) {
            NxFilaMaqueta(
                titulo = a.nombre.orEmpty(),
                subtitulo = DesempenoRules.respuestas(a.atendidas),
                izquierda = { PersonAvatar(a.nombre, a.avatarUrl, size = 36.dp, userId = a.userId) },
                derecha = {
                    Column(horizontalAlignment = Alignment.End) {
                        ValorDeFila(meta.valor, meta.tono?.tinta() ?: NxTheme.colors.fg)
                        Text(if (DesempenoRules.bastan(a.atendidas)) "a tiempo" else "pocas para medir", fontSize = 13.sp, color = NxTheme.colors.muted)
                    }
                },
            )
            cifras.drop(1).forEach { c ->
                HorizontalDivider(Modifier.padding(start = 14.dp), color = NxColors.BorderSubtle)
                NxFilaMaqueta(titulo = c.etiqueta, subtitulo = c.pie, derecha = { ValorDeFila(c.valor, c.tono?.tinta() ?: NxTheme.colors.fg) })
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
    onOpenActivity: (Long) -> Unit,
) {
    var datos by remember(id) { mutableStateOf<DesempenoDetalleDto?>(null) }
    var error by remember(id) { mutableStateOf<String?>(null) }
    var recarga by remember { mutableIntStateOf(0) }
    val contexto = androidx.compose.ui.platform.LocalContext.current
    val yoId = remember(contexto) { mx.nexara.mobile.nativeapp.data.AuthRepository(contexto).loadSession()?.id }
    LaunchedEffect(id, rango, recarga) {
        error = null
        try {
            datos = repo.detalle(id, rango.desde.toString(), rango.hasta.toString())
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudo cargar el desempeño de esta persona.")
        }
    }
    val d = datos
    LazyColumn(
        modifier = Modifier.fillMaxSize().nxFondoDePantalla(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 32.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(key = "cabeza") {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (d?.persona != null) PersonAvatar(d.persona.nombre, d.persona.avatarUrl, size = 40.dp, userId = d.persona.id)
                Column(Modifier.weight(1f)) {
                    Text(d?.persona?.nombre ?: "Desempeño", style = MaterialTheme.typography.titleMedium)
                    Text(
                        listOfNotNull(d?.persona?.puesto, d?.jefe?.ifBlank { null }?.let { "con $it" }, DesempenoRules.etiquetaPeriodo(periodo, rango, hoy)).joinToString(" · "),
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
            val forma = d.forma
            val soyYo = yoId == id
            val porRevisar = DesempenoForma.porRevisar(d.actividades)
            item(key = "cifras") {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    NxCifrasCompactas(
                        listOfNotNull(
                            NxMetric("indice", "índice", DesempenoRules.indiceTexto(r.indice)),
                            if (forma != null) NxMetric("forma", DesempenoForma.rotuloEnForma(porRevisar), DesempenoForma.enFormaTexto(forma)) else NxMetric("plan", "horas planeadas", DesempenoRules.horas(r.horasPlan)),
                            when {
                                forma == null -> NxMetric("reales", "horas reales", DesempenoRules.horas(r.horasReales))
                                forma.estrellas != null -> NxMetric("estrellas", "estrellas", DesempenoForma.estrellas(forma.estrellas).orEmpty())
                                porRevisar > 0 -> NxMetric("revisar", "por revisar", "$porRevisar")
                                else -> NxMetric("evidencia", "con evidencia", DesempenoForma.pct(forma.evidenciaPct))
                            },
                            (forma?.noCumplidas ?: r.noCumplidas).let { n -> NxMetric("no", if (n == 1) "no cumplida" else "no cumplidas", "$n") },
                        ),
                    )
                    if (forma != null && ((r.horasPlan ?: 0.0) > 0.0 || (r.horasReales ?: 0.0) > 0.0)) {
                        Text(
                            "${DesempenoRules.horas(r.horasPlan)} h planeadas, ${DesempenoRules.horas(r.horasReales)} h reales",
                            style = MaterialTheme.typography.bodySmall,
                            color = NxColors.Muted,
                        )
                    }
                    DesempenoRules.noCuentan(r)?.let {
                        Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                    }
                }
            }
            val acts = d.actividades.orEmpty()
            val abrir = onOpenActivity.takeIf { d.veDetalle == true }
            if (forma != null && acts.isNotEmpty()) {
                item(key = "dias") {
                    DiaPorDia(if (periodo == Periodo.SEMANA) "Día por día" else "Semana por semana", DesempenoForma.columnas(periodo, rango, acts))
                }
                val motivos = DesempenoForma.motivos(acts)
                val tarde = d.herramientasTarde.orEmpty()
                if (d.veDetalle == true && (motivos.isNotEmpty() || tarde.isNotEmpty())) {
                    item(key = "que-bajo") { QueBajo(DesempenoForma.tituloDeMotivos(periodo, soyYo), motivos, tarde, onOpenActivity) }
                }
                d.lectura?.ifBlank { null }?.let { frase ->
                    item(key = "lectura") { Text(frase, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) }
                }
            }
            if (acts.isEmpty()) {
                item(key = "vacio") { NxEmptyState(title = "Sin actividades terminadas en este periodo", subtitle = "Aquí salen las que se terminen con horas planeadas.") }
            } else {
                item(key = "acts") {
                    NxGrupo {
                        acts.forEachIndexed { i, a ->
                            if (i > 0) HorizontalDivider(color = NxColors.BorderSubtle)
                            val (txt, tono) = DesempenoRules.resultado(a.resultado)
                            Column(
                                Modifier
                                    .then(if (abrir != null) Modifier.clickable(role = Role.Button) { abrir(a.id) } else Modifier)
                                    .padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text(
                                        listOfNotNull(a.folio, a.titulo).joinToString(" · "),
                                        style = MaterialTheme.typography.bodyLarge,
                                        modifier = Modifier.weight(1f),
                                    )
                                    NxStatusChip(txt, tono.nx())
                                }
                                Text(
                                    DesempenoRules.tiemposActividad(a.dia, a.planMin, a.realMin, a.desviacionPct, a.resultado, a.estatus),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = NxColors.Muted,
                                )
                                DesempenoForma.faltas(a)?.let {
                                    Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

/** Las cifras del grupo: lo mismo que encabeza la web. Sin estrellas para quien no debe verlas. */
private fun cifrasDeForma(e: ResumenFormaDto): List<NxMetric> = listOfNotNull(
    NxMetric("forma", "en tiempo y forma", DesempenoForma.pct(e.enFormaPct)),
    DesempenoForma.estrellas(e.estrellas)?.let { NxMetric("estrellas", "estrellas promedio", it) },
    NxMetric("evidencia", "con evidencia", DesempenoForma.pct(e.evidenciaPct)),
    NxMetric("no", if (e.noCumplidas == 1) "no cumplida" else "no cumplidas", "${e.noCumplidas}"),
)

/** Bloques que caben por columna; lo demás se dice con número. */
private const val TOPE_DE_BLOQUES = 6

/** La semana día por día (o el mes por semanas): un bloque por actividad, con su color. */
@Composable
private fun DiaPorDia(titulo: String, columnas: List<DesempenoForma.Columna>) {
    NxCard {
        Text(titulo, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
        Row(
            Modifier.fillMaxWidth().padding(vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.Bottom,
        ) {
            columnas.forEach { c ->
                val todos = List(c.noCumplidas) { NxColors.Danger } + List(c.observadas) { NxColors.Warning } + List(c.porRevisar) { NxColors.Info } + List(c.cumplidas) { NxColors.Success }
                val visibles = if (todos.size > TOPE_DE_BLOQUES) todos.take(TOPE_DE_BLOQUES - 1) else todos
                Column(
                    Modifier.weight(1f).clearAndSetSemantics { contentDescription = c.lectura },
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    if (todos.size > visibles.size) {
                        Text("+${todos.size - visibles.size}", style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
                    }
                    visibles.ifEmpty { listOf(NxColors.Sunken) }.forEach { color ->
                        Box(Modifier.fillMaxWidth().height(10.dp).clip(RoundedCornerShape(3.dp)).background(color))
                    }
                    Text(c.corta, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
                }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            if (columnas.any { it.cumplidas > 0 } || columnas.none { it.total > 0 }) Leyenda("En tiempo y forma", NxColors.Success)
            if (columnas.any { it.porRevisar > 0 }) Leyenda("Por revisar", NxColors.Info)
            if (columnas.any { it.observadas > 0 }) Leyenda("Con falta", NxColors.Warning)
            if (columnas.any { it.noCumplidas > 0 }) Leyenda("No cumplida", NxColors.Danger)
        }
    }
}

@Composable
private fun Leyenda(texto: String, color: Color) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        Box(Modifier.size(8.dp).clip(RoundedCornerShape(2.dp)).background(color))
        Text(texto, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
    }
}

/** Qué bajó el periodo; al tocar un motivo salen sus actividades, y cada una se abre. */
@Composable
private fun QueBajo(
    titulo: String,
    motivos: List<DesempenoForma.Motivo>,
    herramientas: List<HerramientaTardeDto>,
    onOpenActivity: (Long) -> Unit,
) {
    var abierto by rememberSaveable { mutableStateOf<String?>(null) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(titulo, style = MaterialTheme.typography.titleSmall, color = NxTheme.colors.fg2)
        NxGrupo {
            motivos.forEachIndexed { i, m ->
                if (i > 0) HorizontalDivider(color = NxColors.BorderSubtle)
                RenglonDeMotivo(m.actividades.size, m.titulo, m.detalle, abierto == m.clave) { abierto = if (abierto == m.clave) null else m.clave }
                if (abierto == m.clave) {
                    m.actividades.forEach { a ->
                        LineaDeMotivo(a.titulo.orEmpty(), DesempenoForma.lineaDeMotivo(m, a)) { onOpenActivity(a.id) }
                    }
                }
            }
            if (herramientas.isNotEmpty()) {
                if (motivos.isNotEmpty()) HorizontalDivider(color = NxColors.BorderSubtle)
                val clave = "herramientas"
                RenglonDeMotivo(
                    herramientas.size,
                    if (herramientas.size == 1) "Herramienta devuelta tarde" else "Herramientas devueltas tarde",
                    "No mueve su lugar",
                    abierto == clave,
                ) { abierto = if (abierto == clave) null else clave }
                if (abierto == clave) herramientas.forEach { LineaDeMotivo(it.nombre.orEmpty(), DesempenoForma.lineaDeHerramienta(it), onClick = null) }
            }
        }
    }
}

@Composable
private fun RenglonDeMotivo(cuantas: Int, titulo: String, detalle: String, abierto: Boolean, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(role = Role.Button, onClickLabel = if (abierto) "Ocultar actividades" else "Ver actividades", onClick = onClick)
            .padding(14.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text("$cuantas", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = NxColors.Slate)
        Column(Modifier.weight(1f)) {
            Text(titulo, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
            Text(detalle, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        }
        Icon(
            if (abierto) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
            contentDescription = null,
            tint = NxColors.Muted,
        )
    }
}

@Composable
private fun LineaDeMotivo(titulo: String, detalle: String, onClick: (() -> Unit)?) {
    Column(
        Modifier
            .fillMaxWidth()
            .then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier)
            .heightIn(min = 48.dp)
            .padding(start = 38.dp, end = 14.dp, top = 6.dp, bottom = 10.dp),
    ) {
        Text(titulo, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
        Text(detalle, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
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
private fun Tono.tinta(): Color = when (this) {
    Tono.EXITO -> NxColors.SuccessText
    Tono.INFO -> NxColors.InfoText
    Tono.AVISO -> NxColors.WarningText
    Tono.PELIGRO -> NxColors.DangerText
    Tono.NEUTRO -> NxColors.Muted
}

@Composable
private fun Tono.color(): Color = when (this) {
    Tono.EXITO -> NxColors.Success
    Tono.INFO -> NxColors.Info
    Tono.AVISO -> NxColors.Warning
    Tono.PELIGRO -> NxColors.Danger
    Tono.NEUTRO -> NxColors.Muted
}
