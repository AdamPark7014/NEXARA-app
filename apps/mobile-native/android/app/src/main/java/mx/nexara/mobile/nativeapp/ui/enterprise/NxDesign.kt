package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredHeight
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBackIos
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Sistema único de las apps NEXARA (capataz, 03-12-2026): las medidas, las formas y los
 * componentes que usan TODAS las pantallas. Una pantalla no inventa su chip, su tarjeta ni su
 * encabezado: usa estos. Los colores salen de [NxColors] (tokens, claro y oscuro).
 */

/**
 * Las formas del sistema: campo 8 · botón 16 (UNO solo para principal, secundario, tonal, de texto y acción de la barra) ·
 * tarjeta y grupo 20 (UNO solo, también la hoja) · píldora (chips e insignias). Ola 1 de UI/UX de teléfono, 19-12-2026.
 */
object NxShapes {
    val Field = RoundedCornerShape(14.dp)
    /** Radio de TODOS los botones. */
    val Boton = RoundedCornerShape(16.dp)
    val Button = RoundedCornerShape(12.dp)
    /** Antes era el del principal; ahora es el mismo de todos ([Boton]). */
    val BotonPrincipal = Boton
    /** Radio único de tarjeta, grupo de filas y hoja. */
    val Card = RoundedCornerShape(22.dp)
    val Pill = RoundedCornerShape(percent = 50)
}

/** Medidas fijas del sistema. */
object NxMedidas {
    /** Margen lateral de todas las pantallas, incluido Chat. */
    val MargenLateral = 16.dp

    /** Entre tarjetas de una lista. */
    val EntreTarjetas = 12.dp

    /** Entre secciones. */
    val EntreSecciones = 20.dp

    /** Objetivo táctil mínimo en Android. */
    val Tactil = 48.dp

    /** Alto visible de un chip de filtro (el área táctil sigue en [Tactil]). */
    val AltoChip = 34.dp

    /** Alto del botón primario. */
    val AltoBoton = 50.dp

    /** Ancho del degradado al borde de un carrusel de chips. */
    val DegradadoCarrusel = 24.dp

    /** Círculo mínimo de la insignia de la campana (una cifra). */
    val InsigniaCampana = 18.dp

    /** Alto de la barra inferior de las listas con botón flotante: espacio para que no tape la última fila. */
    val RellenoFab = 96.dp
}

// ── Tarjeta ─────────────────────────────────────────────────────────────────

/**
 * El relieve de una superficie sobre el fondo de la página (Ola 1 de UI/UX, punto 7: «sombra sutil, sin cuadrícula»): en claro una
 * sombra de 1 dp (antes cada tarjeta llevaba un filo gris y, apiladas, hacían una cuadrícula); en oscuro, donde la sombra no se ve,
 * el filo de 1 px de siempre. Una sola función para [NxCard], la tira de cifras y lo que quiera subir del fondo.
 */
@Composable
fun Modifier.nxRelieve(shape: androidx.compose.ui.graphics.Shape): Modifier =
    if (NxTheme.colors.isDark) {
        this.border(1.dp, NxColors.Border, shape)
    } else {
        this.shadow(
            elevation = 1.dp,
            shape = shape,
            clip = false,
            ambientColor = Color.Black.copy(alpha = 0.10f),
            spotColor = Color.Black.copy(alpha = 0.10f),
        )
    }

/**
 * La tarjeta: superficie, radio único [NxShapes.Card] y relieve sutil ([nxRelieve]) sin filo gris. Una sola señal de estado
 * dentro (un chip), no franja + borde + punto. Quien pasa [borderColor] (el aviso ámbar, el error) conserva su filo de 1 px.
 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
fun NxCard(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    color: Color = NxColors.Card,
    borderColor: Color = Color.Unspecified,
    contentPadding: PaddingValues = PaddingValues(16.dp),
    /** Pulsación larga (p. ej. marcar favorito sin gastar un botón por fila). Requiere [onClick]. */
    onLongClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val oscuro = NxTheme.colors.isDark
    val conFilo = borderColor != Color.Unspecified || oscuro
    val borde = if (conFilo) BorderStroke(1.dp, if (borderColor == Color.Unspecified) NxColors.Border else borderColor) else null
    val sombra = if (conFilo) 0.dp else 1.dp
    if (onClick != null && onLongClick != null) {
        Surface(
            modifier = modifier
                .fillMaxWidth()
                .clip(NxShapes.Card)
                .combinedClickable(onClick = onClick, onLongClick = onLongClick),
            shape = NxShapes.Card,
            color = color,
            border = borde,
            shadowElevation = sombra,
        ) {
            Column(Modifier.padding(contentPadding), content = content)
        }
    } else if (onClick != null) {
        Surface(
            onClick = onClick,
            modifier = modifier.fillMaxWidth(),
            shape = NxShapes.Card,
            color = color,
            border = borde,
            shadowElevation = sombra,
        ) {
            Column(Modifier.padding(contentPadding), content = content)
        }
    } else {
        Surface(
            modifier = modifier.fillMaxWidth(),
            shape = NxShapes.Card,
            color = color,
            border = borde,
            shadowElevation = sombra,
        ) {
            Column(Modifier.padding(contentPadding), content = content)
        }
    }
}

// ── Barra de título ─────────────────────────────────────────────────────────

/**
 * La campana: UN solo hueco de 48 dp en todas las pantallas raíz (el glifo de 24 queda a 16 del borde
 * dentro de la barra de título) y la MISMA insignia: un círculo rojo en la esquina superior derecha del
 * hueco, fuera del trazo de la campana, con el conteo en 12 blanco. En las pantallas de detalle no va.
 */
@Composable
fun NxBellButton(
    unreadCount: Int,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val descripcion = if (unreadCount > 0) "Notificaciones, $unreadCount sin leer" else "Notificaciones"
    Box(
        modifier = modifier
            .size(NxMedidas.Tactil)
            .semantics { contentDescription = descripcion },
    ) {
        // El toque y su onda van recortados en círculo; la insignia va FUERA de ese recorte (si no, la
        // esquina del círculo le muerde la forma).
        Box(
            modifier = Modifier
                .matchParentSize()
                .clip(CircleShape)
                .clickable(role = Role.Button, onClick = onClick),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                Icons.Outlined.Notifications,
                contentDescription = null,
                tint = NxColors.Slate,
                modifier = Modifier.size(24.dp),
            )
        }
        if (unreadCount > 0) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(top = 2.dp)
                    .defaultMinSize(minWidth = NxMedidas.InsigniaCampana, minHeight = NxMedidas.InsigniaCampana)
                    .clip(CircleShape)
                    .background(NxColors.Danger)
                    .padding(horizontal = 4.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    if (unreadCount > 99) "99+" else unreadCount.toString(),
                    fontSize = 13.sp,
                    lineHeight = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = Color.White,
                    maxLines = 1,
                )
            }
        }
    }
}

/**
 * La barra de título de las pantallas de detalle y de formulario. Es la MISMA fila que la cabecera de las pestañas
 * ([NxLargeTopBar] ya colapsada): misma fuente (seminegrita 22), misma posición del título y de las acciones, 56 dp. Con la
 * tinta de un módulo ([LocalNxModulo]) el fondo es el suave del módulo (Ola 1 de UI/UX, 19-12-2026, puntos 1 y 2).
 */
@Composable
fun NxTopBar(
    title: String,
    modifier: Modifier = Modifier,
    onBack: (() -> Unit)? = null,
    unreadCount: Int = 0,
    onBell: (() -> Unit)? = null,
    /** Identidad del módulo (capataz 13-12): su ícono en un cuadro de su color, junto al título. */
    moduloIcono: androidx.compose.ui.graphics.vector.ImageVector? = null,
    moduloColor: Color? = null,
    moduloClave: String? = null,
    actions: @Composable RowScope.() -> Unit = {},
) {
    NxFilaDeCabecera(
        titulo = title,
        tamTitulo = NxCabeceraMedidas.TituloChico,
        alto = NxCabeceraMedidas.Colapsada,
        modifier = modifier,
        onBack = onBack,
        moduloIcono = moduloIcono,
        moduloColor = moduloColor,
        moduloClave = moduloClave,
        divisor = true,
        acciones = {
            actions()
            if (onBell != null) NxBellButton(unreadCount = unreadCount, onClick = onBell)
        },
    )
}

/**
 * `true` cuando el contenido de abajo va centrado con tope ([nxTopeLegible]): el título y sus acciones se alinean con esa columna
 * en vez de quedarse pegados a las orillas de la tableta (el fondo y la línea sí cruzan toda la pantalla).
 */
val LocalNxCabeceraConTope = androidx.compose.runtime.staticCompositionLocalOf { false }

/**
 * La fila única de todas las cabeceras: [back] · [tile del módulo] · título · acciones. [NxTopBar] y [NxLargeTopBar] solo
 * cambian el tamaño del título y el alto; el resto (fuente, márgenes, color, divisor) es idéntico.
 */
@Composable
internal fun NxFilaDeCabecera(
    titulo: String,
    tamTitulo: Float,
    alto: Dp,
    modifier: Modifier = Modifier,
    onBack: (() -> Unit)? = null,
    moduloIcono: androidx.compose.ui.graphics.vector.ImageVector? = null,
    moduloColor: Color? = null,
    /** Clave del módulo: su dibujo de color va junto al título, el mismo de la cuadrícula de Módulos. */
    moduloClave: String? = null,
    divisor: Boolean = true,
    acciones: (@Composable RowScope.() -> Unit)? = null,
) {
    // Sobre la luz de fondo de la app la cabecera es transparente (maqueta v4); en una ventana aparte lleva la superficie lisa.
    Column(modifier.nxFondoDePantalla()) {
        Row(
            Modifier
                .windowInsetsPadding(WindowInsets.statusBars)
                .fillMaxWidth()
                .then(if (LocalNxCabeceraConTope.current) Modifier.nxTopeLegible() else Modifier)
                .height(alto)
                .padding(start = if (onBack != null) 4.dp else NxMedidas.MargenLateral, end = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (onBack != null) {
                IconButton(onClick = onBack, modifier = Modifier.size(NxMedidas.Tactil)) {
                    Icon(Icons.AutoMirrored.Outlined.ArrowBackIos, contentDescription = "Volver", tint = NxTheme.colors.brandText, modifier = Modifier.padding(start = 6.dp).size(20.dp))
                }
            }
            if (moduloIcono != null && NxIconoColor.tiene(moduloClave)) {
                NxIconoColorCuadro(moduloClave.orEmpty(), lado = 34.dp)
                Spacer(Modifier.width(10.dp))
            } else if (moduloIcono != null && moduloColor != null) {
                Box(
                    modifier = Modifier.size(32.dp).background(moduloColor, RoundedCornerShape(10.dp)),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(moduloIcono, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
                }
                Spacer(Modifier.width(12.dp))
            }
            Text(
                titulo,
                modifier = Modifier
                    .weight(1f)
                    .padding(end = 8.dp)
                    .semantics { heading() },
                // La misma fuente en todas las cabeceras: la de los títulos (antes la grande salía en Roboto).
                style = MaterialTheme.typography.titleLarge,
                fontSize = tamTitulo.sp,
                lineHeight = (tamTitulo * 1.25f).sp,
                color = NxColors.Slate,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            acciones?.invoke(this)
        }
        if (divisor) HorizontalDivider(color = NxColors.BorderSubtle, thickness = 1.dp)
    }
}

// ── Recargar tirando ────────────────────────────────────────────────────────

/**
 * Tirar para recargar sin que el indicador tape el título: el círculo solo aparece cuando la
 * persona tira de la lista. Las cargas que hace la pantalla sola (al abrir, cada minuto) no
 * dibujan nada encima del encabezado; se ven como esqueleto o con los datos ya puestos.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NxPullToRefreshBox(
    isRefreshing: Boolean,
    onRefresh: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable BoxScope.() -> Unit,
) {
    var tiroLaPersona by remember { mutableStateOf(false) }
    LaunchedEffect(isRefreshing) {
        if (!isRefreshing) tiroLaPersona = false
    }
    NxAlSalirLaCola { onRefresh() }
    PullToRefreshBox(
        isRefreshing = isRefreshing && tiroLaPersona,
        onRefresh = {
            tiroLaPersona = true
            onRefresh()
        },
        modifier = modifier,
        content = content,
    )
}

// ── Chips de filtro ─────────────────────────────────────────────────────────

/**
 * Chip de filtro: píldora de 36 dp visibles con área táctil de 48. Seleccionado = relleno
 * `brand-soft`, texto `brand-text` y borde `brand`; sin seleccionar = superficie y borde `border`.
 * Un solo estilo para toda la app (reemplaza al `FilterChip` de Material y a las pastillas a mano).
 */
/**
 * Relleno de los controles sin marco (chips de filtro, buscador): un gris un paso MÁS HONDO que el fondo de la página en claro (#E6EAF0 sobre
 * #F3F5F9, y sobre el blanco de las tarjetas) y la superficie elevada en oscuro. `sunken` en claro es más clara que el fondo y el control desaparecía.
 */
@Composable
fun nxRelleno(): Color = if (NxTheme.colors.isDark) NxTheme.colors.sunken else Color(0xFFE6EAF0)

@Composable
fun NxFilterChip(
    selected: Boolean,
    onClick: () -> Unit,
    label: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    leadingIcon: (@Composable () -> Unit)? = null,
    trailingIcon: (@Composable () -> Unit)? = null,
) {
    val c = NxTheme.colors
    // Maqueta v4 (24-12-2026), igual que iPhone y en todos los módulos: pastilla de tarjeta con filo fino; la elegida, en tinta.
    val fondo = if (selected) c.fg else c.card
    val borde = if (selected) Color.Transparent else c.border
    val texto = if (selected) c.surface else c.fg
    val fuente = remember { MutableInteractionSource() }
    Box(
        modifier = modifier
            .heightIn(min = NxMedidas.Tactil)
            .nxPresion(fuente)
            .selectable(
                selected = selected,
                enabled = enabled,
                role = Role.Tab,
                interactionSource = fuente,
                indication = androidx.compose.material3.ripple(bounded = false),
                onClick = onClick,
            ),
        contentAlignment = Alignment.Center,
        // El ancho mínimo de afuera llega a la pastilla: con `weight(1f)` o `fillMaxWidth()` (gasolina E ¼ ½ ¾ F, montos de viáticos) la pastilla
        // llena su lugar en vez de quedar como un círculo chico al centro. En un carrusel el mínimo es 0 y la pastilla mide lo que su texto.
        propagateMinConstraints = true,
    ) {
        Row(
            modifier = Modifier
                // Alto FIJO de 34 (el área táctil de 48 la da la caja de afuera): con alto mínimo cada chip medía distinto (37 a 42) según su texto.
                // `required`: el mínimo de 48 que baja de la caja no la estira; la caja la centra.
                .requiredHeight(NxMedidas.AltoChip)
                .clip(NxShapes.Pill)
                .background(fondo)
                .border(1.dp, borde, NxShapes.Pill)
                .padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
        ) {
            androidx.compose.runtime.CompositionLocalProvider(
                androidx.compose.material3.LocalContentColor provides if (enabled) texto else c.fg4,
                androidx.compose.material3.LocalTextStyle provides MaterialTheme.typography.labelMedium.copy(
                    fontWeight = FontWeight.SemiBold,
                ),
            ) {
                leadingIcon?.invoke()
                label()
                trailingIcon?.invoke()
            }
        }
    }
}

/**
 * Carrusel de chips: primer chip alineado al margen de 16 y, si hay más a la derecha, un degradado
 * de 24 en el borde que avisa que se desliza. Reemplaza a todo `Row(horizontalScroll)` de filtros.
 *
 * El degradado se PINTA sobre la fila (`drawWithContent`), no es otro nodo: no cambia la medida de la
 * fila ni se estira dentro de un `Column`. Borra el borde en vez de pintarlo de un color: con el fondo
 * de página en degradado, el color liso se veía como un rectángulo blanco. Se lee `canScrollForward` en la fase de dibujo: al llegar al final el degradado se va.
 */
@Composable
fun NxChipCarousel(
    modifier: Modifier = Modifier,
    contentPadding: PaddingValues = PaddingValues(horizontal = NxMedidas.MargenLateral),
    desvanece: Boolean = true,
    sangrado: Dp = 0.dp,
    content: @Composable RowScope.() -> Unit,
) {
    val scroll = rememberScrollState()
    Row(
        modifier = modifier
            .nxSangrado(sangrado)
            .fillMaxWidth()
            .then(if (desvanece) Modifier.nxDesvaneceSiSigue(scroll) else Modifier)
            .horizontalScroll(scroll)
            .padding(contentPadding),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        androidx.compose.runtime.CompositionLocalProvider(LocalNxFilaDeChips provides scroll) { content() }
    }
}

/** Si la fila sigue hacia la derecha, su borde se desvanece: un texto cortado en seco parece un error. Va ANTES de `horizontalScroll`. */
internal fun Modifier.nxDesvaneceSiSigue(scroll: androidx.compose.foundation.ScrollState): Modifier = drawWithContent {
    if (!scroll.canScrollForward) {
        drawContent()
        return@drawWithContent
    }
    // Capa propia: el borde se vuelve transparente y se ve el fondo que haya, liso o con degradado.
    // Se abre a mano: `graphicsLayer(Offscreen)` no la hace en un lienzo por software.
    val lienzo = drawContext.canvas
    lienzo.saveLayer(androidx.compose.ui.geometry.Rect(0f, 0f, size.width, size.height), androidx.compose.ui.graphics.Paint())
    drawContent()
    val w = NxMedidas.DegradadoCarrusel.toPx().coerceAtMost(size.width)
    val x0 = size.width - w
    drawRect(
        brush = Brush.horizontalGradient(colors = listOf(Color.Black, Color.Transparent), startX = x0, endX = size.width),
        topLeft = androidx.compose.ui.geometry.Offset(x0, 0f),
        size = androidx.compose.ui.geometry.Size(w, size.height),
        blendMode = androidx.compose.ui.graphics.BlendMode.DstIn,
    )
    lienzo.restore()
}

/** Lo que sube bajo la hora se desvanece en vez de cortarse en seco a media letra (iPhone ya lo hacía). Va en la lista. */
internal fun Modifier.nxDesvaneceArriba(lista: androidx.compose.foundation.lazy.LazyListState, hora: Dp = 0.dp): Modifier = drawWithContent {
    if (!lista.canScrollBackward) {
        drawContent()
        return@drawWithContent
    }
    val lienzo = drawContext.canvas
    lienzo.saveLayer(androidx.compose.ui.geometry.Rect(0f, 0f, size.width, size.height), androidx.compose.ui.graphics.Paint())
    drawContent()
    // Ya bajo la hora ([hora]: lo que ocupa la barra del sistema), donde se ve.
    val y0 = hora.toPx()
    val h = (y0 + NxMedidas.DegradadoCarrusel.toPx()).coerceAtMost(size.height)
    drawRect(
        brush = Brush.verticalGradient(colors = listOf(Color.Transparent, Color.Black), startY = y0, endY = h),
        size = androidx.compose.ui.geometry.Size(size.width, h),
        blendMode = androidx.compose.ui.graphics.BlendMode.DstIn,
    )
    lienzo.restore()
}

/**
 * En la tableta el contenido termina antes de la barra de gestos: sus últimos [alto] se desvanecen en vez de rebanar una tarjeta a
 * cuchillo. Solo esa orilla va en capa propia, para no tocar los mapas.
 */
internal fun Modifier.nxDesvaneceAbajo(alto: Dp = 14.dp): Modifier = drawWithContent {
    val h = alto.toPx().coerceAtMost(size.height)
    val y0 = size.height - h
    val lienzo = drawContext.canvas
    lienzo.save()
    lienzo.clipRect(0f, 0f, size.width, y0)
    drawContent()
    lienzo.restore()
    lienzo.save()
    lienzo.clipRect(0f, y0, size.width, size.height)
    lienzo.saveLayer(androidx.compose.ui.geometry.Rect(0f, y0, size.width, size.height), androidx.compose.ui.graphics.Paint())
    drawContent()
    drawRect(
        brush = Brush.verticalGradient(colors = listOf(Color.Black, Color.Transparent), startY = y0, endY = size.height),
        topLeft = androidx.compose.ui.geometry.Offset(0f, y0),
        size = androidx.compose.ui.geometry.Size(size.width, h),
        blendMode = androidx.compose.ui.graphics.BlendMode.DstIn,
    )
    lienzo.restore()
    lienzo.restore()
}

/**
 * Saca un hijo del margen horizontal de su contenedor ([margen] por lado): la fila llega al borde de
 * la pantalla aunque la lista tenga relleno. El contenido se sigue alineando con el margen si se
 * le da ese mismo relleno interno.
 */
fun Modifier.nxSangrado(margen: Dp): Modifier =
    if (margen == 0.dp) {
        this
    } else {
        this.layout { medible, restricciones ->
            val extra = margen.roundToPx() * 2
            val ancho = if (restricciones.hasBoundedWidth) restricciones.maxWidth + extra else restricciones.minWidth
            val colocable = medible.measure(restricciones.copy(minWidth = ancho, maxWidth = ancho))
            layout(restricciones.maxWidth.coerceAtMost(colocable.width), colocable.height) {
                colocable.place(-extra / 2, 0)
            }
        }
    }

// ── Encabezado de sección ───────────────────────────────────────────────────

/**
 * Encabezado de sección: título 19 seminegrita y, si hace falta, subtítulo 13 en gris de apoyo.
 * Un contador va DENTRO del texto («Pendientes · 6»), nunca como número suelto a la derecha.
 */
@Composable
fun NxSectionTitle(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    trailing: (@Composable () -> Unit)? = null,
) {
    Row(
        // 4 dp adentro de la tarjeta, como `NxSeccionMaqueta` y como iPhone: todos los títulos de sección caen en la misma línea.
        modifier = modifier.fillMaxWidth().padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                title,
                style = MaterialTheme.typography.titleMedium.copy(fontSize = 19.sp),
                color = NxColors.Slate,
                modifier = Modifier.semantics { heading() },
            )
            subtitle?.takeIf { it.isNotBlank() }?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
        }
        trailing?.invoke()
    }
}

/** «Pendientes · 6»: el título con su recuento adentro. */
fun nxTituloConRecuento(titulo: String, cantidad: Int?): String =
    if (cantidad == null) titulo else "$titulo · $cantidad"

// ── Chip de estado ──────────────────────────────────────────────────────────

/** Texto del chip sobre su fondo `*-bg`, AA en claro y en oscuro. */
@Composable
fun NxTone.texto(): Color = when (this) {
    NxTone.Neutral -> NxColors.NeutralText
    NxTone.Success -> NxColors.SuccessText
    NxTone.Warning -> NxColors.WarningText
    NxTone.Danger -> NxColors.DangerText
    NxTone.Info -> NxColors.InfoText
    // El verde de marca siempre, también dentro de un módulo: igual que iPhone (24-12-2026).
    NxTone.Brand -> NxTheme.colors.brandText
}

/** Relleno fuerte del tono: solo para puntos y fondos, nunca para texto chico. */
@Composable
fun NxTone.punto(): Color = when (this) {
    NxTone.Neutral -> NxColors.Muted
    NxTone.Success -> NxColors.Success
    NxTone.Warning -> NxColors.Warning
    NxTone.Danger -> NxColors.Danger
    NxTone.Info -> NxColors.Info
    NxTone.Brand -> NxTheme.colors.brand
}

/** Fondo suave del tono (`*-bg`). */
@Composable
fun NxTone.fondo(): Color = when (this) {
    NxTone.Neutral -> NxColors.NeutralSoft
    NxTone.Success -> NxColors.SuccessSoft
    NxTone.Warning -> NxColors.WarningSoft
    NxTone.Danger -> NxColors.DangerSoft
    NxTone.Info -> NxColors.InfoSoft
    NxTone.Brand -> NxTheme.colors.brandSoft
}

/** Espaciador vertical con las medidas del sistema. */
@Composable
fun NxGap(alto: Dp = NxMedidas.EntreTarjetas) {
    Spacer(Modifier.height(alto))
}

/** Descripción de accesibilidad de un conteo: «Todos, 10». */
fun Modifier.nxDescripcion(texto: String): Modifier = semantics { contentDescription = texto }

/** Cuadro de 48 dp tocable, para íconos chicos (estrella, ⋮, flechas de mes) con glifo pequeño. */
@Composable
fun NxTactil(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    descripcion: String? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    Box(
        modifier = modifier
            .size(NxMedidas.Tactil)
            .clip(CircleShape)
            .clickable(role = Role.Button, onClick = onClick)
            .then(if (descripcion != null) Modifier.nxDescripcion(descripcion) else Modifier),
        contentAlignment = Alignment.Center,
        content = content,
    )
}
