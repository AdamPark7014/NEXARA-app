package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * Íconos rellenos a color de la maqueta aprobada «Tres vertientes, un menú de cuadros» (12-12-2026), los mismos dibujos
 * que la web (`components/ui/IconoColor.tsx`): formas sólidas de dos o tres colores sobre un cuadro blanco. Se dibujan
 * en una rejilla de 32 × 32. Decorativos: el nombre va escrito al lado.
 */
object NxIconoColor {
    private val teal = Color(0xFF2BB3A0)
    private val azul = Color(0xFF3B7DD8)
    private val azulCl = Color(0xFF9CC2F0)
    private val morado = Color(0xFF7C62C9)
    private val moradoCl = Color(0xFFC6B8EE)
    private val naranja = Color(0xFFF08A3C)
    private val amarillo = Color(0xFFF5B942)
    private val rosa = Color(0xFFC9507A)
    private val rojo = Color(0xFFD9483B)
    private val cafe = Color(0xFFA0612F)
    private val tinta = Color(0xFF2C3442)

    /** Dibujo por clave del módulo (clave de `CoreKeys` en minúsculas o nombre de la vertiente). */
    private val DE_CLAVE: Map<String, String> = mapOf(
        "proyectos" to "barras", "kpis_equipo" to "desempeno", "desempeno" to "desempeno",
        "cotizaciones" to "cotizaciones", "documentos" to "documentos", "ventas" to "ventas",
        "servicios" to "servicios", "operativo" to "operativo", "comercial" to "comercial",
        "almacen" to "almacen", "herramientas" to "herramientas", "vehiculos" to "vehiculo",
        "reuniones" to "reuniones", "gastos" to "tarjeta", "viaticos" to "tarjeta", "pagos_empleados" to "tarjeta",
        "aprobaciones" to "aprobaciones", "usuarios" to "usuarios", "actividades" to "actividades",
        "asistencia" to "asistencia", "chat" to "chat",
    )

    fun tiene(clave: String?): Boolean = clave != null && DE_CLAVE.containsKey(clave.lowercase())

    internal fun dibujo(clave: String): String? = DE_CLAVE[clave.lowercase()]

    internal fun DrawScope.pintar(nombre: String) {
        val u = size.minDimension / 32f
        fun r(x: Float, y: Float, w: Float, h: Float, c: Color, radio: Float = 0f, a: Float = 1f) =
            drawRoundRect(c, Offset(x * u, y * u), Size(w * u, h * u), CornerRadius(radio * u), alpha = a)
        fun c(x: Float, y: Float, rad: Float, col: Color, a: Float = 1f) = drawCircle(col, rad * u, Offset(x * u, y * u), alpha = a)
        fun p(col: Color, vararg pts: Pair<Float, Float>) {
            val path = Path().apply {
                moveTo(pts[0].first * u, pts[0].second * u)
                pts.drop(1).forEach { lineTo(it.first * u, it.second * u) }
                close()
            }
            drawPath(path, col)
        }
        fun l(col: Color, ancho: Float, vararg pts: Pair<Float, Float>) {
            val path = Path().apply {
                moveTo(pts[0].first * u, pts[0].second * u)
                pts.drop(1).forEach { lineTo(it.first * u, it.second * u) }
            }
            drawPath(path, col, style = Stroke(ancho * u, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
        when (nombre) {
            "barras" -> { r(5f, 15f, 6f, 12f, amarillo, 2f); r(13f, 9f, 6f, 18f, azul, 2f); r(21f, 4f, 6f, 23f, amarillo, 2f, .85f); r(21f, 4f, 6f, 10f, naranja, 2f) }
            "actividades" -> { r(5f, 7f, 22f, 4.5f, teal, 2.25f); r(5f, 14f, 15f, 4.5f, naranja, 2.25f); r(5f, 21f, 19f, 4.5f, teal, 2.25f, .7f) }
            "asistencia" -> { c(15f, 17f, 11f, morado); l(Color.White, 2.6f, 15f to 10f, 15f to 17.5f, 20f to 20.5f); c(26f, 6f, 3.5f, naranja) }
            "desempeno" -> { c(16f, 16f, 12f, teal, .35f); c(16f, 16f, 7.5f, teal); c(16f, 16f, 3.5f, morado) }
            "cotizaciones", "documentos" -> {
                r(6f, 4f, 15f, 19f, if (nombre == "documentos") naranja else azulCl, 3f); r(11f, 9f, 15f, 19f, azul, 3f)
                r(14.5f, 15f, 8f, 2.2f, Color.White, 1.1f); r(14.5f, 20f, 6f, 2.2f, Color.White, 1.1f)
            }
            "tarjeta" -> { r(3f, 7f, 26f, 18f, rosa, 4f); r(3f, 11f, 26f, 4f, teal); r(7f, 19f, 8f, 2.5f, Color.White, 1.25f, .85f) }
            "vehiculo" -> { p(cafe, 8f to 13f, 10.5f to 8f, 21.5f to 8f, 24f to 13f); r(3f, 13f, 26f, 9f, naranja, 3f); c(9.5f, 23f, 3.2f, tinta); c(22.5f, 23f, 3.2f, tinta) }
            "herramientas" -> {
                rotate(45f, Offset(16f * u, 16f * u)) { drawRoundRect(azul, Offset(14f * u, 2f * u), Size(4.5f * u, 28f * u), CornerRadius(2.25f * u)) }
                rotate(-45f, Offset(16f * u, 16f * u)) { drawRoundRect(naranja, Offset(14f * u, 2f * u), Size(4.5f * u, 28f * u), CornerRadius(2.25f * u)) }
            }
            "reuniones" -> { r(4f, 6f, 24f, 21f, moradoCl, 5f); r(4f, 6f, 24f, 7f, morado, 3.5f); r(9f, 17f, 5f, 4.5f, Color.White, 1.2f); r(17f, 17f, 5f, 4.5f, Color.White, 1.2f) }
            "ventas" -> { p(azul, 4f to 6f, 28f to 6f, 19f to 17f, 19f to 25f, 13f to 28f, 13f to 17f); p(amarillo, 4f to 6f, 28f to 6f, 24.4f to 10.4f, 7.6f to 10.4f) }
            "usuarios" -> { c(16f, 10f, 5.5f, tinta); p(teal, 5f to 26f, 7f to 20f, 12f to 16.5f, 20f to 16.5f, 25f to 20f, 27f to 26f) }
            "almacen" -> { p(cafe, 16f to 3f, 28f to 9f, 28f to 23f, 16f to 29f, 4f to 23f, 4f to 9f); l(amarillo, 2.4f, 4f to 9f, 16f to 15f, 28f to 9f); l(amarillo, 2.4f, 16f to 15f, 16f to 29f) }
            "aprobaciones" -> { c(16f, 16f, 12f, teal); l(Color.White, 3f, 10.5f to 16.5f, 14.3f to 20.3f, 21.8f to 12.3f) }
            "chat" -> { r(5f, 3f, 22f, 18f, azul, 4f); p(azul, 9f to 19f, 15f to 19f, 9f to 26f); c(11f, 12f, 1.8f, Color.White); c(16f, 12f, 1.8f, Color.White); c(21f, 12f, 1.8f, Color.White) }
            "servicios" -> { r(12f, 3f, 8f, 26f, morado, 2.5f); r(3f, 12f, 26f, 8f, teal, 2.5f, .9f) }
            "operativo" -> { c(8f, 8f, 3.5f, azul); l(cafe, 4.5f, 6f to 17f, 13f to 24f, 27f to 7f) }
            "comercial" -> { l(azul, 3f, 3f to 5f, 7f to 5f, 10f to 19f, 25f to 19f, 28f to 9f, 9f to 9f); p(azulCl, 10.5f to 9f, 27f to 9f, 24.6f to 17f, 12.2f to 17f); c(12f, 25f, 2.6f, naranja); c(23f, 25f, 2.6f, naranja) }
        }
    }
}

/** El dibujo solo, del tamaño [lado]. */
@Composable
fun NxIconoColorDibujo(clave: String, lado: Dp, modifier: Modifier = Modifier) {
    val nombre = NxIconoColor.dibujo(clave) ?: return
    Canvas(modifier.size(lado)) { with(NxIconoColor) { pintar(nombre) } }
}

/** El dibujo sobre su cuadro blanco con sombra suave, como los módulos de la maqueta. */
@Composable
fun NxIconoColorCuadro(clave: String, lado: Dp = 52.dp, modifier: Modifier = Modifier) {
    val forma = RoundedCornerShape(lado * 0.3f)
    Box(
        modifier
            .size(lado)
            .shadow(6.dp, forma, ambientColor = Color(0x33101828), spotColor = Color(0x33101828))
            .clip(forma)
            .background(NxColors.Card),
        contentAlignment = Alignment.Center,
    ) {
        NxIconoColorDibujo(clave, lado * 0.58f)
    }
}
