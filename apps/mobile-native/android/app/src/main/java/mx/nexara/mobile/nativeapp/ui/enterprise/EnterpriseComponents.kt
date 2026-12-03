package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.Inbox
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.ui.NexaraAppMeta

/**
 * Design system Enterprise compartido — KPIs, alertas, tendencias, estados vacíos.
 * Uso: dashboards y pantallas de decisión (no CRUD genérico).
 */
/**
 * Tokens claros de la marca (rediseño v2, `.ai/ui-maquetas/PLAN.md` §2): el
 * teal `#1F9E84` que ya usa la web, con su escala. Las pantallas nuevas leen
 * [LocalNxColors] (que cambia con el tema); este objeto queda como la tabla
 * fija en claro para lo que todavía no se ha migrado.
 */
object NxColors {
    /**
     * Valores claros de [NxTokens] (exportados desde `apps/web/app/ui-tokens.scss`).
     * No literales: la web manda.
     */
    val Brand = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.Brand
    /** `--ui-brand-text`: texto de marca sobre fondo claro y suave. */
    val BrandDark = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.BrandText
    /** `--ui-brand-press`: superficies fuertes con letras blancas. */
    val BrandDeep = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.BrandPress
    /** `--ui-brand-soft`: fondo de chips, iconos y pastilla de la barra inferior. */
    val BrandSoft = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.BrandSoft
    /** `--ui-brand-soft-2`: pastilla activa, bordes de marca. */
    val BrandSoft2 = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.BrandSoft2
    /** Tinte de superficie (degradados suaves, tarjetas destacadas). */
    val BrandTint = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.BrandSoft
    /** Verde de hover de marca para gráficas e insignias. */
    val Accent = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.BrandHover
    /** `--ui-fg`. */
    val Slate = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.Fg
    /** `--ui-fg-3`. */
    val Muted = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.Fg3
    val Success = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.Success
    val SuccessSoft = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.SuccessSoft
    val Warning = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.Warning
    val WarningSoft = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.WarningSoft
    val Danger = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.Danger
    val DangerSoft = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.DangerSoft
    val Info = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.Info
    val InfoSoft = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.InfoSoft
    /** `--ui-bg`: fondo de página. */
    val Surface = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.Bg
    val Card = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.Surface

    // ── Acentos de categoría (del logotipo). Son color de TIPO, nunca de estado. ──
    /** Cielo: Redes. */
    val CategorySky = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.AccentSky
    /** Magenta: Acceso. */
    val CategoryMagenta = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.AccentMagenta
    /** Naranja: Obra. */
    val CategoryOrange = mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.AccentOrange
    /** CCTV va en el teal de marca. */
    val CategoryCctv = Brand
}

/** Radios 12 / 16 / 20 (controles · tarjetas · hojas) y la altura del botón principal. */
object NxDimens {
    /** Tarjetas y paneles (`--ui-radius-xl` 20 de Core). */
    val PanelRadius = 20.dp
    /** Controles: botones, campos, chips grandes (14 del canvas). */
    val ControlRadius = 14.dp
    /** Hojas, tarjetas hero (banda oscura) y diálogos. */
    val SheetRadius = 24.dp
    val PanelElevation = 2.dp
    /** Acción principal en el teléfono: se toca con el pulgar y con guantes. */
    val PrimaryButtonHeight = 52.dp
    /** Acción principal del dock de detalle (al alcance del pulgar). */
    val DockButtonHeight = 56.dp
}

/**
 * Sombra larga y suave de las tarjetas de Core (`--ui-card-shadow` de la web): la tarjeta blanca
 * flota sobre el fondo #EEF1F5 sin borde.
 */
fun Modifier.nxFlotante(shape: Shape, elevation: Dp = 10.dp): Modifier =
    shadow(
        elevation = elevation,
        shape = shape,
        clip = false,
        ambientColor = Color(0xFF101828).copy(alpha = 0.10f),
        spotColor = Color(0xFF101828).copy(alpha = 0.24f),
    )

enum class NxTone { Neutral, Success, Warning, Danger, Info, Brand }

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NxBrandTopAppBarColors() = TopAppBarDefaults.topAppBarColors(
    containerColor = NxColors.Brand,
    titleContentColor = Color.White,
    navigationIconContentColor = Color.White,
    actionIconContentColor = Color.White,
)

/**
 * Barra superior de Core (canvas de las apps, 28-10): sobre el mismo fondo #EEF1F5 de la
 * pantalla, con título e íconos oscuros. La verde con letras blancas queda para el portal.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NxCoreTopAppBarColors() = TopAppBarDefaults.topAppBarColors(
    containerColor = NxColors.Surface,
    scrolledContainerColor = NxColors.Card,
    titleContentColor = NxColors.Slate,
    navigationIconContentColor = NxColors.Slate,
    actionIconContentColor = NxColors.Slate,
)

fun NxTone.fg(): Color = when (this) {
    NxTone.Neutral -> NxColors.Muted
    NxTone.Success -> NxColors.Success
    NxTone.Warning -> NxColors.Warning
    NxTone.Danger -> NxColors.Danger
    NxTone.Info -> NxColors.Info
    NxTone.Brand -> NxColors.Brand
}

fun NxTone.bg(): Color = when (this) {
    NxTone.Neutral -> Color(0xFFF1F5F9)
    NxTone.Success -> NxColors.SuccessSoft
    NxTone.Warning -> NxColors.WarningSoft
    NxTone.Danger -> NxColors.DangerSoft
    NxTone.Info -> NxColors.InfoSoft
    NxTone.Brand -> NxColors.BrandSoft
}

data class NxKpi(
    val label: String,
    val value: String,
    val hint: String? = null,
    val delta: String? = null,
    val tone: NxTone = NxTone.Brand,
    val sparkline: List<Float> = emptyList(),
)

data class NxAlert(
    val id: String,
    val title: String,
    val subtitle: String? = null,
    val tone: NxTone = NxTone.Warning,
    val actionLabel: String? = null,
    val onAction: (() -> Unit)? = null,
)

@Composable
fun NxSectionHeader(
    title: String,
    subtitle: String? = null,
    trailing: (@Composable () -> Unit)? = null,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                title,
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                color = NxColors.Slate,
            )
            if (!subtitle.isNullOrBlank()) {
                Text(subtitle, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
        }
        trailing?.invoke()
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NxPanelShell(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    contentPadding: PaddingValues = PaddingValues(14.dp),
    content: @Composable ColumnScope.() -> Unit,
) {
    val shape = RoundedCornerShape(NxDimens.PanelRadius)
    val colors = CardDefaults.cardColors(containerColor = NxColors.Card)
    // La sombra la pone `nxFlotante`: la de Material es corta y dura.
    val elevation = CardDefaults.cardElevation(0.dp)
    if (onClick != null) {
        Card(
            onClick = onClick,
            modifier = modifier.fillMaxWidth().nxFlotante(shape),
            shape = shape,
            colors = colors,
            elevation = elevation,
        ) {
            Column(Modifier.padding(contentPadding), content = content)
        }
    } else {
        Card(
            modifier = modifier.fillMaxWidth().nxFlotante(shape),
            shape = shape,
            colors = colors,
            elevation = elevation,
        ) {
            Column(Modifier.padding(contentPadding), content = content)
        }
    }
}

@Composable
fun NxKpiCard(
    kpi: NxKpi,
    modifier: Modifier = Modifier,
) {
    Card(
        modifier = modifier,
        shape = RoundedCornerShape(NxDimens.PanelRadius),
        colors = CardDefaults.cardColors(containerColor = NxColors.Card),
        elevation = CardDefaults.cardElevation(NxDimens.PanelElevation),
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(kpi.label, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
            Text(
                kpi.value,
                style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold),
                color = NxColors.Slate,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column {
                    if (!kpi.hint.isNullOrBlank()) {
                        Text(kpi.hint, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
                    }
                    if (!kpi.delta.isNullOrBlank()) {
                        Text(
                            kpi.delta,
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                            color = kpi.tone.fg(),
                        )
                    }
                }
                if (kpi.sparkline.size >= 2) {
                    NxSparkline(
                        values = kpi.sparkline,
                        color = kpi.tone.fg(),
                        modifier = Modifier.width(64.dp).height(28.dp),
                    )
                }
            }
        }
    }
}

@Composable
fun NxKpiGrid(
    items: List<NxKpi>,
    columns: Int = 2,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        items.chunked(columns).forEach { row ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                row.forEach { kpi ->
                    NxKpiCard(kpi = kpi, modifier = Modifier.weight(1f))
                }
                repeat(columns - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

@Composable
fun NxSparkline(
    values: List<Float>,
    color: Color,
    modifier: Modifier = Modifier,
) {
    val min = values.minOrNull() ?: 0f
    val max = values.maxOrNull() ?: 1f
    val range = (max - min).takeIf { it > 0f } ?: 1f
    Canvas(modifier = modifier) {
        val stepX = if (values.size <= 1) size.width else size.width / (values.size - 1)
        val path = Path()
        values.forEachIndexed { i, v ->
            val x = i * stepX
            val y = size.height - ((v - min) / range) * size.height
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        drawPath(path, color = color, style = Stroke(width = 3f, cap = StrokeCap.Round))
        val last = values.last()
        val lx = (values.size - 1) * stepX
        val ly = size.height - ((last - min) / range) * size.height
        drawCircle(color = color, radius = 4f, center = Offset(lx, ly))
    }
}

@Composable
fun NxAlertBanner(alert: NxAlert, modifier: Modifier = Modifier) {
    Card(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(NxDimens.PanelRadius),
        colors = CardDefaults.cardColors(containerColor = alert.tone.bg()),
        elevation = CardDefaults.cardElevation(0.dp),
    ) {
        Row(
            modifier = Modifier.padding(14.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(8.dp)
                    .background(alert.tone.fg(), RoundedCornerShape(4.dp)),
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    alert.title,
                    style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = NxColors.Slate,
                )
                if (!alert.subtitle.isNullOrBlank()) {
                    Text(alert.subtitle, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                }
            }
            if (alert.actionLabel != null && alert.onAction != null) {
                TextButton(onClick = alert.onAction) {
                    Text(alert.actionLabel, color = alert.tone.fg(), fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}

@Composable
fun NxStatusChip(text: String, tone: NxTone = NxTone.Neutral, icon: ImageVector? = null) {
    Box(
        modifier = Modifier
            .background(tone.bg(), RoundedCornerShape(8.dp))
            .padding(horizontal = 10.dp, vertical = 4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            if (icon != null) {
                Icon(imageVector = icon, contentDescription = null, tint = tone.fg(), modifier = Modifier.size(12.dp))
            }
            Text(
                text,
                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                color = tone.fg(),
                fontSize = 11.sp,
            )
        }
    }
}

@Composable
fun NxEmptyState(
    title: String,
    subtitle: String,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
    icon: ImageVector? = Icons.Default.Inbox,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = 36.dp, horizontal = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (icon != null) {
            Box(
                modifier = Modifier
                    .size(56.dp)
                    .background(NxColors.BrandTint, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icon, contentDescription = null, tint = NxColors.Brand, modifier = Modifier.size(26.dp))
            }
            Spacer(Modifier.height(4.dp))
        }
        Text(
            title,
            style = MaterialTheme.typography.titleMedium,
            color = NxColors.Slate,
            textAlign = TextAlign.Center,
        )
        Text(
            subtitle,
            style = MaterialTheme.typography.bodyMedium,
            color = NxColors.Muted,
            textAlign = TextAlign.Center,
        )
        if (actionLabel != null && onAction != null) {
            Spacer(Modifier.height(6.dp))
            NxPrimaryButton(text = actionLabel, onClick = onAction, modifier = Modifier)
        }
    }
}

@Composable
fun NxLoadingBlock(message: String = "Cargando…") {
    Column(
        modifier = Modifier.fillMaxWidth().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        CircularProgressIndicator(color = NxColors.Brand)
        Text(message, color = NxColors.Muted, style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
fun NxErrorBlock(message: String, onRetry: (() -> Unit)? = null) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = NxColors.DangerSoft),
        shape = RoundedCornerShape(NxDimens.PanelRadius),
    ) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("No se pudo cargar", fontWeight = FontWeight.SemiBold, color = NxColors.Danger)
            Text(nxFriendlyError(message), style = MaterialTheme.typography.bodySmall, color = NxColors.Slate)
            if (onRetry != null) {
                OutlinedButton(
                    onClick = onRetry,
                    modifier = Modifier.heightIn(min = NxSpacing.TouchTarget),
                ) { Text("Reintentar") }
            }
        }
    }
}

@Composable
fun NxDecisionCard(
    title: String,
    subtitle: String? = null,
    status: String? = null,
    statusTone: NxTone = NxTone.Warning,
    meta: String? = null,
    approveLabel: String = "Aprobar",
    rejectLabel: String = "Rechazar",
    acting: Boolean = false,
    onApprove: () -> Unit,
    onReject: () -> Unit,
    content: (@Composable ColumnScope.() -> Unit)? = null,
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(NxDimens.PanelRadius),
        colors = CardDefaults.cardColors(containerColor = NxColors.Card),
        elevation = CardDefaults.cardElevation(NxDimens.PanelElevation),
    ) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(title, fontWeight = FontWeight.Bold, color = NxColors.Slate)
                    if (!subtitle.isNullOrBlank()) {
                        Text(subtitle, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                    }
                    if (!meta.isNullOrBlank()) {
                        Text(meta, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
                    }
                }
                if (!status.isNullOrBlank()) {
                    NxStatusChip(status, statusTone)
                }
            }
            content?.invoke(this)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(
                    onClick = onApprove,
                    enabled = !acting,
                    colors = ButtonDefaults.buttonColors(containerColor = NxColors.Success),
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                ) { Text(approveLabel) }
                OutlinedButton(
                    onClick = onReject,
                    enabled = !acting,
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                ) { Text(rejectLabel, color = NxColors.Danger) }
            }
        }
    }
}

/** Construye sparkline simple a partir de conteos diarios (rellena con 0). */
fun sparklineFromCounts(counts: List<Int>, padTo: Int = 7): List<Float> {
    val padded = if (counts.size >= padTo) counts.takeLast(padTo)
    else List(padTo - counts.size) { 0 } + counts
    return padded.map { it.toFloat() }
}

// ── UI primitives (listas, búsqueda, carga, scaffold) ─────────────────────────

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NxSearchField(
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    placeholder: String = "Buscar…",
    enabled: Boolean = true,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        placeholder = { Text(placeholder, color = NxColors.Muted) },
        leadingIcon = {
            Icon(Icons.Default.Search, contentDescription = "Buscar", tint = NxColors.Muted)
        },
        trailingIcon = {
            if (value.isNotEmpty()) {
                IconButton(onClick = { onValueChange("") }) {
                    Icon(Icons.Default.Clear, contentDescription = "Limpiar búsqueda", tint = NxColors.Muted)
                }
            }
        },
        modifier = modifier.fillMaxWidth(),
        singleLine = true,
        enabled = enabled,
        shape = RoundedCornerShape(NxDimens.PanelRadius),
        colors = OutlinedTextFieldDefaults.colors(
            focusedBorderColor = NxColors.Brand,
            cursorColor = NxColors.Brand,
            focusedLeadingIconColor = NxColors.Brand,
        ),
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NxListRow(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    meta: String? = null,
    chipText: String? = null,
    chipTone: NxTone = NxTone.Neutral,
    trailing: (@Composable () -> Unit)? = null,
    onClick: (() -> Unit)? = null,
) {
    val shape = RoundedCornerShape(NxDimens.PanelRadius)
    val rowContent: @Composable ColumnScope.() -> Unit = {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    title,
                    style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = NxColors.Slate,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                if (!subtitle.isNullOrBlank()) {
                    Text(
                        subtitle,
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                if (!meta.isNullOrBlank()) {
                    Text(meta, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
                }
            }
            if (!chipText.isNullOrBlank()) {
                NxStatusChip(chipText, chipTone)
            }
            trailing?.invoke()
        }
    }
    if (onClick != null) {
        Card(
            onClick = onClick,
            modifier = modifier.fillMaxWidth(),
            shape = shape,
            colors = CardDefaults.cardColors(containerColor = NxColors.Card),
            elevation = CardDefaults.cardElevation(NxDimens.PanelElevation),
        ) {
            Column(Modifier.padding(14.dp), content = rowContent)
        }
    } else {
        Card(
            modifier = modifier.fillMaxWidth(),
            shape = shape,
            colors = CardDefaults.cardColors(containerColor = NxColors.Card),
            elevation = CardDefaults.cardElevation(NxDimens.PanelElevation),
        ) {
            Column(Modifier.padding(14.dp), content = rowContent)
        }
    }
}

@Composable
fun NxSkeletonBlock(
    modifier: Modifier = Modifier,
    height: Dp = 16.dp,
    cornerRadius: Dp = 8.dp,
) {
    val transition = rememberInfiniteTransition(label = "nxShimmer")
    val shimmer by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1200, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "nxShimmerOffset",
    )
    val base = Color(0xFFE2E8F0)
    val highlight = Color(0xFFF8FAFC)
    val brush = Brush.linearGradient(
        colors = listOf(base, highlight, base),
        start = Offset(shimmer * 600f - 200f, 0f),
        end = Offset(shimmer * 600f + 200f, 0f),
    )
    Box(
        modifier = modifier
            .height(height)
            .clip(RoundedCornerShape(cornerRadius))
            .background(brush),
    )
}

@Composable
fun NxSkeletonList(
    itemCount: Int = 5,
    itemHeight: Dp = 72.dp,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        repeat(itemCount) {
            NxSkeletonBlock(
                modifier = Modifier.fillMaxWidth(),
                height = itemHeight,
                cornerRadius = NxDimens.PanelRadius,
            )
        }
    }
}

/**
 * Surface de pantalla con fondo Nx y pull-to-refresh opcional.
 *
 * ```
 * NxScreenScaffold(isRefreshing = state.isRefreshing, onRefresh = vm::refresh) {
 *     LazyColumn(Modifier.fillMaxSize()) { ... }
 * }
 * ```
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NxScreenScaffold(
    modifier: Modifier = Modifier,
    isRefreshing: Boolean = false,
    onRefresh: (() -> Unit)? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    Surface(modifier = modifier.fillMaxSize(), color = NxColors.Surface) {
        if (onRefresh != null) {
            PullToRefreshBox(
                isRefreshing = isRefreshing,
                onRefresh = onRefresh,
                modifier = Modifier.fillMaxSize(),
            ) {
                Box(Modifier.fillMaxSize(), content = content)
            }
        } else {
            Box(Modifier.fillMaxSize(), content = content)
        }
    }
}

/**
 * Snackbar con estilo NEXARA. Patrón recomendado:
 *
 * ```
 * val snackbarHostState = rememberNxSnackbarHostState()
 * val scope = rememberCoroutineScope()
 *
 * Scaffold(snackbarHost = { NxSnackbarHost(snackbarHostState) }) { padding ->
 *     // ...
 * }
 *
 * scope.launch { snackbarHostState.showSnackbar("Guardado correctamente") }
 * ```
 */
@Composable
fun rememberNxSnackbarHostState(): SnackbarHostState = remember { SnackbarHostState() }

@Composable
fun NxSnackbarHost(
    hostState: SnackbarHostState,
    modifier: Modifier = Modifier,
) {
    SnackbarHost(hostState = hostState, modifier = modifier) { data ->
        Snackbar(
            snackbarData = data,
            containerColor = NxColors.Slate,
            contentColor = Color.White,
            actionColor = NxColors.BrandSoft,
            shape = RoundedCornerShape(NxDimens.PanelRadius),
        )
    }
}

/** Pie de pantalla con versión de la app (estándar en hub, perfil y login). */
@Composable
fun NxAppMetaFooter(
    modifier: Modifier = Modifier,
    onOpenPrivacy: (() -> Unit)? = null,
) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val label = remember(context) { NexaraAppMeta.buildLabel(context) }
    Column(
        modifier = modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(
            text = "NEXARA · $label",
            style = MaterialTheme.typography.labelSmall,
            color = NxColors.Muted,
            textAlign = TextAlign.Center,
        )
        if (onOpenPrivacy != null) {
            TextButton(onClick = onOpenPrivacy) {
                Text(
                    "Política de privacidad",
                    style = MaterialTheme.typography.labelSmall,
                    color = NxColors.Brand,
                )
            }
        }
    }
}
