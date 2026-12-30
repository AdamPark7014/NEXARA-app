package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.CloudOff
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.layout
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeFormatterBuilder
import java.time.temporal.ChronoField
import java.util.Locale
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero

/** Espaciado en múltiplos de 4 dp; los márgenes de pantalla son [ScreenH]. */
object NxSpacing {
    val Xxs = 2.dp
    val Xs = 4.dp
    val S = 8.dp
    val M = 12.dp
    val L = 16.dp
    val Xl = 20.dp
    val Xxl = 24.dp
    val Xxxl = 32.dp

    /** Margen lateral de todas las pantallas. */
    val ScreenH = 16.dp

    /** Separación entre tarjetas de una lista. */
    val ListGap = 12.dp

    /** Zona táctil mínima (Material): botones, filas tocables, iconos. */
    val TouchTarget = 48.dp

    /** Relleno estándar de una lista de pantalla completa. */
    val ListPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp)
}

object NxElevation {
    val None = 0.dp
    val Low = 1.dp
    val Card = 2.dp
    val Raised = 6.dp
}

/**
 * Las barras superiores de la app son azul marca: los iconos de la barra de
 * estado tienen que ser claros mientras esa barra está en pantalla.
 */
@Composable
fun NxLightStatusBarIcons() {
    val view = LocalView.current
    if (view.isInEditMode) return
    DisposableEffect(view) {
        val window = (view.context as? android.app.Activity)?.window
        val controller = window?.let { WindowCompat.getInsetsController(it, view) }
        val previous = controller?.isAppearanceLightStatusBars
        controller?.isAppearanceLightStatusBars = false
        onDispose {
            if (controller != null && previous != null) controller.isAppearanceLightStatusBars = previous
        }
    }
}

// ── Botones ─────────────────────────────────────────────────────────────────

/**
 * LOS TRES BOTONES de la app (Ola 1 de UI/UX de teléfono, 19-12-2026: «cinco idiomas de botón» pasaron a tres, con un solo radio,
 * [NxShapes.Boton]): [NxPrimaryButton] (principal, relleno), [NxSecondaryButton] (secundario, contorno) y [NxTextButton] (texto).
 * Los tres tienen versión [compacto] de 40 dp para la barra y para las filas de una lista; fuera de eso miden 54.
 */

/**
 * Un botón de lado a lado no pasa de [NxDimens.BotonAnchoMaximo] y queda CENTRADO en su lugar: con el tope a secas, en tableta se iba a
 * la izquierda y dejaba media pantalla vacía. A lo que ya cabe no le cambia nada.
 */
internal fun Modifier.nxTopeDeBoton(): Modifier = layout { medible, limites ->
    val tope = NxDimens.BotonAnchoMaximo.roundToPx()
    val pieza = medible.measure(limites.copy(minWidth = minOf(limites.minWidth, tope), maxWidth = minOf(limites.maxWidth, tope)))
    val ancho = maxOf(pieza.width, limites.minWidth)
    layout(ancho, pieza.height) { pieza.placeRelative((ancho - pieza.width) / 2, 0) }
}

/**
 * Acción principal de la pantalla (maquetas aprobadas 16-12-2026): TINTA, oscuro sobre claro y claro sobre oscuro,
 * radio único, 54 dp, ancho completo por omisión. Un solo principal por zona. Quien pasa [containerColor] (el acento del módulo,
 * peligro…) conserva su color con letra blanca.
 */
@Composable
fun NxPrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier.fillMaxWidth(),
    enabled: Boolean = true,
    loading: Boolean = false,
    icon: ImageVector? = null,
    containerColor: Color = Color.Unspecified,
    compacto: Boolean = false,
) {
    val tinta = containerColor == Color.Unspecified
    val fondo = if (tinta) NxColors.Slate else containerColor
    val letra = if (tinta) NxColors.Card else Color.White
    // Todo lo que se toca responde igual: se hunde un poco al presionar (sin animación si el teléfono pide reducir movimiento).
    val fuente = remember { MutableInteractionSource() }
    Button(
        onClick = onClick,
        enabled = enabled && !loading,
        interactionSource = fuente,
        modifier = modifier.nxTopeDeBoton().nxPresion(fuente).heightIn(min = if (compacto) NxDimens.BotonCompactoAlto else NxDimens.PrimaryButtonHeight),
        shape = NxShapes.Boton,
        colors = ButtonDefaults.buttonColors(
            containerColor = fondo,
            contentColor = letra,
            // Deshabilitado legible: gris sobre gris con contraste AA, no verde pálido con letra blanca.
            disabledContainerColor = NxColors.Border,
            // En oscuro el gris de apoyo sobre el gris del botón da 4.36:1: se sube a fg-2 para llegar a AA (4.5:1).
            disabledContentColor = NxColors.Muted,
        ),
        contentPadding = if (compacto) PaddingValues(horizontal = 16.dp, vertical = 6.dp) else PaddingValues(horizontal = 20.dp, vertical = 12.dp),
    ) {
        NxButtonContent(text = text, loading = loading, icon = icon, progressColor = letra)
    }
}

/**
 * Acción secundaria: relleno suave de su propio color (verde de marca; rojo en «Rechazar») y sin contorno, igual que en iOS
 * (`NxSecondaryButtonStyle`). Misma altura y mismo radio que [NxPrimaryButton].
 */
@Composable
fun NxSecondaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    loading: Boolean = false,
    icon: ImageVector? = null,
    contentColor: Color = NxColors.BrandDark,
    compacto: Boolean = false,
) {
    val fuente = remember { MutableInteractionSource() }
    OutlinedButton(
        onClick = onClick,
        enabled = enabled && !loading,
        interactionSource = fuente,
        modifier = modifier.nxTopeDeBoton().nxPresion(fuente).heightIn(min = if (compacto) NxDimens.BotonCompactoAlto else NxDimens.PrimaryButtonHeight),
        shape = NxShapes.Boton,
        // Maqueta v4 (24-12, igual que iPhone): fondo neutro con un filo fino; el color va solo en la letra.
        border = androidx.compose.foundation.BorderStroke(0.75.dp, NxColors.Border),
        colors = ButtonDefaults.outlinedButtonColors(
            containerColor = NxColors.Sunken,
            contentColor = contentColor,
            disabledContainerColor = NxColors.Sunken,
            // En oscuro el gris de apoyo sobre el gris del botón da 4.36:1: se sube a fg-2 para llegar a AA (4.5:1).
            disabledContentColor = NxColors.Muted,
        ),
        contentPadding = if (compacto) PaddingValues(horizontal = 16.dp, vertical = 6.dp) else PaddingValues(horizontal = 18.dp, vertical = 12.dp),
    ) {
        NxButtonContent(text = text, loading = loading, icon = icon, progressColor = contentColor)
    }
}

/**
 * Acción de texto: sin relleno ni contorno, en el acento del módulo (verde de marca fuera de un módulo), 48 dp de toque y el
 * mismo radio. Es la tercera de las tres: «Cancelar», «Ver todo», «Archivo».
 */
@Composable
fun NxTextButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    icon: ImageVector? = null,
    contentColor: Color = Color.Unspecified,
) {
    val color = if (contentColor == Color.Unspecified) NxTheme.colors.brandText else contentColor
    TextButton(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier.heightIn(min = NxMedidas.Tactil),
        shape = NxShapes.Boton,
        colors = ButtonDefaults.textButtonColors(contentColor = color, disabledContentColor = NxColors.Fg2),
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
    ) {
        NxButtonContent(text = text, loading = false, icon = icon, progressColor = color)
    }
}

/**
 * La acción principal de la barra («Nueva», «Asignar»): el principal en versión compacta y con el acento del módulo. Es el
 * único botón de la barra; los demás van como íconos o en [NxTextButton].
 */
@Composable
fun NxBotonDeBarra(
    text: String,
    onClick: () -> Unit,
    icon: ImageVector? = null,
    descripcion: String? = null,
    modifier: Modifier = Modifier,
) {
    NxPrimaryButton(
        text = text,
        onClick = onClick,
        icon = icon,
        containerColor = NxTheme.colors.brand,
        compacto = true,
        // 8 de margen a la derecha: no se pega al borde ni al avatar.
        modifier = modifier
            .padding(end = 8.dp)
            .then(if (descripcion != null) Modifier.semantics { contentDescription = descripcion } else Modifier),
    )
}

@Composable
private fun NxButtonContent(text: String, loading: Boolean, icon: ImageVector?, progressColor: Color) {
    if (loading) {
        CircularProgressIndicator(
            modifier = Modifier.size(18.dp),
            strokeWidth = 2.dp,
            color = progressColor,
        )
        Spacer(Modifier.width(10.dp))
    } else if (icon != null) {
        Icon(icon, contentDescription = null, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(8.dp))
    }
    // Un rótulo largo («No puedo iniciar una actividad: dejar motivo») baja a un segundo renglón centrado en vez de quedar cortado.
    Text(text, style = MaterialTheme.typography.labelLarge, maxLines = 2, textAlign = TextAlign.Center, overflow = TextOverflow.Ellipsis)
}

// ── Estados de pantalla ─────────────────────────────────────────────────────

/**
 * La carga falló y no hay nada que enseñar: icono, qué pasó y «Reintentar».
 * Si ya había datos, usar [NxRefreshErrorBanner] encima de la lista.
 */
@Composable
fun NxErrorState(
    message: String?,
    modifier: Modifier = Modifier,
    title: String = "No se pudo cargar",
    onRetry: (() -> Unit)? = null,
) {
    val reintentar = nxReintentar(onRetry)
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 24.dp, vertical = 40.dp)
            .semantics { liveRegion = LiveRegionMode.Polite },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(
            modifier = Modifier
                .size(56.dp)
                .background(NxColors.DangerSoft, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Default.CloudOff, contentDescription = null, tint = NxColors.DangerText, modifier = Modifier.size(26.dp))
        }
        Text(
            title,
            style = MaterialTheme.typography.titleMedium,
            color = NxColors.Slate,
            textAlign = TextAlign.Center,
        )
        Text(
            nxFriendlyError(message),
            style = MaterialTheme.typography.bodyMedium,
            color = NxColors.Fg2,
            textAlign = TextAlign.Center,
        )
        if (reintentar != null) {
            Spacer(Modifier.size(4.dp))
            NxSecondaryButton(
                text = "Reintentar",
                onClick = reintentar,
                icon = Icons.Default.Refresh,
                modifier = Modifier,
            )
        }
    }
}

/**
 * Falló una recarga pero la pantalla ya tiene datos: se avisa sin borrarlos.
 */
@Composable
fun NxRefreshErrorBanner(
    message: String?,
    modifier: Modifier = Modifier,
    onRetry: (() -> Unit)? = null,
    onDismiss: (() -> Unit)? = null,
) {
    val reintentar = nxReintentar(onRetry)
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .semantics { liveRegion = LiveRegionMode.Polite },
        color = NxColors.WarningSoft,
        shape = NxShapes.Card,
        border = BorderStroke(1.dp, NxColors.Warning.copy(alpha = 0.35f)),
    ) {
        Row(
            modifier = Modifier.padding(start = 14.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Default.CloudOff, contentDescription = null, tint = NxColors.WarningText, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(10.dp))
            Text(
                "No se pudo actualizar. ${nxFriendlyError(message)}",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.WarningText,
                modifier = Modifier.weight(1f).padding(vertical = 8.dp),
            )
            if (reintentar != null) {
                TextButton(onClick = reintentar, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                    Text("Reintentar", fontWeight = FontWeight.Bold, color = NxColors.WarningText)
                }
            }
            if (onDismiss != null) {
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Default.Close, contentDescription = "Cerrar aviso", tint = NxColors.WarningText)
                }
            }
        }
    }
}

/** Mensajes técnicos de red → frase que entiende un técnico en campo. */
fun nxFriendlyError(raw: String?): String {
    val msg = raw?.trim().orEmpty()
    if (msg.isEmpty()) return "Revisa tu conexión e inténtalo de nuevo."
    val lower = msg.lowercase(Locale.ROOT)
    return when {
        "unable to resolve host" in lower || "failed to connect" in lower ||
            "no address associated" in lower || "network is unreachable" in lower ->
            "Sin conexión a internet. Revisa tus datos o Wi‑Fi."
        "timeout" in lower || "timed out" in lower -> "El servidor tardó demasiado. Inténtalo de nuevo."
        "http 401" in lower || "unauthorized" in lower -> "Tu sesión expiró. Vuelve a iniciar sesión."
        "http 403" in lower || "forbidden" in lower -> "No tienes permiso para ver esto."
        "http 404" in lower -> "No se encontró la información."
        lower.startsWith("http 5") || "internal server error" in lower -> "El servidor tuvo un problema. Inténtalo en un momento."
        else -> msg
    }
}

// ── Formatos es-MX ──────────────────────────────────────────────────────────

object NxFormat {
    private val ES_MX: Locale = Locale.forLanguageTag("es-MX")

    /*
     * Abreviaturas fijas: `MMM`/`EEE` de la JVM y de Android salen de CLDR, y cada
     * versión (JDK 17 vs 21, Android 8 vs 14) da «sep», «sept» o «sep.». La misma
     * fecha no puede verse distinto según el teléfono ni tumbar pruebas en CI.
     */
    private val MESES_CORTOS: Map<Long, String> = listOf(
        "ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic",
    ).mapIndexed { i, mes -> (i + 1).toLong() to mes }.toMap()
    private val DIAS_CORTOS: Map<Long, String> = listOf(
        "lun", "mar", "mié", "jue", "vie", "sáb", "dom",
    ).mapIndexed { i, dia -> (i + 1).toLong() to dia }.toMap()
    private val TOKEN_CORTO = Regex("(?<![ML])MMM(?!M)|(?<!E)EEE(?!E)")

    /**
     * Igual que `DateTimeFormatter.ofPattern(pattern, es-MX)`, pero `MMM` y `EEE`
     * usan las abreviaturas fijas de arriba. Úsalo en todo formato con mes o día corto.
     */
    fun patron(pattern: String): DateTimeFormatter {
        val builder = DateTimeFormatterBuilder()
        var desde = 0
        for (token in TOKEN_CORTO.findAll(pattern)) {
            if (token.range.first > desde) builder.appendPattern(pattern.substring(desde, token.range.first))
            if (token.value == "MMM") {
                builder.appendText(ChronoField.MONTH_OF_YEAR, MESES_CORTOS)
            } else {
                builder.appendText(ChronoField.DAY_OF_WEEK, DIAS_CORTOS)
            }
            desde = token.range.last + 1
        }
        if (desde < pattern.length) builder.appendPattern(pattern.substring(desde))
        return builder.toFormatter(ES_MX)
    }

    /** Zona de la operación: la hora de México, no la del teléfono (sistema de apps, 03-12-2026). */
    val ZONA_MEXICO: ZoneId = ZoneId.of("America/Mexico_City")

    private val DIA_CON_ANIO: DateTimeFormatter = patron("d MMM yyyy")
    private val DIA_SIN_ANIO: DateTimeFormatter = patron("d MMM")
    private val HORA_24: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm", ES_MX)

    /** `1234.5` → `$1,234.50`; con otra moneda la agrega al final (`$10.00 USD`). */
    fun money(amount: Any?, currency: String? = "MXN"): String {
        val value = when (amount) {
            null -> return "—"
            is Number -> amount.toDouble()
            else -> amount.toString().trim().replace(",", "").toDoubleOrNull() ?: return "—"
        }
        if (!value.isFinite()) return "—"
        val text = Dinero.pesos(Dinero.deApi(value))
        val cur = currency?.trim()?.uppercase(Locale.ROOT)
        return if (cur.isNullOrEmpty() || cur == "MXN") text else "$text $cur"
    }

    /**
     * Día de calendario del API: `2026-09-26` o medianoche UTC exacta, que es como llegan las columnas
     * de solo día (visita programada, vigencia, emisión). Pasado a la hora del teléfono caía en la
     * tarde del día anterior: la visita del 10 se leía «9 dic 2026, 18:00». Misma regla que la web
     * (`lib/fecha-calendario.ts`) y que `PortalFormat` en iOS.
     */
    private val SOLO_DIA = Regex("""^(\d{4}-\d{2}-\d{2})(?:T00:00:00(?:\.000)?Z)?$""")

    /** Hoy en México. */
    fun hoyMexico(): LocalDate = NxReloj.hoyEn(ZONA_MEXICO)

    /** Fecha corta: `2 dic`; con año solo si no es el actual (`12 abr 1988`). Nunca ISO. */
    fun fechaCorta(dia: LocalDate, hoy: LocalDate = hoyMexico()): String =
        dia.format(if (dia.year == hoy.year) DIA_SIN_ANIO else DIA_CON_ANIO)

    /** ISO (`2026-09-26` o con hora) → `26 sep` (o `26 sep 2025` si no es el año actual). */
    fun date(raw: Any?, hoy: LocalDate = hoyMexico()): String {
        val s = raw?.toString()?.trim().orEmpty()
        if (s.isEmpty() || s == "null") return "—"
        return parseLocal(s)?.toLocalDate()?.let { fechaCorta(it, hoy) } ?: s
    }

    /** ISO con hora → `26 sep, 14:30` en hora de México; un día de calendario, sin hora. */
    fun dateTime(raw: Any?, hoy: LocalDate = hoyMexico()): String {
        val s = raw?.toString()?.trim().orEmpty()
        if (s.isEmpty() || s == "null") return "—"
        if (s.length <= 10 || SOLO_DIA.matches(s)) return date(s, hoy)
        val local = parseLocal(s) ?: return s
        return "${fechaCorta(local.toLocalDate(), hoy)}, ${local.format(HORA_24)}"
    }

    /** ISO con hora → `16:42` (24 h, hora de México); `null` si no trae hora. */
    fun hora(raw: Any?): String? {
        val s = raw?.toString()?.trim().orEmpty()
        if (s.length <= 10 || SOLO_DIA.matches(s)) return null
        return parseLocal(s)?.format(HORA_24)
    }

    private fun parseLocal(s: String): LocalDateTime? {
        SOLO_DIA.matchEntire(s)?.let { dia ->
            return runCatching { LocalDate.parse(dia.groupValues[1]).atStartOfDay() }.getOrNull()
        }
        val zone = ZONA_MEXICO
        return runCatching { Instant.parse(s).atZone(zone).toLocalDateTime() }.getOrNull()
            ?: runCatching { OffsetDateTime.parse(s).atZoneSameInstant(zone).toLocalDateTime() }.getOrNull()
            ?: runCatching { LocalDateTime.parse(s) }.getOrNull()
            ?: runCatching { LocalDate.parse(s.take(10)).atStartOfDay() }.getOrNull()
    }
}

// ── Estatus del API → etiqueta en español ───────────────────────────────────

/**
 * Traduce los estatus genéricos del API (`PENDING`, `IN_PROGRESS`, `PAID`…)
 * para no enseñar nunca un enum crudo. Lo que no reconoce lo devuelve legible.
 */
object NxStatusLabels {
    private val LABELS: Map<String, String> = mapOf(
        "DRAFT" to "Borrador",
        "BORRADOR" to "Borrador",
        "PENDING" to "Pendiente",
        "PENDIENTE" to "Pendiente",
        "OPEN" to "Abierto",
        "ABIERTO" to "Abierto",
        "NEW" to "Nuevo",
        "NUEVO" to "Nuevo",
        "ASSIGNED" to "Asignado",
        "IN_PROGRESS" to "En curso",
        "EN_PROCESO" to "En curso",
        "EN_CURSO" to "En curso",
        "ACTIVE" to "Activo",
        "ACTIVO" to "Activo",
        "ON_HOLD" to "En pausa",
        "PAUSED" to "En pausa",
        "INACTIVE" to "Inactivo",
        "INACTIVO" to "Inactivo",
        "PLANNING" to "En planeación",
        "SENT" to "Enviada",
        "ENVIADA" to "Enviada",
        "ISSUED" to "Emitida",
        "STAMPED" to "Timbrada",
        "ACCEPTED" to "Aceptada",
        "APPROVED" to "Aprobado",
        "APROBADO" to "Aprobado",
        "AUTORIZADO" to "Aprobado",
        "REJECTED" to "Rechazado",
        "RECHAZADO" to "Rechazado",
        "PAID" to "Pagada",
        "PAGADO" to "Pagado",
        "PARTIALLY_PAID" to "Pago parcial",
        "PARTIAL" to "Parcial",
        "OVERDUE" to "Vencida",
        "VENCIDO" to "Vencido",
        "EXPIRED" to "Vencida",
        "RESOLVED" to "Resuelto",
        "RESUELTO" to "Resuelto",
        "DONE" to "Terminado",
        "COMPLETED" to "Terminado",
        "FINISHED" to "Terminado",
        "TERMINADO" to "Terminado",
        "FINALIZADO" to "Terminado",
        "CLOSED" to "Cerrado",
        "CERRADO" to "Cerrado",
        "CANCELLED" to "Cancelado",
        "CANCELED" to "Cancelado",
        "CANCELADO" to "Cancelado",
        "VOID" to "Anulada",
        "SCHEDULED" to "Programada",
        "PROGRAMADO" to "Programado",
        "CONFIRMED" to "Confirmada",
        "WAITING_CLIENT" to "Esperando al cliente",
        "WAITING" to "En espera",
    )

    /**
     * El estatus concuerda con el sustantivo: una solicitud, una cotización o una actividad están «Aprobada» y «Rechazada»;
     * un viático, un gasto o un pago, «Aprobado». Las claves del servidor vienen en masculino, así que aquí se pasan al femenino.
     */
    fun labelFemenino(raw: String?): String {
        val masculino = label(raw)
        // Solo la palabra suelta que es un participio o un adjetivo de estado; «En curso» o «Esperando al cliente» no cambian.
        val participio = !masculino.contains(' ') && (masculino.endsWith("ado") || masculino.endsWith("ido") || masculino == "Abierto" || masculino == "Nuevo")
        return if (participio) masculino.dropLast(1) + "a" else masculino
    }

    fun label(raw: String?): String {
        val s = raw?.trim().orEmpty()
        if (s.isEmpty() || s == "null") return "Sin estatus"
        val key = s.uppercase(Locale.ROOT).replace(' ', '_').replace('-', '_')
        LABELS[key]?.let { return it }
        val human = s.replace('_', ' ').lowercase(Locale.forLanguageTag("es-MX"))
        return human.replaceFirstChar { it.titlecase(Locale.forLanguageTag("es-MX")) }
    }

    /** `HIGH` / `ALTA` → «Alta»; `null` si no hay prioridad. */
    fun priority(raw: String?): String? {
        val key = raw?.trim()?.uppercase(Locale.ROOT).orEmpty()
        return when (key) {
            "", "—", "NULL" -> null
            "LOW", "BAJA" -> "Baja"
            "MEDIUM", "NORMAL", "MEDIA" -> "Media"
            "HIGH", "ALTA" -> "Alta"
            "URGENT", "URGENTE", "CRITICAL", "CRITICA", "CRÍTICA" -> "Urgente"
            else -> label(raw)
        }
    }

    fun tone(raw: String?): NxTone {
        val key = raw?.trim()?.uppercase(Locale.ROOT)?.replace(' ', '_')?.replace('-', '_').orEmpty()
        return when (key) {
            "PAID", "PAGADO", "APPROVED", "APROBADO", "AUTORIZADO", "ACCEPTED", "DONE", "COMPLETED",
            "FINISHED", "TERMINADO", "FINALIZADO", "RESOLVED", "RESUELTO", "ACTIVE", "ACTIVO",
            "STAMPED", "CONFIRMED" -> NxTone.Success
            "REJECTED", "RECHAZADO", "OVERDUE", "VENCIDO", "EXPIRED", "CANCELLED", "CANCELED",
            "CANCELADO", "VOID" -> NxTone.Danger
            "PENDING", "PENDIENTE", "ON_HOLD", "PAUSED", "WAITING", "WAITING_CLIENT",
            "PARTIALLY_PAID", "PARTIAL" -> NxTone.Warning
            "IN_PROGRESS", "EN_PROCESO", "EN_CURSO", "OPEN", "ABIERTO", "ASSIGNED", "SENT",
            "ENVIADA", "ISSUED", "SCHEDULED", "PROGRAMADO", "NEW", "NUEVO", "PLANNING" -> NxTone.Info
            else -> NxTone.Neutral
        }
    }
}
