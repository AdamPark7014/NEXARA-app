package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

/**
 * Ola 1 de UI/UX de teléfono (19-12-2026), puntos 1 y 4: la identidad del módulo y la pantalla de módulo compacta.
 *
 * Antes cada módulo apilaba cifras (una tarjeta alta) → chips → un buscador de 56 dp permanente → lista, y la primera fila
 * quedaba a media pantalla. Ahora [NxEncabezadoDeModulo] lo resuelve una sola vez para todos: las cifras en una línea y solo
 * las que no son cero, UNA fila de filtros con la lupa al final (el buscador se abre al tocarla) y nada más.
 */

/**
 * Provee la tinta del módulo a todo lo que cuelga de aquí: [LocalNxModulo] (la leen [NxTheme.acento] y compañía) y un
 * `colorScheme` de Material con `primary` en esa tinta, para que lo que Material pinta solo (progreso, botones de texto,
 * interruptores, cursor) también la lleve. Con [tinta] `null` no cambia nada: es el verde de marca de siempre.
 */
@Composable
fun NxModuloProvider(tinta: NxTinta?, content: @Composable () -> Unit) {
    if (tinta == null) {
        CompositionLocalProvider(LocalNxModulo provides null, content = content)
        return
    }
    val oscuro = NxTheme.colors.isDark
    val base = MaterialTheme.colorScheme
    val esquema = base.copy(
        // En oscuro el relleno (L 0.56) no llega a 4.5:1 como letra sobre la tarjeta: ahí `primary` es la versión de texto.
        primary = if (oscuro) tinta.texto else tinta.relleno,
        primaryContainer = tinta.suave,
        onPrimaryContainer = tinta.texto,
        secondary = tinta.texto,
        secondaryContainer = tinta.suave,
        onSecondaryContainer = tinta.texto,
        surfaceTint = tinta.relleno,
    )
    CompositionLocalProvider(LocalNxModulo provides tinta) {
        MaterialTheme(colorScheme = esquema, typography = MaterialTheme.typography, shapes = MaterialTheme.shapes, content = content)
    }
}

// ── Cifras compactas ────────────────────────────────────────────────────────

/**
 * ¿La cifra dice «nada»? «$0», «0», «$0.00», «0 h», «—» o vacío: una cifra en cero no informa (regla 7 del contrato de
 * diseño de finanzas, y la de «solo si no son cero» de la Ola 1). Un número con algún dígito distinto de cero sí se queda.
 */
fun nxCifraVacia(valor: String): Boolean {
    val digitos = valor.filter { it.isDigit() }
    return digitos.isEmpty() || digitos.all { it == '0' }
}

/** Las cifras que valen la pena: sin ceros ni guiones. Si todas valen cero queda la lista vacía y no se dibuja la franja. */
fun nxCifrasVisibles(cifras: List<NxMetric>): List<NxMetric> = cifras.filterNot { nxCifraVacia(it.valor) }

/**
 * La franja de cifras en UNA línea y sin tarjeta: el número (16, tabular) con su etiqueta (13) debajo. Hasta tres caben a lo
 * ancho, cada una con el ancho que pide su texto; con más se desliza y el borde derecho se funde para avisarlo. Con [onSelect]
 * cada cifra filtra la lista y la elegida lleva el acento del módulo y una raya debajo. Sin cifras que mostrar no dibuja nada ni
 * deja hueco.
 */
@Composable
fun NxCifrasCompactas(
    cifras: List<NxMetric>,
    modifier: Modifier = Modifier,
    seleccion: String? = null,
    onSelect: ((String) -> Unit)? = null,
) {
    val visibles = nxCifrasVisibles(cifras)
    if (visibles.isEmpty()) return
    val cabe = visibles.size <= 3
    val scroll = rememberScrollState()
    val fade = NxColors.Surface
    Row(
        modifier = modifier
            .fillMaxWidth()
            .then(
                if (cabe) {
                    Modifier
                } else {
                    Modifier
                        .drawWithContent {
                            drawContent()
                            if (scroll.canScrollForward) {
                                val w = 28.dp.toPx().coerceAtMost(size.width)
                                drawRect(
                                    brush = Brush.horizontalGradient(listOf(fade.copy(alpha = 0f), fade), startX = size.width - w, endX = size.width),
                                    topLeft = androidx.compose.ui.geometry.Offset(size.width - w, 0f),
                                    size = androidx.compose.ui.geometry.Size(w, size.height),
                                )
                            }
                        }
                        .horizontalScroll(scroll)
                },
            ),
        horizontalArrangement = Arrangement.spacedBy(if (cabe) 12.dp else 20.dp),
    ) {
        visibles.forEach { m ->
            // Con espacio, cada cifra pide lo que mide su texto (la etiqueta larga no se corta); deslizando, un ancho cómodo.
            val peso = maxOf(m.etiqueta.length, m.valor.length + 2, 8).toFloat()
            NxCifraCompacta(
                metric = m,
                activa = seleccion != null && seleccion == m.clave,
                onSelect = onSelect,
                modifier = if (cabe) Modifier.weight(peso) else Modifier.widthIn(min = 96.dp),
            )
        }
    }
}

@Composable
private fun NxCifraCompacta(metric: NxMetric, activa: Boolean, onSelect: ((String) -> Unit)?, modifier: Modifier) {
    val descripcion = buildString {
        append(metric.etiqueta).append(": ").append(metric.valor)
        metric.pista?.takeIf { it.isNotBlank() }?.let { append(", ").append(it) }
    }
    Column(
        modifier = modifier
            .then(
                if (onSelect != null) {
                    Modifier.clickable(role = Role.Button, onClickLabel = "Filtrar por ${metric.etiqueta}") { onSelect(metric.clave) }
                } else {
                    Modifier
                },
            )
            .padding(vertical = 4.dp)
            .semantics(mergeDescendants = true) { contentDescription = descripcion },
    ) {
        // Los centavos más chicos (Ola 2, punto 7): «$154,512.00» se lee por los pesos.
        NxDineroText(
            metric.valor,
            style = MaterialTheme.typography.titleMedium,
            color = metric.color?.let { nxTinta(it) } ?: NxColors.Slate,
        )
        Text(
            metric.etiqueta,
            style = MaterialTheme.typography.bodySmall,
            color = if (activa) NxTheme.acentoTexto else NxColors.Muted,
            fontWeight = if (activa) FontWeight.SemiBold else null,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        // La elegida lleva una raya del acento del módulo (sin caja: así todo queda alineado al margen de la pantalla).
        Box(Modifier.padding(top = 2.dp).fillMaxWidth().height(2.dp).background(if (activa) NxTheme.acento else androidx.compose.ui.graphics.Color.Transparent))
    }
}

// ── Encabezado de la pantalla de módulo ─────────────────────────────────────

/** Un filtro de la fila única: «Por aprobar 3». */
data class NxPastilla(
    val etiqueta: String,
    val conteo: Int? = null,
    val seleccionada: Boolean = false,
    /** ARGB del punto de color del filtro (solo cuando el color significa algo, p. ej. «Vencidas»). */
    val color: Long? = null,
    /** Abre otro grupo de filtros en la misma fila (vista · estado): deja un hueco y una raya antes de esta pastilla. */
    val grupoNuevo: Boolean = false,
    val onClick: () -> Unit,
)

/**
 * Lo de arriba de TODA lista de módulo, en este orden y nada más: cifras (en una línea, sin ceros) → una fila de filtros con la
 * lupa al final → el campo de búsqueda solo si se abrió (o ya hay texto). Va en un único `item` de la lista, así que se va con
 * ella al desplazar y la primera fila queda arriba del pliegue.
 *
 * - [consulta] `null` = el módulo no tiene búsqueda (no hay lupa).
 * - [pastillas] vacías = no hay fila de filtros (la lupa se pone sola en su lugar).
 */
@Composable
fun NxEncabezadoDeModulo(
    modifier: Modifier = Modifier,
    cifras: List<NxMetric> = emptyList(),
    seleccion: String? = null,
    onCifra: ((String) -> Unit)? = null,
    pastillas: List<NxPastilla> = emptyList(),
    consulta: String? = null,
    onConsulta: (String) -> Unit = {},
    placeholderBusqueda: String = "Buscar…",
) {
    var abierta by rememberSaveable { mutableStateOf(false) }
    val buscando = consulta != null && (abierta || consulta.isNotEmpty())
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        NxCifrasCompactas(cifras, seleccion = seleccion, onSelect = onCifra)
        if (pastillas.isNotEmpty() || consulta != null) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) {
                    if (pastillas.isNotEmpty()) {
                        NxChipCarousel(contentPadding = PaddingValues(0.dp)) {
                            pastillas.forEach { p ->
                                if (p.grupoNuevo) {
                                    Box(Modifier.width(1.dp).height(20.dp).background(NxColors.Border))
                                }
                                NxFilterPill(label = p.etiqueta, count = p.conteo, selected = p.seleccionada, onClick = p.onClick, color = p.color)
                            }
                        }
                    }
                }
                if (consulta != null) {
                    NxLupa(
                        abierta = buscando,
                        conTexto = consulta.isNotEmpty(),
                        onClick = { if (buscando) { onConsulta(""); abierta = false } else abierta = true },
                    )
                }
            }
        }
        if (buscando) {
            NxCampoBusqueda(consulta = consulta.orEmpty(), onConsulta = onConsulta, placeholder = placeholderBusqueda)
        }
    }
}

/**
 * La lupa de una lista: abre el campo de búsqueda y, ya abierto, lo cierra (con una X). Es la misma de [NxEncabezadoDeModulo]; las
 * pantallas que no usan ese encabezado (Actividades, Aprobaciones, Vehículos) la ponen donde les cabe y llevan su propio estado
 * (`abierta` con `rememberSaveable`; la consulta al cerrar se vacía).
 */
@Composable
fun NxLupa(abierta: Boolean, conTexto: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    IconButton(onClick = onClick, modifier = modifier.size(NxMedidas.Tactil)) {
        Icon(
            if (abierta) Icons.Filled.Close else Icons.Outlined.Search,
            contentDescription = if (abierta) "Cerrar la búsqueda" else "Buscar",
            tint = if (abierta || conTexto) NxTheme.acentoTexto else NxColors.Fg2,
        )
    }
}

/** El campo de búsqueda que aparece al tocar [NxLupa]: toma el foco al abrirse si estaba vacío (con texto no roba el teclado). */
@Composable
fun NxCampoBusqueda(consulta: String, onConsulta: (String) -> Unit, placeholder: String, modifier: Modifier = Modifier) {
    val foco = remember { FocusRequester() }
    LaunchedEffect(Unit) { if (consulta.isEmpty()) runCatching { foco.requestFocus() } }
    NxSearchField(
        value = consulta,
        onValueChange = onConsulta,
        placeholder = placeholder,
        modifier = modifier.focusRequester(foco),
    )
}
