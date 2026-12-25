package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt

/** El teal claro del logotipo: arranque del degradado del anillo (el mismo `NxSpectrum.teal` de iOS). */
private val TealEspectro = Color(0xFF1FB89A)

/**
 * El anillo de «en curso» de la app: avance contra el plan en un degradado de marca (teal claro → verde de marca), ámbar si
 * ya se pasó, con el porcentaje adentro. Al aparecer el trazo crece desde cero en 0.8 s. Es el mismo lenguaje que iOS
 * (`NxAnilloEnVivo`) y reemplaza la barra de 6 dp de la tarjeta «Ahora», que casi no se veía.
 */
@Composable
fun NxAnilloEnVivo(
    avance: Float,
    modifier: Modifier = Modifier,
    excedida: Boolean = false,
    tamano: Dp = 64.dp,
    grosor: Dp = 7.dp,
    conPorcentaje: Boolean = true,
) {
    val c = NxTheme.colors
    val final = avance.coerceIn(0f, 1f)
    val crecido = remember { Animatable(0f) }
    LaunchedEffect(final) { crecido.animateTo(final, tween(durationMillis = 800, easing = FastOutSlowInEasing)) }
    val pista = c.borderStrong.copy(alpha = 0.55f)
    val brand = c.brand
    val ambar = c.warning
    Box(modifier.size(tamano).clearAndSetSemantics { }, contentAlignment = Alignment.Center) {
        Canvas(Modifier.size(tamano)) {
            val g = grosor.toPx()
            val esquina = Offset(g / 2, g / 2)
            val lado = Size(size.width - g, size.height - g)
            drawArc(pista, 0f, 360f, false, topLeft = esquina, size = lado, style = Stroke(width = g))
            val barrido = 360f * crecido.value
            if (barrido > 0f) {
                // El degradado de barrido arranca en 0° (a la derecha); se gira el lienzo −90° para que empiece arriba, como el trazo.
                rotate(-90f) {
                    val trazo = if (excedida) {
                        Brush.linearGradient(listOf(ambar, ambar))
                    } else {
                        Brush.sweepGradient(
                            0f to TealEspectro,
                            (barrido / 360f).coerceAtLeast(0.05f) to brand,
                            1f to brand,
                        )
                    }
                    drawArc(trazo, 0f, barrido, false, topLeft = esquina, size = lado, style = Stroke(width = g, cap = StrokeCap.Round))
                }
            }
        }
        if (conPorcentaje) {
            Text(
                "${(avance.coerceIn(0f, 9.99f) * 100).roundToInt()} %",
                style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold, fontFeatureSettings = "tnum"),
                color = if (excedida) c.warningText else c.brandText,
                maxLines = 1,
            )
        }
    }
}
