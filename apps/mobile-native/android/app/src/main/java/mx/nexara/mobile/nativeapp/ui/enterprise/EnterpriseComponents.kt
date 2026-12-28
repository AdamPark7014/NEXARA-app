package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.Inbox
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.NexaraAppMeta

/**
 * Design system Enterprise compartido — KPIs, alertas, tendencias, estados vacíos.
 * Uso: dashboards y pantallas de decisión (no CRUD genérico).
 */

/**
 * Colores del tema vigente. Cada propiedad lee [LocalNxColors] (que `NexaraTheme` provee
 * claro u oscuro con los valores de [NxTokens]); por eso solo se pueden leer dentro de una
 * función `@Composable`. Para algo estático (reglas, pruebas) se usan los de [NxTokens] directo.
 */
object NxColors {
    val Brand: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.brand
    /** `--ui-brand-text`: texto de marca sobre fondo claro y suave. */
    val BrandDark: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.brandText
    /** Solo para superficies fuertes de marca con letras blancas. */
    val BrandDeep: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.brandDeep
    val BrandSoft: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.brandSoft
    val BrandSoft2: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.brandSoft2
    val BrandTint: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.brandTint
    val Accent: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.brandHover
    /** `--ui-fg`. */
    val Slate: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.fg
    /** Texto secundario que sí hay que leer (`--ui-fg-2`). */
    val Fg2: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.fg2
    /** `--ui-fg-3`: el gris de apoyo más claro permitido para texto. */
    val Muted: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.muted
    val Success: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.success
    val SuccessSoft: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.successSoft
    val SuccessText: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.successText
    val Warning: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.warning
    val WarningSoft: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.warningSoft
    val WarningText: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.warningText
    val Danger: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.danger
    val DangerSoft: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.dangerSoft
    val DangerText: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.dangerText
    val Info: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.info
    val InfoSoft: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.infoSoft
    val InfoText: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.infoText
    val NeutralText: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.neutralText
    val NeutralSoft: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.neutralSoft
    /** `--ui-bg`: fondo de página. */
    val Surface: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.surface
    val Card: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.card
    val Sunken: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.sunken
    val Border: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.border
    val BorderSubtle: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.borderSubtle
    val BorderStrong: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.borderStrong

    // ── Acentos de categoría (del logotipo). Son color de TIPO, nunca de estado. ──
    val CategorySky: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.categorySky
    val CategoryMagenta: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.categoryMagenta
    val CategoryOrange: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.categoryOrange
    /** CCTV va en el teal de marca. */
    val CategoryCctv: Color @Composable @ReadOnlyComposable get() = LocalNxColors.current.brand
}

/** Radios del sistema (8 · 12 · 16 · píldora) y la altura del botón principal. */
object NxDimens {
    /** Tarjetas y paneles. */
    val PanelRadius = 22.dp
    /** Controles: botones y campos grandes. */
    val ControlRadius = 12.dp
    /** Hojas y diálogos: el mismo radio que las tarjetas. */
    val SheetRadius = 20.dp
    /** Sin sombra difusa: la tarjeta se define por su borde de 1 px. */
    val PanelElevation = 0.dp
    /** Acción principal en el teléfono: se toca con el pulgar y con guantes. */
    val PrimaryButtonHeight = 50.dp
    /** En tableta un botón no cruza la pantalla: llega hasta aquí. En teléfono no se nota (la pantalla es más angosta). */
    val BotonAnchoMaximo = 440.dp
    /** Botón compacto (barra y filas de lista): 40 dp visibles, el toque de 48 lo da su caja. */
    val BotonCompactoAlto = 40.dp
    /** Acción principal del dock de detalle (al alcance del pulgar). */
    val DockButtonHeight = 50.dp
}

/**
 * Antes daba a la tarjeta una sombra larga y suave; el sistema de apps pide «1 px y borde, sin
 * halos». Dibuja el borde de 1 px por FUERA de la forma (el fondo que se pinte después lo respeta),
 * así las tarjetas que ya lo usan quedan con el estilo único sin cambiar su código.
 */
@Suppress("UNUSED_PARAMETER")
fun Modifier.nxFlotante(shape: Shape, elevation: Dp = 10.dp): Modifier = composed {
    val borde = NxColors.Border
    Modifier.drawBehind {
        val trazo = Stroke(width = 2.dp.toPx())
        when (val contorno = shape.createOutline(size, layoutDirection, this)) {
            is Outline.Rectangle -> drawRect(borde, topLeft = contorno.rect.topLeft, size = contorno.rect.size, style = trazo)
            is Outline.Rounded -> drawRoundRect(
                borde,
                topLeft = Offset(contorno.roundRect.left, contorno.roundRect.top),
                size = Size(contorno.roundRect.width, contorno.roundRect.height),
                cornerRadius = CornerRadius(contorno.roundRect.topLeftCornerRadius.x, contorno.roundRect.topLeftCornerRadius.y),
                style = trazo,
            )
            is Outline.Generic -> drawPath(contorno.path, borde, style = trazo)
        }
    }
}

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
 * Barra superior de Core: sobre el mismo fondo de la pantalla, con título e íconos oscuros.
 * La verde con letras blancas queda para el portal.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NxCoreTopAppBarColors() = TopAppBarDefaults.topAppBarColors(
    containerColor = NxColors.Surface,
    scrolledContainerColor = NxColors.Surface,
    titleContentColor = NxColors.Slate,
    navigationIconContentColor = NxColors.Slate,
    actionIconContentColor = NxColors.Slate,
)

/** Color del texto (y de los íconos) de un tono: siempre el `*-text`, que cumple AA. */
@Composable
fun NxTone.fg(): Color = texto()

/** Fondo suave del tono. */
@Composable
fun NxTone.bg(): Color = fondo()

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
    NxSectionTitle(title = title, subtitle = subtitle, trailing = trailing)
}

@Composable
fun NxPanelShell(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    contentPadding: PaddingValues = PaddingValues(16.dp),
    content: @Composable ColumnScope.() -> Unit,
) {
    NxCard(modifier = modifier, onClick = onClick, contentPadding = contentPadding, content = content)
}

@Composable
fun NxKpiCard(
    kpi: NxKpi,
    modifier: Modifier = Modifier,
) {
    NxCard(modifier = modifier) {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(kpi.label, style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
            Text(
                kpi.value,
                style = MaterialTheme.typography.headlineSmall,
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
                            color = kpi.tone.texto(),
                        )
                    }
                }
                if (kpi.sparkline.size >= 2) {
                    NxSparkline(
                        values = kpi.sparkline,
                        color = kpi.tone.punto(),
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
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
        items.chunked(columns).forEach { row ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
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
    // «Reintentar» solo lo dice lo que vuelve a leer: entra al reintento de toda la pantalla y al que hace solo al volver la señal.
    val alTocar = nxReintentar(alert.onAction, solo = alert.actionLabel == "Reintentar")
    NxCard(
        modifier = modifier,
        color = alert.tone.fondo(),
        borderColor = alert.tone.punto().copy(alpha = 0.35f),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
    ) {
        Row(
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .size(8.dp)
                    .background(alert.tone.punto(), CircleShape),
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    alert.title,
                    style = MaterialTheme.typography.titleSmall,
                    color = NxColors.Slate,
                )
                if (!alert.subtitle.isNullOrBlank()) {
                    Text(alert.subtitle, style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
                }
            }
            if (alert.actionLabel != null && alTocar != null) {
                TextButton(
                    onClick = alTocar,
                    modifier = Modifier.heightIn(min = NxMedidas.Tactil),
                ) {
                    Text(alert.actionLabel, color = alert.tone.texto(), fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

/**
 * Chip de estado: píldora con fondo `*-bg` y texto `*-text`. El mismo vocabulario en todas las
 * pantallas («En curso», no «En Proceso»).
 */
@Composable
fun NxStatusChip(text: String, tone: NxTone = NxTone.Neutral, icon: ImageVector? = null) {
    Box(
        modifier = Modifier
            .background(tone.fondo(), NxShapes.Pill)
            // El neutro casi no se distingue del fondo: lleva un borde fino para que se lea como chip.
            .then(if (tone == NxTone.Neutral) Modifier.border(1.dp, NxColors.Border, NxShapes.Pill) else Modifier)
            .padding(horizontal = 10.dp, vertical = 4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            if (icon != null) {
                Icon(imageVector = icon, contentDescription = null, tint = tone.texto(), modifier = Modifier.size(14.dp))
            }
            Text(
                text,
                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                color = tone.texto(),
                maxLines = 1,
            )
        }
    }
}

/** La lupa, el candado y el filtro explican por qué está vacío: ahí se queda su símbolo y no el dibujo del módulo. */
private fun diceOtraCosa(icon: ImageVector?): Boolean =
    icon != null && listOf("Search", "Lock", "Filter").any { icon.name.contains(it) }

/**
 * Estado vacío, UNA plantilla: ícono PROPIO del módulo (nunca la misma bandeja) en un círculo de 56,
 * título 17, una frase de por qué (15) y, si hace falta, una acción secundaria. El ícono cae hacia el
 * 35 % de la altura de la pantalla ([nxCentradoAl35]) en todos los módulos. La nota de «solo consulta»
 * ([nota]) va como tarjeta info al pie del bloque, no flotando. Nada de «Volver a revisar» como
 * botón primario.
 */
@Composable
fun NxEmptyState(
    title: String,
    subtitle: String,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
    icon: ImageVector? = Icons.Default.Inbox,
    modifier: Modifier = Modifier,
    nota: String? = null,
) {
    val alTocar = nxReintentar(onAction, solo = actionLabel == "Reintentar")
    Column(
        modifier = modifier.fillMaxWidth().nxCentradoAl35(),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 32.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            val dibujo = LocalNxModuloDibujo.current?.takeIf { icon != null && NxIconoColor.tiene(it) && !diceOtraCosa(icon) }
            if (dibujo != null) {
                // Dentro de un módulo, su mismo dibujo de color: el vacío también se reconoce de un vistazo.
                Box(Modifier.testTag("nx-vacio-icono")) { NxIconoTintado(dibujo, lado = 60.dp) }
                Spacer(Modifier.height(4.dp))
            } else if (icon != null) {
                Box(
                    modifier = Modifier
                        .size(56.dp)
                        .testTag("nx-vacio-icono")
                        .background(NxTheme.acentoSuave, CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(icon, contentDescription = null, tint = NxTheme.acentoTexto, modifier = Modifier.size(26.dp))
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
                color = NxColors.Fg2,
                textAlign = TextAlign.Center,
            )
            if (actionLabel != null && alTocar != null) {
                Spacer(Modifier.height(8.dp))
                NxSecondaryButton(text = actionLabel, onClick = alTocar, modifier = Modifier)
            }
        }
        if (!nota.isNullOrBlank()) {
            Spacer(Modifier.height(NxMedidas.EntreSecciones))
            NxInfoNote(texto = nota)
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
        CircularProgressIndicator(color = NxTheme.acento)
        Text(message, color = NxColors.Muted, style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
fun NxErrorBlock(message: String, onRetry: (() -> Unit)? = null) = NxErrorBlock(message, onRetry, solo = true)

/** Con [solo] en `false` se queda en su botón (lo que cuesta o abre algo); lo demás también se reintenta al volver la señal. */
@Composable
fun NxErrorBlock(message: String, onRetry: (() -> Unit)?, solo: Boolean) {
    val reintentar = nxReintentar(onRetry, solo)
    NxCard(
        // Lo que no se pudo leer sale en su lugar; solo se trae a la vista lo que se mandó y no pasó.
        modifier = Modifier.nxSeVe(message.takeIf { onRetry == null }),
        color = NxColors.DangerSoft,
        borderColor = NxColors.Danger.copy(alpha = 0.35f),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            // Sin «Reintentar» es algo que se mandó, no que se leyó.
            Text(if (onRetry != null) "No se pudo cargar" else "No se pudo completar", style = MaterialTheme.typography.titleSmall, color = NxColors.DangerText)
            Text(nxFriendlyError(message), style = MaterialTheme.typography.bodySmall, color = NxColors.Slate)
            if (reintentar != null) {
                NxSecondaryButton(text = "Reintentar", onClick = reintentar, modifier = Modifier)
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
    NxCard {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(title, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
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
                NxPrimaryButton(
                    text = approveLabel,
                    onClick = onApprove,
                    enabled = !acting,
                    modifier = Modifier.weight(1f),
                )
                NxSecondaryButton(
                    text = rejectLabel,
                    onClick = onReject,
                    enabled = !acting,
                    contentColor = NxColors.DangerText,
                    modifier = Modifier.weight(1f),
                )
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

/** El buscador de toda la app (maqueta v4): blanco con filo fino, 48 dp de alto, lupa a la izquierda. Igual que `NxSearchField` de iPhone. */
@Composable
fun NxSearchField(
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    placeholder: String = "Buscar…",
    enabled: Boolean = true,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    keyboardActions: KeyboardActions = KeyboardActions.Default,
) {
    val c = NxTheme.colors
    val forma = RoundedCornerShape(16.dp)
    androidx.compose.foundation.text.BasicTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = modifier.fillMaxWidth().semantics { contentDescription = placeholder },
        enabled = enabled,
        singleLine = true,
        textStyle = MaterialTheme.typography.bodyLarge.copy(color = c.fg),
        cursorBrush = androidx.compose.ui.graphics.SolidColor(NxTheme.acento),
        keyboardOptions = keyboardOptions,
        keyboardActions = keyboardActions,
        decorationBox = { campo ->
            Row(
                Modifier
                    .heightIn(min = NxMedidas.Tactil)
                    .background(c.card, forma)
                    .border(1.dp, c.border, forma)
                    .padding(start = 14.dp, end = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(Icons.Default.Search, contentDescription = null, tint = c.muted, modifier = Modifier.size(20.dp))
                Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                    if (value.isEmpty()) {
                        Text(placeholder, style = MaterialTheme.typography.bodyLarge, color = c.muted, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                    }
                    campo()
                }
                if (value.isNotEmpty()) {
                    IconButton(onClick = { onValueChange("") }) {
                        Icon(Icons.Default.Clear, contentDescription = "Limpiar búsqueda", tint = c.muted, modifier = Modifier.size(18.dp))
                    }
                }
            }
        },
    )
}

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
    NxCard(modifier = modifier, onClick = onClick) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    title,
                    style = MaterialTheme.typography.titleSmall,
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
    val base = NxColors.Border
    val highlight = NxColors.Sunken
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

/**
 * Esqueleto con la forma REAL de una lista de tarjetas: la tarjeta (borde de 1 px, radio 16) con
 * su círculo, sus dos renglones y su chip, no un bloque gris liso.
 */
@Composable
fun NxSkeletonList(
    itemCount: Int = 5,
    itemHeight: Dp = 72.dp,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
        repeat(itemCount) {
            NxSkeletonCard(altura = itemHeight)
        }
    }
}

/** Una tarjeta de esqueleto: círculo + dos renglones + chip; con más alto añade renglones. */
@Composable
fun NxSkeletonCard(altura: Dp = 72.dp, modifier: Modifier = Modifier) {
    NxCard(
        modifier = modifier,
        contentPadding = PaddingValues(16.dp),
    ) {
        Column(
            modifier = Modifier.heightIn(min = (altura - 32.dp).coerceAtLeast(24.dp)),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                NxSkeletonBlock(Modifier.size(36.dp), height = 36.dp, cornerRadius = 18.dp)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    NxSkeletonBlock(Modifier.fillMaxWidth(0.6f), height = 14.dp)
                    NxSkeletonBlock(Modifier.fillMaxWidth(0.4f), height = 12.dp)
                }
                NxSkeletonBlock(Modifier.width(56.dp), height = 22.dp, cornerRadius = 11.dp)
            }
            if (altura > 100.dp) {
                NxSkeletonBlock(Modifier.fillMaxWidth(0.85f), height = 12.dp)
                NxSkeletonBlock(Modifier.fillMaxWidth(0.55f), height = 12.dp)
            }
        }
    }
}

/**
 * Surface de pantalla con fondo Nx y pull-to-refresh opcional.
 *
 * ```
 * NxScreenScaffold(isRefreshing = state.isRefreshing, onRefresh = vm::refresh, cabeceraFija = { NxTabs(…) }) {
 *     LazyColumn(Modifier.fillMaxSize()) { ... }
 * }
 * ```
 *
 * [cabeceraFija] es lo único que no se desplaza además de la barra de título: las pestañas o el
 * segmentado de la pantalla. Las cifras, los chips de filtro y la búsqueda van dentro de la lista.
 */
@Composable
fun NxScreenScaffold(
    modifier: Modifier = Modifier,
    isRefreshing: Boolean = false,
    onRefresh: (() -> Unit)? = null,
    cabeceraFija: (@Composable () -> Unit)? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    Surface(modifier = modifier.fillMaxSize(), color = nxColorDeFondo(), contentColor = MaterialTheme.colorScheme.onSurface) {
        Column(Modifier.fillMaxSize()) {
            cabeceraFija?.invoke()
            Box(Modifier.weight(1f).fillMaxWidth()) {
                if (onRefresh != null) {
                    NxPullToRefreshBox(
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
            contentColor = NxColors.Card,
            actionColor = NxColors.BrandSoft2,
            shape = NxShapes.Button,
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
            text = "Versión ${label.removePrefix("v")}",
            style = MaterialTheme.typography.labelSmall,
            color = NxColors.Muted,
            textAlign = TextAlign.Center,
        )
        if (onOpenPrivacy != null) {
            TextButton(
                onClick = onOpenPrivacy,
                modifier = Modifier.heightIn(min = NxMedidas.Tactil),
            ) {
                Text(
                    "Política de privacidad",
                    style = MaterialTheme.typography.labelMedium,
                    color = NxColors.BrandDark,
                )
            }
        }
    }
}
