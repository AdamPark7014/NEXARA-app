package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Las piezas «densas» del panel: la tira de cifras, el estado como punto y
 * palabra, la barra única de filtros y el control segmentado.
 *
 * Existen porque el contrato de diseño que aprobó el dueño (`.ai/DISENO-FINANZAS.md`)
 * pide exactamente esto y la app no lo tenía: las pantallas resolvían cada caso
 * a mano con cajas dentro de cajas, pastillas rellenas y rejillas de tarjetas
 * con sombra. Están en `ui/enterprise` porque las comparten Actividades y
 * Asistencias; la lógica de QUÉ cifras se pintan vive aparte, en [NxMetric] y en
 * las reglas de cada pantalla, y se prueba en la JVM.
 */

/**
 * Tokens del panel que el resto de la app lee con el nombre de antes. Siguen el tema (claro u
 * oscuro) porque salen de [NxColors], que lee [NxTokens]; no hay colores propios aquí.
 */
object NxUi {
    /** `--ui-border`: borde por defecto de tarjeta, campo y botón secundario. */
    val Border: Color @Composable @ReadOnlyComposable get() = NxColors.Border

    /** `--ui-border-subtle`: separadores internos (entre filas, entre celdas). */
    val BorderSubtle: Color @Composable @ReadOnlyComposable get() = NxColors.BorderSubtle

    /** `--ui-border-strong`: divisor de sección, borde exterior. */
    val BorderStrong: Color @Composable @ReadOnlyComposable get() = NxColors.BorderStrong

    /** `--ui-surface-2`: superficie hundida (encabezado de tabla, campo de solo lectura). */
    val Sunken: Color @Composable @ReadOnlyComposable get() = NxColors.Sunken

    /** `--ui-fg-2`: texto secundario que SÍ hay que leer (no es `--ui-fg-3`). */
    val Fg2: Color @Composable @ReadOnlyComposable get() = NxColors.Fg2

    /** Campo y chip cuadrado. */
    val Radius = 8.dp

    /** Tarjeta: el radio único (igual que [NxShapes.Card]). */
    val RadiusLg = 20.dp

    /** Alto visible de un control denso. */
    val ControlH = 36.dp

    /** Zona táctil mínima en Android. */
    val TouchH = 48.dp
}

// ── Tira de cifras (regla 1 y regla 7) ───────────────────────────────────────

/**
 * Una sola caja con divisiones internas: etiqueta pequeña, cifra grande, pista.
 * No es una rejilla de tarjetas con sombra ni lleva minigráfica.
 *
 * Con la lista vacía **no dibuja nada** (regla 7: una fila de ceros no informa).
 * Quien la llama no tiene que acordarse de comprobarlo.
 *
 * Si [onSelect] viene, cada celda filtra la vista en el sitio y la seleccionada
 * se marca; es la misma celda, no un control extra debajo.
 */
@Composable
fun NxMetricStrip(
    items: List<NxMetric>,
    modifier: Modifier = Modifier,
    seleccion: String? = null,
    onSelect: ((String) -> Unit)? = null,
) {
    if (items.isEmpty()) return
    // En un teléfono, más de tres celdas en fila dejan las cifras sin sitio.
    val columnas = if (items.size >= 4) 2 else items.size
    val shape = NxShapes.Card
    Column(
        modifier = modifier
            .fillMaxWidth()
            .nxRelieve(shape)
            .clip(shape)
            .background(NxColors.Card),
    ) {
        items.chunked(columnas).forEachIndexed { fila, celdas ->
            if (fila > 0) HorizontalDivider(color = NxColors.BorderSubtle)
            Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
                celdas.forEachIndexed { i, metric ->
                    if (i > 0) VerticalDivider(color = NxColors.BorderSubtle)
                    NxMetricCell(
                        metric = metric,
                        modifier = Modifier.weight(1f),
                        activa = seleccion != null && seleccion == metric.clave,
                        onSelect = onSelect,
                    )
                }
                // Hueco de la última fila incompleta: sin borde, para no fingir una celda.
                repeat(columnas - celdas.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

@Composable
private fun NxMetricCell(
    metric: NxMetric,
    modifier: Modifier,
    activa: Boolean,
    onSelect: ((String) -> Unit)?,
) {
    val clickable = if (onSelect != null) {
        Modifier.clickable { onSelect(metric.clave) }
    } else {
        Modifier
    }
    Column(
        modifier = modifier
            .then(clickable)
            .background(if (activa) NxTheme.acentoSuave else Color.Transparent)
            .padding(horizontal = 12.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(
            metric.etiqueta,
            style = MaterialTheme.typography.labelMedium,
            color = NxColors.Fg2,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        Text(
            metric.valor,
            fontSize = 28.sp,
            lineHeight = 34.sp,
            fontWeight = FontWeight.Bold,
            color = metric.color?.let { nxTinta(it) } ?: NxColors.Slate,
            maxLines = 1,
            style = androidx.compose.material3.LocalTextStyle.current.copy(fontFeatureSettings = "tnum"),
        )
        metric.pista?.takeIf { it.isNotBlank() }?.let {
            Text(
                it,
                style = MaterialTheme.typography.labelSmall,
                color = NxColors.Muted,
                maxLines = metric.pistaLineas.coerceAtLeast(2),
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

// ── Estado: un punto y una palabra (regla 3) ─────────────────────────────────

/**
 * El estado de una fila, sin pastilla rellena. Con seis estados por tarjeta las
 * pastillas convierten la pantalla en un semáforo y deja de distinguirse lo que
 * urge; el punto hace el mismo trabajo sin gritar.
 *
 * `color = null` es el gris del flujo normal. Se pone color **solo** cuando ese
 * renglón pide acción o algo salió mal.
 */
@Composable
fun NxStatusDot(
    text: String,
    modifier: Modifier = Modifier,
    color: Long? = null,
    fontSize: TextUnit = 13.sp,
    fontWeight: FontWeight = FontWeight.Medium,
    maxLines: Int = 1,
) {
    val tinta = color?.let { nxTinta(it) } ?: NxColors.Fg2
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(Modifier.size(8.dp).clip(CircleShape).background(tinta))
        Text(
            text,
            fontSize = fontSize,
            fontWeight = fontWeight,
            color = tinta,
            maxLines = maxLines,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

// ── Filtros: UNA barra, sin caja (regla 8) ───────────────────────────────────

/**
 * Los filtros van en una fila que se desliza, sin fondo y sin recuadro propio, con el degradado de
 * 24 al borde derecho que avisa que hay más. [sangrado] saca la fila de un contenedor que ya trae
 * su margen (la fila llega al borde de la pantalla y el primer chip queda en el margen de 16).
 */
@Composable
fun NxFilterBar(
    modifier: Modifier = Modifier,
    contentPadding: androidx.compose.foundation.layout.PaddingValues =
        androidx.compose.foundation.layout.PaddingValues(horizontal = 16.dp),
    sangrado: androidx.compose.ui.unit.Dp = 0.dp,
    content: @Composable RowScope.() -> Unit,
) {
    NxChipCarousel(
        modifier = modifier,
        contentPadding = contentPadding,
        sangrado = sangrado,
        content = content,
    )
}

/**
 * Pastilla de filtro con su punto de color y su conteo, sin paréntesis: «Todos 10». Es el
 * [NxFilterChip] único de la app.
 */
@Composable
fun NxFilterPill(
    label: String,
    count: Int?,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    color: Long? = null,
) {
    val tinta = color?.let { nxTinta(it) }
    NxFilterChip(
        selected = selected,
        onClick = onClick,
        modifier = modifier,
        leadingIcon = tinta?.let { punto -> { Box(Modifier.size(8.dp).clip(CircleShape).background(punto)) } },
        label = {
            Text(label, maxLines = 1)
            if (count != null) {
                Text(
                    count.toString(),
                    maxLines = 1,
                    fontWeight = FontWeight.Bold,
                )
            }
        },
    )
}

/**
 * Control segmentado (Hoy · Semana · Mes): un solo control, un borde, segmentos de IGUAL ancho.
 * El seleccionado va en `brand-soft` con texto `brand-text` y borde `brand` (el relleno sólido es solo
 * del botón primario: un segmentado verde pleno era un segundo primario). Un solo estilo para
 * segmentados y pestañas internas.
 */
@Composable
fun NxSegmented(
    options: List<String>,
    selectedIndex: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    val shape = NxShapes.Button
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(shape)
            .background(NxColors.Card)
            .border(1.dp, NxColors.BorderStrong, shape)
            .padding(2.dp)
            .selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        options.forEachIndexed { i, label ->
            val on = i == selectedIndex
            Box(
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = 44.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(if (on) NxTheme.acentoSuave else Color.Transparent)
                    .then(if (on) Modifier.border(1.dp, NxTheme.acento, RoundedCornerShape(10.dp)) else Modifier)
                    .selectable(selected = on, role = Role.Tab) { onSelect(i) }
                    .padding(horizontal = 8.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    label,
                    // Con 4 o más opciones no caben a 15: baja a 13 (escala del sistema).
                    style = if (options.size >= 4) MaterialTheme.typography.labelMedium else MaterialTheme.typography.labelLarge,
                    fontWeight = if (on) FontWeight.SemiBold else FontWeight.Medium,
                    color = if (on) NxTheme.acentoTexto else NxColors.Fg2,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

// ── Encabezados y separadores ────────────────────────────────────────────────

/**
 * Encabezado de sección: título 17 y subtítulo 13 (igual que [NxSectionTitle]). La jerarquía la
 * dan el aire y la tipografía, no una caja más. Nunca dibuja fondo ni borde.
 */
@Composable
fun NxDenseSectionHeader(
    title: String,
    modifier: Modifier = Modifier,
    hint: String? = null,
    trailing: (@Composable () -> Unit)? = null,
) {
    NxSectionTitle(title = title, modifier = modifier, subtitle = hint, trailing = trailing)
}

/** Separador de 1 px entre filas de una misma superficie. */
@Composable
fun NxRowDivider(modifier: Modifier = Modifier) {
    HorizontalDivider(modifier = modifier, color = NxColors.BorderSubtle)
}
