package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.R
import mx.nexara.mobile.nativeapp.ui.theme.LetraNexara

/*
 * Pantallas de acceso premium (20-12-2026, maqueta `pantallas-premium/login.html`, dirección A «Jornada» que Adam eligió): el
 * panel de marca del inicio de sesión, el glifo de huella o rostro con sus anillos y la tarjeta de «Activa huella o rostro» y del
 * desbloqueo. Se apoyan en `NxInicioPremium.kt` (fondo con halos, vidrio y botón de marca) y en el emblema recortado
 * `logo_nexara_emblema` (384 px): el arte completo mide 3544 px y el lienzo lo rechaza.
 */

/** Las medidas y colores del acceso en un solo sitio (el panel de marca es siempre marino, en claro y en oscuro). */
object NxAcceso {
    val PanelArriba = Color(0xFF10304A)
    val PanelMedio = Color(0xFF0C1D31)
    val PanelAbajo = Color(0xFF0A1422)
    val LetraPanel = Color.White
    /** Letra de apoyo sobre el panel marino: ≥ 4.5:1 sobre todo el degradado y sobre las luces donde va el lema. */
    val ApoyoPanel = Color(0xFFB5C7DA)
    val TealPanel = Color(0xFF2BD0AC)
    val CieloPanel = Color(0xFF5CC4E6)

    /** Alto del panel SIN la barra de estado: en la maqueta mide 322 con 54 de barra del iPhone. */
    val AltoPanel = 268.dp
    /** Panel de pantalla corta (teléfono acostado): solo la marca en una fila. */
    val AltoPanelCorto = 120.dp
    /** Cuánto se mete la hoja del formulario sobre el panel. */
    val SolapeHoja = 70.dp
    val RadioHoja = 34.dp

    /** Pantalla corta: acostado el teléfono no cabe el panel completo. */
    const val ALTO_CORTO_DP = 500

    /** Los dos colores del glifo y de la barra de pasos: del verde de marca al cielo del logotipo (más claros en oscuro). */
    fun g1(oscuro: Boolean): Color = if (oscuro) Color(0xFF2BD0AC) else Color(0xFF168570)
    fun g2(oscuro: Boolean): Color = if (oscuro) Color(0xFF5CC4E6) else Color(0xFF3AA9CC)

    /** El alto de la barra de estado, para que el panel y los pasos queden debajo de ella. */
    @Composable
    fun insetSuperior(): Dp = WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
}

/** ¿Pantalla corta (acostada)? */
@Composable
fun nxAccesoCorto(): Boolean = LocalConfiguration.current.screenHeightDp < NxAcceso.ALTO_CORTO_DP

// ── Panel de marca ──────────────────────────────────────────────────────────

/**
 * La baldosa del logo real, de frente y sin deformar: el emblema recortado en una baldosa de vidrio marino, como en la maqueta
 * (22 % de radio, filo claro). Decorativa: la marca ya la dice el texto «NEXARA» que va al lado.
 */
@Composable
fun NxBaldosaLogo(lado: Dp, modifier: Modifier = Modifier, marino: Boolean = false) {
    val forma = RoundedCornerShape(lado * 0.22f)
    // Sobre el panel marino la baldosa es de vidrio claro; sobre un fondo claro (el desbloqueo) va marina sólida.
    val colores = if (marino) {
        listOf(NxAcceso.PanelArriba, NxAcceso.PanelAbajo)
    } else {
        listOf(Color.White.copy(alpha = 0.16f), Color.White.copy(alpha = 0.05f))
    }
    Box(
        modifier = modifier
            .size(lado)
            .clip(forma)
            .background(
                Brush.linearGradient(
                    colors = colores,
                    start = Offset(0f, 0f),
                    end = Offset(Float.POSITIVE_INFINITY, Float.POSITIVE_INFINITY),
                ),
            )
            .border(1.dp, Color.White.copy(alpha = if (marino) 0.14f else 0.22f), forma),
        contentAlignment = Alignment.Center,
    ) {
        Image(
            painter = painterResource(R.drawable.logo_nexara_emblema),
            contentDescription = null,
            modifier = Modifier.size(lado * 0.78f),
            contentScale = ContentScale.Fit,
        )
    }
}

/**
 * El panel de marca de arriba: marino con luz verde y cielo, una retícula de puntos que se desvanece y los anillos de la dirección
 * A como textura; la baldosa del logo, «NEXARA» con letra abierta y el lema. Mide [NxAcceso.AltoPanel] más la barra de estado
 * ([insetSuperior]; en las pruebas se pasa a mano). Acostado, solo la marca en una fila.
 */
@Composable
fun NxPanelMarca(
    insetSuperior: Dp,
    modifier: Modifier = Modifier,
    corto: Boolean = nxAccesoCorto(),
    /** Pantalla ancha: la marca se alinea con la columna del formulario. */
    margen: Dp = 0.dp,
) {
    val alto = (if (corto) NxAcceso.AltoPanelCorto else NxAcceso.AltoPanel) + insetSuperior
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(alto)
            .clearAndSetSemantics { }
            .drawBehind { pintarPanel(corto) },
    ) {
        if (corto) {
            Row(
                Modifier.padding(start = 30.dp + margen, top = insetSuperior + 16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                NxBaldosaLogo(44.dp)
                Spacer(Modifier.width(14.dp))
                Text(
                    "NEXARA",
                    fontFamily = LetraNexara,
                    fontSize = 26.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 5.sp,
                    color = NxAcceso.LetraPanel,
                )
            }
        } else {
            Column(Modifier.padding(start = 30.dp + margen, top = insetSuperior + 24.dp)) {
                NxBaldosaLogo(64.dp)
                Spacer(Modifier.height(16.dp))
                Text(
                    "NEXARA",
                    fontFamily = LetraNexara,
                    fontSize = 32.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 6.4.sp,
                    color = NxAcceso.LetraPanel,
                )
                Spacer(Modifier.height(10.dp))
                Text(
                    "Tu operación, en tiempo real",
                    fontSize = 16.sp,
                    color = NxAcceso.ApoyoPanel,
                )
            }
        }
    }
}

private fun androidx.compose.ui.graphics.drawscope.DrawScope.pintarPanel(corto: Boolean) {
    val w = size.width
    val h = size.height
    // El degradado de 160° de la maqueta: de arriba a la izquierda a abajo a la derecha, con el centro en el 56 %.
    drawRect(
        Brush.linearGradient(
            colorStops = arrayOf(0f to NxAcceso.PanelArriba, 0.56f to NxAcceso.PanelMedio, 1f to NxAcceso.PanelAbajo),
            start = Offset(w * 0.30f, 0f),
            end = Offset(w * 0.70f, h),
        ),
    )
    // Luz verde desde la esquina de arriba a la derecha y luz de cielo desde abajo a la izquierda. Mismo tono con alfa 0 al final.
    drawRect(
        Brush.radialGradient(
            colors = listOf(NxAcceso.TealPanel.copy(alpha = 0.30f), NxAcceso.TealPanel.copy(alpha = 0f)),
            center = Offset(w, 0f),
            radius = w * 0.78f,
        ),
    )
    drawRect(
        Brush.radialGradient(
            colors = listOf(NxAcceso.CieloPanel.copy(alpha = 0.20f), NxAcceso.CieloPanel.copy(alpha = 0f)),
            center = Offset(0f, h),
            radius = w * 0.62f,
        ),
    )
    // Retícula de puntos cada 16 dp, que se desvanece en diagonal (visible arriba a la izquierda, nada pasado el 65 %).
    val paso = 16.dp.toPx()
    val radio = 0.6.dp.toPx()
    var y = paso / 2
    while (y < h) {
        var x = paso / 2
        while (x < w) {
            val t = (x / w * 0.45f + y / h * 0.55f) / 0.65f
            val alfa = 0.22f * (1f - t).coerceIn(0f, 1f)
            if (alfa > 0.005f) drawCircle(Color.White.copy(alpha = alfa), radio, Offset(x, y))
            x += paso
        }
        y += paso
    }
    if (corto) return
    // Anillos finos de la dirección A como textura: dos filos, una pista gruesa y el arco con cabo redondo.
    val centro = Offset(w - 68.dp.toPx(), 86.dp.toPx())
    val teal = NxAcceso.TealPanel
    val cielo = NxAcceso.CieloPanel
    val pincel = Brush.linearGradient(
        colors = listOf(teal, cielo),
        start = Offset(centro.x - 132.dp.toPx(), centro.y - 132.dp.toPx()),
        end = Offset(centro.x + 132.dp.toPx(), centro.y + 132.dp.toPx()),
    )
    drawCircle(pincel, 132.dp.toPx(), centro, alpha = 0.16f, style = Stroke(1.dp.toPx()))
    drawCircle(pincel, 98.dp.toPx(), centro, alpha = 0.22f, style = Stroke(1.dp.toPx()))
    val r = 64.dp.toPx()
    drawCircle(pincel, r, centro, alpha = 0.10f, style = Stroke(10.dp.toPx()))
    drawArc(
        brush = pincel,
        startAngle = -100f,
        sweepAngle = 170f,
        useCenter = false,
        topLeft = Offset(centro.x - r, centro.y - r),
        size = Size(r * 2, r * 2),
        alpha = 0.5f,
        style = Stroke(10.dp.toPx(), cap = StrokeCap.Round),
    )
}

// ── Glifo de huella o rostro ────────────────────────────────────────────────

/**
 * El glifo grande de «Activa huella o rostro» y del desbloqueo: una baldosa de vidrio con el ícono del método, tres anillos
 * (dos filos y un arco con cabo redondo en degradado) y un resplandor verde detrás. Con [escaneo] el arco da más vuelta y una línea
 * de luz cruza el ícono (el desbloqueo). Estático: sin animación que distraiga. El tamaño base es 260 dp (el de la maqueta); todo
 * escala con [tamano].
 */
@Composable
fun NxGlifoBiometrico(
    icono: ImageVector,
    modifier: Modifier = Modifier,
    tamano: Dp = 260.dp,
    escaneo: Boolean = false,
) {
    val c = NxTheme.colors
    val g1 = NxAcceso.g1(c.isDark)
    val g2 = NxAcceso.g2(c.isDark)
    val k = tamano.value / 260f
    val baldosa = (132f * k).dp
    val forma = RoundedCornerShape((40f * k).dp)
    Box(modifier.size(tamano).clearAndSetSemantics { }, contentAlignment = Alignment.Center) {
        Canvas(Modifier.size(tamano)) {
            val e = size.width / 260f
            val centro = Offset(size.width / 2, size.height / 2)
            // Resplandor: el verde de marca al 30 % que se apaga antes del borde.
            drawCircle(
                Brush.radialGradient(
                    colors = listOf(Color(0xFF1FB89A).copy(alpha = 0.30f), Color(0xFF1FB89A).copy(alpha = 0f)),
                    center = centro,
                    radius = 160f * e,
                ),
                radius = 160f * e,
                center = centro,
            )
            val pincel = Brush.linearGradient(
                colors = listOf(g1, g2),
                start = Offset(0f, 0f),
                end = Offset(size.width, size.height),
            )
            drawCircle(pincel, 126f * e, centro, alpha = 0.28f, style = Stroke(1.dp.toPx() * e.coerceAtLeast(0.8f)))
            drawCircle(pincel, 104f * e, centro, alpha = 0.40f, style = Stroke(1.dp.toPx() * e.coerceAtLeast(0.8f)))
            val r = 84f * e
            val grosor = 7f * e
            // 150/378 del perímetro de la maqueta (escaneo: 330/528) = 102° (225°) desde −100°.
            val barrido = if (escaneo) 225f else 102f
            drawArc(
                brush = pincel,
                startAngle = -100f,
                sweepAngle = barrido,
                useCenter = false,
                topLeft = Offset(centro.x - r, centro.y - r),
                size = Size(r * 2, r * 2),
                alpha = 0.85f,
                style = Stroke(grosor, cap = StrokeCap.Round),
            )
        }
        Box(
            Modifier.size(baldosa).nxVidrio(forma),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icono, contentDescription = null, tint = c.brandText, modifier = Modifier.size((82f * k).dp))
            if (escaneo) {
                Box(
                    Modifier
                        .align(Alignment.TopCenter)
                        .offset(y = baldosa * 0.46f)
                        .padding(horizontal = (14f * k).dp)
                        .fillMaxWidth()
                        .height(3.dp)
                        .clip(RoundedCornerShape(2.dp))
                        .background(
                            Brush.horizontalGradient(
                                listOf(Color.Transparent, g1, g2, Color.Transparent),
                            ),
                        ),
                )
            }
        }
    }
}

// ── Enlace grande de pantalla completa («Ahora no», «Cerrar sesión») ───────

/**
 * El texto-botón de una línea que va bajo el botón principal («Ahora no», «Cerrar sesión»): 52 dp de alto (≥ 48), letra de 17
 * seminegrita. [descripcion] es lo que lee TalkBack cuando el texto solo no basta.
 */
@Composable
fun NxEnlaceAcceso(
    texto: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    color: Color = NxTheme.colors.fg2,
    enabled: Boolean = true,
    descripcion: String? = null,
) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = 52.dp)
            .clip(NxShapes.Boton)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .then(if (descripcion != null) Modifier.semantics { contentDescription = descripcion } else Modifier),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            texto,
            fontSize = 17.sp,
            fontWeight = FontWeight.SemiBold,
            color = color,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
        )
    }
}
