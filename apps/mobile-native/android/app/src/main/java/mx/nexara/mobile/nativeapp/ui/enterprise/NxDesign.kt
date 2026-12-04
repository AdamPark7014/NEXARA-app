package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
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

/** Cuatro formas, nada más: campo 8 · botón 12 · tarjeta 16 · píldora (chips e insignias). */
object NxShapes {
    val Field = RoundedCornerShape(8.dp)
    val Button = RoundedCornerShape(12.dp)
    val Card = RoundedCornerShape(16.dp)
    val Pill = RoundedCornerShape(percent = 50)
}

/** Medidas fijas del sistema. */
object NxMedidas {
    /** Margen lateral de todas las pantallas, incluido Chat. */
    val MargenLateral = 16.dp

    /** Entre tarjetas de una lista. */
    val EntreTarjetas = 12.dp

    /** Entre secciones. */
    val EntreSecciones = 24.dp

    /** Objetivo táctil mínimo en Android. */
    val Tactil = 48.dp

    /** Alto visible de un chip de filtro (el área táctil sigue en [Tactil]). */
    val AltoChip = 36.dp

    /** Alto del botón primario. */
    val AltoBoton = 50.dp

    /** Ancho del degradado al borde de un carrusel de chips. */
    val DegradadoCarrusel = 24.dp
}

// ── Tarjeta ─────────────────────────────────────────────────────────────────

/**
 * La tarjeta: superficie, radio 16, borde de 1 px y SIN sombra difusa. Una sola señal de
 * estado dentro (un chip), no franja + borde + punto.
 */
@Composable
fun NxCard(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    color: Color = NxColors.Card,
    borderColor: Color = NxColors.Border,
    contentPadding: PaddingValues = PaddingValues(16.dp),
    content: @Composable ColumnScope.() -> Unit,
) {
    val borde = BorderStroke(1.dp, borderColor)
    if (onClick != null) {
        Surface(
            onClick = onClick,
            modifier = modifier.fillMaxWidth(),
            shape = NxShapes.Card,
            color = color,
            border = borde,
        ) {
            Column(Modifier.padding(contentPadding), content = content)
        }
    } else {
        Surface(
            modifier = modifier.fillMaxWidth(),
            shape = NxShapes.Card,
            color = color,
            border = borde,
        ) {
            Column(Modifier.padding(contentPadding), content = content)
        }
    }
}

// ── Barra de título ─────────────────────────────────────────────────────────

/**
 * La campana: SIEMPRE el mismo ícono de contorno y la misma insignia numérica, 48 dp de área
 * táctil. Va solo en las pantallas raíz; en las de detalle no hay campana.
 */
@Composable
fun NxBellButton(
    unreadCount: Int,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val descripcion = if (unreadCount > 0) "Notificaciones, $unreadCount sin leer" else "Notificaciones"
    IconButton(
        onClick = onClick,
        modifier = modifier.size(NxMedidas.Tactil),
    ) {
        BadgedBox(
            badge = {
                if (unreadCount > 0) {
                    Badge(
                        containerColor = NxColors.Danger,
                        contentColor = androidx.compose.ui.graphics.Color.White,
                    ) { Text(if (unreadCount > 99) "99+" else unreadCount.toString(), fontSize = 12.sp) }
                }
            },
        ) {
            Icon(
                Icons.Outlined.Notifications,
                contentDescription = descripcion,
                tint = NxColors.Slate,
            )
        }
    }
}

/**
 * La barra de título: UNA sola. Título 22 seminegrita a la izquierda, flecha de volver en
 * detalle, campana con insignia solo en pantallas raíz, y un divisor neutro de 1 px
 * (sin la franja de colores).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NxTopBar(
    title: String,
    modifier: Modifier = Modifier,
    onBack: (() -> Unit)? = null,
    unreadCount: Int = 0,
    onBell: (() -> Unit)? = null,
    actions: @Composable RowScope.() -> Unit = {},
) {
    Column(modifier) {
        TopAppBar(
            title = {
                Text(
                    title,
                    style = MaterialTheme.typography.titleLarge,
                    color = NxColors.Slate,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.semantics { heading() },
                )
            },
            navigationIcon = {
                if (onBack != null) {
                    IconButton(onClick = onBack, modifier = Modifier.size(NxMedidas.Tactil)) {
                        Icon(
                            Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = "Volver",
                            tint = NxColors.Slate,
                        )
                    }
                }
            },
            actions = {
                actions()
                if (onBell != null) NxBellButton(unreadCount = unreadCount, onClick = onBell)
            },
            colors = TopAppBarDefaults.topAppBarColors(
                containerColor = NxColors.Surface,
                scrolledContainerColor = NxColors.Surface,
                titleContentColor = NxColors.Slate,
                navigationIconContentColor = NxColors.Slate,
                actionIconContentColor = NxColors.Slate,
            ),
        )
        HorizontalDivider(color = NxColors.Border, thickness = 1.dp)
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
    val fondo = if (selected) c.brandSoft else c.card
    val borde = if (selected) c.brand else c.border
    val texto = if (selected) c.brandText else c.fg2
    Box(
        modifier = modifier
            .heightIn(min = NxMedidas.Tactil)
            .selectable(selected = selected, enabled = enabled, role = Role.Tab, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Row(
            modifier = Modifier
                .defaultMinSize(minHeight = NxMedidas.AltoChip)
                .clip(NxShapes.Pill)
                .background(fondo)
                .border(1.dp, borde, NxShapes.Pill)
                .padding(horizontal = 14.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            androidx.compose.runtime.CompositionLocalProvider(
                androidx.compose.material3.LocalContentColor provides if (enabled) texto else c.fg4,
                androidx.compose.material3.LocalTextStyle provides MaterialTheme.typography.labelMedium.copy(
                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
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
 */
@Composable
fun NxChipCarousel(
    modifier: Modifier = Modifier,
    contentPadding: PaddingValues = PaddingValues(horizontal = NxMedidas.MargenLateral),
    fade: Color = NxColors.Surface,
    sangrado: Dp = 0.dp,
    content: @Composable RowScope.() -> Unit,
) {
    val scroll = rememberScrollState()
    Box(modifier.nxSangrado(sangrado).fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(scroll)
                .padding(contentPadding),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
            content = content,
        )
        if (scroll.canScrollForward) {
            Box(
                Modifier
                    .align(Alignment.CenterEnd)
                    .width(NxMedidas.DegradadoCarrusel)
                    // matchParentSize, no fillMaxHeight: el degradado no debe estirar la fila dentro de un Column.
                    .matchParentSize()
                    .background(Brush.horizontalGradient(listOf(Color.Transparent, fade))),
            )
        }
    }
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
 * Encabezado de sección: título 17 seminegrita y, si hace falta, subtítulo 13 en gris de apoyo.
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
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                title,
                style = MaterialTheme.typography.titleMedium,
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
    NxTone.Brand -> NxColors.BrandDark
}

/** Relleno fuerte del tono: solo para puntos y fondos, nunca para texto chico. */
@Composable
fun NxTone.punto(): Color = when (this) {
    NxTone.Neutral -> NxColors.Muted
    NxTone.Success -> NxColors.Success
    NxTone.Warning -> NxColors.Warning
    NxTone.Danger -> NxColors.Danger
    NxTone.Info -> NxColors.Info
    NxTone.Brand -> NxColors.Brand
}

/** Fondo suave del tono (`*-bg`). */
@Composable
fun NxTone.fondo(): Color = when (this) {
    NxTone.Neutral -> NxColors.NeutralSoft
    NxTone.Success -> NxColors.SuccessSoft
    NxTone.Warning -> NxColors.WarningSoft
    NxTone.Danger -> NxColors.DangerSoft
    NxTone.Info -> NxColors.InfoSoft
    NxTone.Brand -> NxColors.BrandSoft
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
