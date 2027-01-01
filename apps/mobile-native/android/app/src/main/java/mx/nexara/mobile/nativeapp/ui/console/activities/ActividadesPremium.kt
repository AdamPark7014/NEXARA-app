package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.ui.enterprise.NxProfundidad
import androidx.compose.foundation.layout.heightIn
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.filled.Navigation
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Map
import androidx.compose.material.icons.outlined.Navigation
import androidx.compose.material.icons.outlined.Pause
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioMapaRules
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioRules
import mx.nexara.mobile.nativeapp.ui.console.inicio.comoLlegar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAnilloBrillo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAnilloMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonMarca
import mx.nexara.mobile.nativeapp.ui.enterprise.NxChipMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMapaModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMapaModuloSpec
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinTipo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTarjetaVidrio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.punto
import mx.nexara.mobile.nativeapp.ui.enterprise.texto

/*
 * «Mis actividades» A1 «Obra» (Adam, 20-12-2026: «los módulos a la altura del Inicio nuevo, mejorados por dentro»). Las piezas de la lista:
 * el buscador con «Filtros» y «Ruta», los chips de filtros puestos, la hoja de filtros y la actividad de ahora como protagonista (mapa del
 * lugar, anillo de tiempo y evidencia, un solo botón de marca). La regla de negocio no cambia: las mismas acciones del mismo botón y los
 * mismos datos del API; aquí solo se decide cómo se ve y en qué orden.
 */

// ── Buscador, filtros y chips ───────────────────────────────────────────────

/** El campo de búsqueda con «Filtros» (con su insignia) y «Ruta del día». Cada botón mide 48 dp. */
@Composable
internal fun ActividadesBuscador(
    consulta: String,
    onConsulta: (String) -> Unit,
    filtros: ActividadesPremiumRules.Filtros,
    onFiltros: () -> Unit,
    onRuta: (() -> Unit)?,
    modifier: Modifier = Modifier,
    conFiltros: Boolean = true,
) {
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        NxSearchField(
            value = consulta,
            onValueChange = onConsulta,
            placeholder = "Actividad, cliente o folio",
            modifier = Modifier.weight(1f),
        )
        if (conFiltros) {
            BotonIconoConInsignia(
                Icons.Outlined.Tune,
                if (filtros.cantidad > 0) "Filtros, ${filtros.cantidad} puestos" else "Filtros",
                marcado = filtros.cantidad > 0,
                onClick = onFiltros,
            )
        }
        if (onRuta != null) BotonIconoConInsignia(Icons.Outlined.Map, "Ruta del día", onClick = onRuta)
    }
}

@Composable
internal fun BotonIconoConInsignia(icono: androidx.compose.ui.graphics.vector.ImageVector, descripcion: String, marcado: Boolean = false, onClick: () -> Unit) {
    val c = NxTheme.colors
    Box {
        IconButton(
            onClick = onClick,
            modifier = Modifier
                .size(48.dp)
                .clip(NxShapes.Boton)
                .background(c.card)
                .border(1.dp, c.borderSubtle, NxShapes.Boton)
                .semantics { contentDescription = descripcion },
        ) {
            Icon(icono, contentDescription = null, tint = if (marcado) c.brandText else c.fg2, modifier = Modifier.size(20.dp))
        }
        if (marcado) {
            Box(
                Modifier
                    .align(Alignment.TopEnd)
                    .padding(6.dp)
                    .size(10.dp)
                    .clip(CircleShape)
                    .background(c.warning)
                    .border(2.dp, c.card, CircleShape)
                    .clearAndSetSemantics { },
            )
        }
    }
}

/** Los filtros puestos, cada uno con su cruz para quitarlo: lo que se ve en la lista nunca es un misterio. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ChipsDeFiltros(
    filtros: ActividadesPremiumRules.Filtros,
    resumen: String,
    onQuitar: (String) -> Unit,
    onLimpiar: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val etiquetas = ActividadesPremiumRules.etiquetas(filtros)
    if (etiquetas.isEmpty()) return
    val c = NxTheme.colors
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(0.dp)) {
            etiquetas.forEach { (clave, texto) ->
                NxFilterChip(
                    selected = true,
                    onClick = { onQuitar(clave) },
                    label = { Text(texto, maxLines = 1) },
                    trailingIcon = { Icon(Icons.Outlined.Close, contentDescription = "Quitar $texto", modifier = Modifier.size(16.dp)) },
                )
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(resumen, style = MaterialTheme.typography.bodySmall, color = c.muted, modifier = Modifier.weight(1f))
            NxTextButton(text = "Limpiar", onClick = onLimpiar)
        }
    }
}

/** La hoja de filtros: cuándo, prioridad, tipo y cliente, con un solo botón abajo que dice cuántas actividades quedan. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ActividadesFiltrosHoja(
    filtros: ActividadesPremiumRules.Filtros,
    onFiltros: (ActividadesPremiumRules.Filtros) -> Unit,
    cola: List<MyActivityItemDto>,
    onCerrar: () -> Unit,
) {
    val visibles = ActividadesPremiumRules.aplicar(cola, filtros, NxReloj.hoyEn(mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat.ZONA_MEXICO)).size
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Filtros",
        subtitulo = "Solo cambian lo que ves; el orden de tu cola sigue igual.",
        etiquetaAccion = ActividadesPremiumRules.textoVer(visibles),
        onAccion = onCerrar,
        accionHabilitada = visibles > 0,
        etiquetaCancelar = "Cerrar",
    ) {
        FiltrosContenido(filtros, onFiltros, cola)
    }
}

/** Lo de adentro de la hoja (aparte del contenedor modal para que las capturas la pinten completa). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun FiltrosContenido(
    filtros: ActividadesPremiumRules.Filtros,
    onFiltros: (ActividadesPremiumRules.Filtros) -> Unit,
    cola: List<MyActivityItemDto>,
) {
    val tipos = remember(cola) { ActividadesPremiumRules.tiposDe(cola) }
    val clientes = remember(cola) { ActividadesPremiumRules.clientesDe(cola).take(6) }
    Column(
        Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        SeccionDeFiltro("Para cuándo") {
            ActividadesPremiumRules.Cuando.entries.forEach { opcion ->
                NxFilterChip(
                    selected = filtros.cuando == opcion,
                    onClick = { onFiltros(filtros.copy(cuando = opcion)) },
                    label = { Text(opcion.etiqueta, maxLines = 1) },
                )
            }
        }
        SeccionDeFiltro("Prioridad") {
            NxFilterChip(
                selected = filtros.urgentes,
                onClick = { onFiltros(filtros.copy(urgentes = !filtros.urgentes)) },
                label = { Text("Solo urgentes", maxLines = 1) },
            )
        }
        // Con un solo tipo (o un solo cliente) no hay nada que elegir; el elegido siempre se puede soltar.
        if (tipos.size > 1 || filtros.tipo != null) {
            SeccionDeFiltro("Tipo") {
                (tipos + listOfNotNull(filtros.tipo)).distinct().forEach { t ->
                    NxFilterChip(
                        selected = filtros.tipo == t,
                        onClick = { onFiltros(filtros.copy(tipo = if (filtros.tipo == t) null else t)) },
                        label = { Text(t, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    )
                }
            }
        }
        if (clientes.size > 1 || filtros.cliente != null) {
            SeccionDeFiltro("Cliente") {
                (clientes + listOfNotNull(filtros.cliente)).distinct().forEach { cli ->
                    NxFilterChip(
                        selected = filtros.cliente.equals(cli, ignoreCase = true),
                        onClick = { onFiltros(filtros.copy(cliente = if (filtros.cliente.equals(cli, ignoreCase = true)) null else cli)) },
                        label = { Text(cli, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    )
                }
            }
        }
        if (!filtros.vacio) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center) {
                NxTextButton(text = "Quitar todos los filtros", onClick = { onFiltros(ActividadesPremiumRules.Filtros()) })
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SeccionDeFiltro(titulo: String, chips: @Composable () -> Unit) {
    val c = NxTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            titulo.uppercase(),
            style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.8.sp, fontWeight = FontWeight.SemiBold),
            color = c.fg2,
        )
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(0.dp)) { chips() }
    }
}

// ── El estado de una actividad de la cola (una sola señal) ──────────────────

/** Estado y tono de la fila: lo que pide acción manda sobre el estatus (la misma regla de siempre, ahora compartida). */
internal fun estadoDeCola(a: MyActivityItemDto): Pair<String, NxTone> {
    val estatus = CoreActivityRules.estatusUi(a.estatus)
    val luz = ActivitySemaforo.luz(a.semaforo)
    return when {
        a.porRepartir == true -> "Te toca repartirla" to NxTone.Warning
        luz != null && luz.clave != ActivitySemaforo.VERDE -> luz.etiqueta to ActividadesUx.tonoDe(ActividadesUx.colorSemaforo(a.semaforo))
        else -> estatus.label to ActividadesUx.tonoDeEstatus(estatus)
    }
}

// ── La actividad de ahora: protagonista ─────────────────────────────────────

private val AltoMapaProtagonista = 112.dp

/** En trabajo de escritorio no hay foto de inicio y la evidencia puede ser un archivo: sin cámara en el botón. */
internal fun iconoDeContinuar(etiqueta: String) = when (etiqueta) {
    "Continuar" -> Icons.Filled.PlayArrow
    "Terminar" -> Icons.Outlined.CheckCircle
    "Adjuntar evidencia" -> Icons.Outlined.AttachFile
    else -> Icons.Outlined.PhotoCamera
}

/** El ícono del botón según lo que hace, los mismos que iOS (`iconoDeAccion`). */
internal fun iconoDeAccion(tipo: ActividadesUx.PrimaryKind, etiqueta: String = "") = when (tipo) {
    ActividadesUx.PrimaryKind.INICIAR -> Icons.Filled.PlayArrow
    ActividadesUx.PrimaryKind.CONTINUAR -> iconoDeContinuar(etiqueta)
    ActividadesUx.PrimaryKind.CORREGIR -> Icons.Outlined.PhotoCamera
    ActividadesUx.PrimaryKind.VER -> Icons.Outlined.PhotoLibrary
    ActividadesUx.PrimaryKind.REPARTIR -> Icons.AutoMirrored.Outlined.Send
    else -> Icons.Outlined.Info
}

/**
 * La #1 de la cola con el lenguaje «Obra» del Inicio: arriba el mapa del lugar (si el detalle trae coordenadas; sin ellas, la tarjeta sin mapa),
 * el título, el anillo de tiempo y evidencia con sus dos datos, y UN solo botón de marca con el siguiente paso. [control] es el control de
 * orden de la fila (solo si la persona puede reordenar).
 */
@Composable
internal fun ProtagonistaActividad(
    a: MyActivityItemDto,
    accion: ActividadesUx.PrimaryAction,
    onAccion: () -> Unit,
    onAbrir: () -> Unit,
    iniciando: Boolean,
    iniciarError: String?,
    modifier: Modifier = Modifier,
    destino: NxPuntoMapa? = null,
    direccion: String? = null,
    posicion: NxPuntoMapa? = null,
    destacada: Boolean = false,
    /** El menú de orden; recibe «Cómo llegar» para llevarlo adentro y que la tarjeta tenga un solo botón a la derecha. */
    control: (@Composable (onComoLlegar: (() -> Unit)?) -> Unit)? = null,
    /** Tras pausar desde la tarjeta: la lista vuelve a cargar. */
    onPausado: () -> Unit = {},
) {
    // Maqueta v4 (Adam 21-12 05:44 «Exacto de eso hablo»; igual que iOS): tarjeta compacta, sin anillo ni franja de mapa. Icono de color,
    // línea de estado, título, cliente · folio; la evidencia con su barra; la acción verde y, si corre, «Pausar».
    val context = LocalContext.current
    val c = NxTheme.colors
    val lugar = InicioRules.lugar(a)
    val cargadoMs = remember(a) { NxReloj.ahoraMs() }
    var ahoraMs by remember(a) { mutableLongStateOf(NxReloj.ahoraMs()) }
    LaunchedEffect(a, a.enCurso) {
        while (a.enCurso == true) {
            delay(20_000)
            ahoraMs = NxReloj.ahoraMs()
        }
    }
    val segundos = InicioRules.segundosTrabajados(a, cargadoMs, ahoraMs)
    val pasos = InicioRules.avance(a)
    val sigue = InicioRules.pasosQueFaltan(a).firstOrNull()?.let { "Sigue: ${it.replaceFirstChar(Char::uppercase)}" }
    val evidencia = ActividadesPremiumRules.evidenciaLinea(a)
    val linea = ActividadesPremiumRules.lineaAhora(a, segundos)
    // «Atrasada» y «por vencer» en verde se contradecían.
    val colorLinea = when {
        a.semaforo?.trim()?.lowercase() == mx.nexara.mobile.nativeapp.ui.console.activities.ActivitySemaforo.ROJO -> c.dangerText
        a.enPausa == true || a.semaforo?.trim()?.lowercase() == mx.nexara.mobile.nativeapp.ui.console.activities.ActivitySemaforo.AMARILLO -> c.warningText
        else -> c.brandText
    }
    var pidiendoPausa by remember(a.id) { mutableStateOf(false) }
    val secundaria = listOfNotNull(lugar, a.anNumber?.takeIf { it.isNotBlank() }).joinToString(" · ")
    NxTarjetaVidrio(modifier = modifier, contentPadding = PaddingValues(14.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(
                    Modifier.weight(1f).clickable(role = Role.Button, onClick = onAbrir),
                    verticalAlignment = Alignment.Top,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado(ActividadesPremiumRules.dibujo(a), lado = 44.dp)
                    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Box(Modifier.size(7.dp).clip(CircleShape).background(colorLinea))
                            Text(
                                linea,
                                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold, fontFeatureSettings = "tnum"),
                                color = colorLinea,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            if (destacada) Text("Recién movida", style = MaterialTheme.typography.labelMedium, color = c.brandText)
                        }
                        Text(
                            a.titulo.orEmpty(),
                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold, fontSize = 16.sp),
                            color = c.fg,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                        if (secundaria.isNotEmpty()) {
                            Text(secundaria, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
                val llegar: (() -> Unit)? = destino?.let { { comoLlegar(context, it, lugar) } }
                if (control != null) {
                    control(llegar)
                } else if (llegar != null) {
                    IconButton(onClick = llegar) {
                        Icon(Icons.Filled.Navigation, contentDescription = "Cómo llegar a ${lugar ?: "la actividad"}", tint = c.brandText)
                    }
                }
            }
            if (evidencia != null) {
                Column(
                    Modifier.clearAndSetSemantics { contentDescription = listOfNotNull(evidencia, sigue).joinToString(", ") },
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(evidencia, style = MaterialTheme.typography.bodySmall, color = c.fg2, maxLines = 1)
                        Spacer(Modifier.weight(1f))
                        sigue?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.fg2, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                    }
                    val avance = pasos?.let { (hechos, total) -> if (total > 0) hechos.toFloat() / total else 0f } ?: 0f
                    Box(Modifier.fillMaxWidth().height(6.dp).clip(CircleShape).background(c.sunken)) {
                        if (avance > 0f) Box(Modifier.fillMaxWidth(avance.coerceIn(0.03f, 1f)).fillMaxHeight().clip(CircleShape).background(NxColors.Brand))
                    }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                NxBotonMarca(
                    text = accion.label,
                    onClick = onAccion,
                    loading = iniciando,
                    icon = iconoDeAccion(accion.kind, accion.label),
                    modifier = Modifier.weight(1f),
                )
                if (ActividadesPremiumRules.pausaEnTarjeta(a)) {
                    BotonPausar(onClick = { pidiendoPausa = true })
                }
            }
            iniciarError?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.dangerText) }
        }
    }
    if (pidiendoPausa) {
        PausarPropiaDialog(
            activityId = a.id,
            onDismiss = { pidiendoPausa = false },
            onDone = {
                pidiendoPausa = false
                onPausado()
            },
        )
    }
}

/** «Pausar» hundido y con filo, del mismo alto que la acción verde: está a la mano sin competirle (igual que iOS). */
@Composable
internal fun BotonPausar(onClick: () -> Unit, modifier: Modifier = Modifier) {
    val c = NxTheme.colors
    Row(
        modifier
            .heightIn(min = NxProfundidad.BotonAlto)
            .clip(NxShapes.Boton)
            .background(c.sunken)
            .border(1.dp, c.border, NxShapes.Boton)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
    ) {
        Icon(Icons.Outlined.Pause, contentDescription = null, tint = c.fg, modifier = Modifier.size(18.dp))
        Text("Pausar", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = c.fg, maxLines = 1)
    }
}

/** El anillo (tiempo por fuera, evidencia por dentro) con sus dos datos al lado; con letra grande se apilan. */
@Composable
internal fun AnilloConDatos(
    a: MyActivityItemDto,
    segundos: Long?,
    avance: Float?,
    pasos: Pair<Int, Int>?,
    sigue: String?,
    plan: String?,
    modifier: Modifier = Modifier,
    tamano: androidx.compose.ui.unit.Dp = 96.dp,
) {
    val c = NxTheme.colors
    val apilar = LocalDensity.current.fontScale >= 1.3f
    val lado = if (apilar) 148.dp else tamano
    val tiempoTexto = segundos?.let { InicioRules.tiempoCorrido(it) }
    val (cifra, unidad) = tiempoTexto?.let { NxAnilloMedidas.partirTiempo(it) }
        ?: ((InicioRules.horaDe(a.fechaInicio) ?: "—") to "programada")
    val lectura = (segundos?.let { "Llevas ${it / 60} minutos" } ?: "Programada") + (plan?.let { ". $it" } ?: "")
    val anillo: @Composable () -> Unit = {
        NxAnilloBrillo(
            avanceTiempo = avance,
            avanceEvidencia = pasos?.let { (hechos, total) -> if (total > 0) hechos.toFloat() / total else null },
            excedida = a.excedida == true,
            tamano = lado,
        ) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                    cifra,
                    style = MaterialTheme.typography.displaySmall.copy(
                        fontFeatureSettings = "tnum",
                        fontWeight = FontWeight.Bold,
                        fontSize = (lado.value * if (cifra.length > 3) 0.2f else 0.25f).sp,
                        lineHeight = (lado.value * if (cifra.length > 3) 0.24f else 0.3f).sp,
                    ),
                    color = c.fg,
                    maxLines = 1,
                )
                if (unidad.isNotEmpty()) Text(unidad, style = MaterialTheme.typography.labelMedium, color = c.fg2, maxLines = 1)
            }
        }
    }
    val datos: @Composable (Modifier) -> Unit = { m ->
        Column(m, verticalArrangement = Arrangement.spacedBy(10.dp)) {
            DatoDelAnilloPremium("TIEMPO", plan ?: if (segundos == null) "Programada" else "Sin plan", NxAnilloMedidas.Teal)
            pasos?.let { (hechos, total) ->
                DatoDelAnilloPremium("EVIDENCIA", "$hechos de $total pasos", NxAnilloMedidas.Cielo, sigue?.let { "Sigue: $it" })
            }
        }
    }
    if (apilar) {
        Column(
            modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = lectura },
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            anillo()
            datos(Modifier.fillMaxWidth())
        }
    } else {
        Row(
            modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = lectura },
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            anillo()
            datos(Modifier.weight(1f))
        }
    }
}

/** Un dato junto al anillo: etiqueta en mayúsculas, valor en negrita y una línea de apoyo, con la barra del color de su trazo. */
@Composable
internal fun DatoDelAnilloPremium(etiqueta: String, valor: String, color: Color, apoyo: String? = null) {
    val c = NxTheme.colors
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.height(androidx.compose.foundation.layout.IntrinsicSize.Min)) {
        Box(Modifier.width(3.dp).fillMaxHeight().clip(CircleShape).background(color))
        Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(etiqueta, style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.8.sp, fontWeight = FontWeight.SemiBold), color = c.fg2)
            Text(valor, style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold), color = c.fg, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (apoyo != null) Text(apoyo, style = MaterialTheme.typography.bodySmall, color = c.fg2, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** La franja de mapa de la protagonista: estado arriba, el lugar abajo y «Cómo llegar»; tocar el mapa abre «Cómo llegar». */
@Composable
private fun FranjaMapaActividad(
    destino: NxPuntoMapa,
    posicion: NxPuntoMapa?,
    lugar: String?,
    estado: String,
    tono: NxTone,
    onAbrir: () -> Unit,
    onComoLlegar: () -> Unit,
) {
    val c = NxTheme.colors
    val pines = remember(destino, posicion) {
        InicioMapaRules.puntosAhora(destino, posicion).map { p ->
            if (p == destino) NxPinMapa(p, NxPinTipo.LUGAR, titulo = lugar) else NxPinMapa(p, NxPinTipo.PROPIA, titulo = "Tu posición")
        }
    }
    val cerca = ActividadesPremiumRules.distanciaDeTi(posicion, destino)
    val descripcion = "Mapa${lugar?.let { ": $it" }.orEmpty()}${cerca?.let { ". $it" }.orEmpty()}. Toca para ${InicioMapaRules.etiquetaComoLlegar(lugar).replaceFirstChar { it.lowercase() }}"
    Box(Modifier.fillMaxWidth().height(AltoMapaProtagonista)) {
        NxMapaModulo(
            spec = NxMapaModuloSpec(pines = pines),
            modifier = Modifier.matchParentSize().clearAndSetSemantics { },
            relleno = PaddingValues(top = 38.dp, bottom = 36.dp),
        )
        Box(
            Modifier
                .matchParentSize()
                .clickable(onClickLabel = InicioMapaRules.TITULO_COMO_LLEGAR, role = Role.Button, onClick = onComoLlegar)
                .semantics { contentDescription = descripcion },
        )
        Row(
            Modifier.fillMaxWidth().padding(start = 10.dp, end = 10.dp, top = 8.dp).align(Alignment.TopStart),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            NxChipMapa(estado, Modifier.clickable(role = Role.Button, onClick = onAbrir), punto = tono.punto())
            Spacer(Modifier.weight(1f))
            if (cerca != null) NxChipMapa(cerca, Modifier.clearAndSetSemantics { })
        }
        Row(
            Modifier.fillMaxWidth().padding(start = 10.dp, end = 10.dp, bottom = 8.dp).align(Alignment.BottomStart),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (!lugar.isNullOrBlank()) {
                NxChipMapa(lugar, Modifier.weight(1f, fill = false).clearAndSetSemantics { }, icono = mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoLugarMapa)
            }
            Spacer(Modifier.weight(1f))
            NxChipMapa(InicioMapaRules.TITULO_COMO_LLEGAR, Modifier.clearAndSetSemantics { }, icono = Icons.Outlined.Navigation, color = c.brandText)
        }
    }
}

/** Abre «Cómo llegar» con las coordenadas (navegación por voz, mapas o navegador); nunca revienta. */
internal fun abrirComoLlegar(context: Context, punto: NxPuntoMapa, lugar: String?) {
    val uris = listOf(InicioMapaRules.uriNavegacion(punto), InicioMapaRules.uriGeo(punto, lugar), InicioMapaRules.uriWeb(punto))
    for (uri in uris) {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(uri)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (runCatching { context.startActivity(intent) }.isSuccess) return
    }
}
