package mx.nexara.mobile.nativeapp.ui.enterprise

import android.graphics.Paint
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.unit.dp
import kotlin.math.cos
import kotlin.random.Random

/**
 * El mapa de los módulos (Actividades y Asistencia) DIBUJADO, solo para las capturas de la JVM: Robolectric no carga Google Play Services ni
 * baja mosaicos. Usa el MISMO encuadre (zoom y centro de [NxMapaMedidas], mismo relleno y margen) que `NxMapaModuloGoogle`, la misma línea
 * de ruta, el mismo círculo de precisión y los mismos pines. Sirve para revisar la distribución, NO es una captura de los mosaicos reales.
 */
@Composable
internal fun MapaDeCapturaModulo(spec: NxMapaModuloSpec, modifier: Modifier, relleno: PaddingValues) {
    if (spec.pines.isEmpty()) return
    val oscuro = NxTheme.colors.isDark
    Canvas(modifier.clipToBounds()) {
        val tierra = if (oscuro) Color(0xFF192A2A) else Color(0xFFDCE8DF)
        val manzana = if (oscuro) Color(0xFF1B2831) else Color(0xFFEEF2EA)
        val calle = if (oscuro) Color(0xFF2A3A45) else Color(0xFFFFFFFF)
        val avenida = if (oscuro) Color(0xFF3D5560) else Color(0xFFFCE9B8)
        val agua = if (oscuro) Color(0xFF0D1B25) else Color(0xFFBFDDE6)
        drawRect(tierra, size = size)
        val azar = Random(7)
        repeat(34) {
            val x = azar.nextFloat() * size.width
            val y = azar.nextFloat() * size.height
            drawRect(manzana, topLeft = Offset(x, y), size = Size(30.dp.toPx() + azar.nextFloat() * 50.dp.toPx(), 18.dp.toPx() + azar.nextFloat() * 30.dp.toPx()))
        }
        val rio = Path().apply {
            moveTo(-10f, size.height * 0.15f)
            cubicTo(size.width * 0.3f, size.height * 0.9f, size.width * 0.6f, -size.height * 0.2f, size.width + 10f, size.height * 0.7f)
        }
        drawPath(rio, agua, style = Stroke(width = 14.dp.toPx(), cap = StrokeCap.Round))
        repeat(12) {
            val y = azar.nextFloat() * size.height
            drawLine(calle, Offset(0f, y), Offset(size.width, y + (azar.nextFloat() - 0.5f) * 70.dp.toPx()), strokeWidth = 4.dp.toPx())
        }
        repeat(10) {
            val x = azar.nextFloat() * size.width
            drawLine(calle, Offset(x, 0f), Offset(x + (azar.nextFloat() - 0.5f) * 90.dp.toPx(), size.height), strokeWidth = 4.dp.toPx())
        }
        drawLine(avenida, Offset(0f, size.height * 0.55f), Offset(size.width, size.height * 0.4f), strokeWidth = 7.dp.toPx())

        // El encuadre de `NxMapaModuloGoogle`: los pines y la ruta, el área libre que deja el relleno y el mismo margen.
        val d = density
        val izquierda = relleno.calculateLeftPadding(androidx.compose.ui.unit.LayoutDirection.Ltr).toPx()
        val derecha = relleno.calculateRightPadding(androidx.compose.ui.unit.LayoutDirection.Ltr).toPx()
        val arriba = relleno.calculateTopPadding().toPx()
        val abajo = relleno.calculateBottomPadding().toPx()
        val anchoArea = size.width - izquierda - derecha
        val altoArea = size.height - arriba - abajo
        val puntos = (spec.pines.map { it.punto } + spec.ruta).distinct()
        val margen = if (spec.pines.any { it.tipo != NxPinTipo.LUGAR && it.tipo != NxPinTipo.PROPIA }) 22f else 10f
        val zoom = NxMapaMedidas.zoomPara(puntos, anchoArea / d, altoArea / d, margen)
        val centro = NxMapaMedidas.centro(puntos)
        val pxPorGrado = (NxMapaMedidas.dpPorGradoLng(zoom) * d).toFloat()
        val k = cos(Math.toRadians(centro.lat)).toFloat()
        fun donde(p: NxPuntoMapa) = Offset(
            x = izquierda + anchoArea / 2f + (p.lng - centro.lng).toFloat() * pxPorGrado,
            y = arriba + altoArea / 2f - (p.lat - centro.lat).toFloat() * pxPorGrado / k,
        )

        // La línea de la ruta.
        if (spec.ruta.size >= 2) {
            val linea = Path()
            spec.ruta.forEachIndexed { i, p -> donde(p).let { if (i == 0) linea.moveTo(it.x, it.y) else linea.lineTo(it.x, it.y) } }
            drawPath(linea, Color(0xFF168570).copy(alpha = 0.85f), style = Stroke(width = 4.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
        // El círculo de precisión alrededor de la posición propia.
        val radio = NxMapaPrecision.radio(spec.precisionM)
        val propio = spec.pines.firstOrNull { it.tipo == NxPinTipo.PROPIA }
        if (radio != null && propio != null) {
            val metrosPorGrado = 111_320f * k
            val r = (radio / metrosPorGrado) * pxPorGrado
            val cielo = Color(0xFF3AA9CC)
            val c = donde(propio.punto)
            drawCircle(cielo.copy(alpha = 0.18f), r, c)
            drawCircle(cielo.copy(alpha = 0.70f), r, c, style = Stroke(width = 2.dp.toPx()))
        }

        val pintura = Paint(Paint.ANTI_ALIAS_FLAG)
        // Los pines propios y el elegido encima de los demás, como el zIndex del mapa real.
        spec.pines.withIndex().sortedBy { (i, p) -> if (spec.seleccion == i) 2 else if (p.tipo == NxPinTipo.PROPIA) 1 else 0 }.forEach { (i, pin) ->
            val c = donde(pin.punto)
            when (pin.tipo) {
                NxPinTipo.LUGAR -> {
                    val r = 11.dp.toPx()
                    val cabeza = Offset(c.x, c.y - 26.dp.toPx())
                    val teal = Color(0xFF1AAE8E)
                    val cola = Path().apply {
                        moveTo(cabeza.x - r * 0.8f, cabeza.y + r * 0.6f)
                        lineTo(c.x, c.y)
                        lineTo(cabeza.x + r * 0.8f, cabeza.y + r * 0.6f)
                        close()
                    }
                    drawPath(cola, teal)
                    drawCircle(teal, r, cabeza)
                    drawCircle(Color.White, r * 0.42f, cabeza)
                }
                NxPinTipo.PROPIA -> {
                    drawCircle(Color(0xFF3AA9CC).copy(alpha = 0.28f), 14.dp.toPx(), c)
                    drawCircle(Color.White, 8.dp.toPx(), c)
                    drawCircle(Color(0xFF3AA9CC), 6.dp.toPx(), c)
                }
                else -> {
                    val elegido = spec.seleccion == i
                    val fondo = when (pin.tipo) {
                        NxPinTipo.PERSONA_ATRASADA -> Color(0xFFC93C3C)
                        NxPinTipo.PERSONA_SIN_ACTIVIDAD -> Color(0xFFB7791F)
                        else -> if (elegido) Color(0xFF0E5A4A) else Color(0xFF168570)
                    }
                    if (elegido) drawCircle(Color(0xFF168570).copy(alpha = 0.33f), 22.dp.toPx(), c)
                    val rBlanco = if (elegido) 16.dp.toPx() else 15.dp.toPx()
                    drawCircle(Color.White, rBlanco, c)
                    drawCircle(fondo, rBlanco - 2.dp.toPx(), c)
                    pintura.color = android.graphics.Color.WHITE
                    pintura.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
                    pintura.textAlign = Paint.Align.CENTER
                    pintura.textSize = (if (elegido) 13 else 11).dp.toPx()
                    val base = c.y - (pintura.descent() + pintura.ascent()) / 2f
                    drawContext.canvas.nativeCanvas.drawText(pin.iniciales?.takeIf { it.isNotBlank() } ?: "?", c.x, base, pintura)
                }
            }
        }
        // El logo de Google, abajo a la izquierda por encima del relleno: aquí una marca de texto en el mismo lugar.
        pintura.color = (if (oscuro) android.graphics.Color.argb(200, 230, 235, 240) else android.graphics.Color.argb(190, 95, 99, 104))
        pintura.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        pintura.textAlign = Paint.Align.LEFT
        pintura.textSize = 13.dp.toPx()
        drawContext.canvas.nativeCanvas.drawText("Google", 6.dp.toPx() + izquierda, size.height - abajo - 6.dp.toPx(), pintura)
    }
}
