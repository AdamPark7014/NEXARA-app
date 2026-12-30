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
    private val tealCl = Color(0xFFBFE9E1)
    private val tealOsc = Color(0xFF14806F)
    private val verde = Color(0xFF3FAE6B)
    private val verdeCl = Color(0xFFBFE6CC)
    private val gris = Color(0xFF6B7686)

    /** Dibujo por clave del módulo (clave de `CoreKeys` en minúsculas o nombre de la vertiente). */
    private val DE_CLAVE: Map<String, String> = mapOf(
        "proyectos" to "barras", "kpis_equipo" to "desempeno", "desempeno" to "desempeno",
        "cotizaciones" to "cotizaciones", "documentos" to "documentos", "ventas" to "ventas",
        "servicios" to "servicios", "operativo" to "operativo", "comercial" to "comercial",
        "almacen" to "almacen", "herramientas" to "herramientas", "vehiculos" to "vehiculo",
        "reuniones" to "reuniones", "gastos" to "tarjeta", "viaticos" to "maleta", "pagos_empleados" to "pagos",
        "aprobaciones" to "aprobaciones", "usuarios" to "usuarios", "actividades" to "actividades",
        "supervision" to "supervision", "invoicing" to "factura", "viatics" to "maleta", "users" to "usuarios", "facturas" to "factura", "control" to "control",
        "asistencia" to "asistencia", "chat" to "chat",
        // Pestañas de la barra de abajo (21-12): el mismo estilo de color que los módulos.
        "tab-inicio" to "inicio", "tab-actividades" to "actividades", "tab-chat" to "chat",
        "tab-asistencia" to "asistencia", "tab-modulos" to "modulos",
    )

    /** Los dibujos por su nombre (filas de lista de la maqueta 21-12: «actividades», «desempeno», «pagos»…). */
    val NOMBRES: Set<String> = setOf(
        "barras", "actividades", "asistencia", "desempeno", "cotizaciones", "documentos", "planos", "maleta", "inicio",
        "modulos", "tarjeta", "pagos", "factura", "vehiculo", "herramientas", "reuniones", "ventas", "usuarios",
        "incidencias", "almacen", "aprobaciones", "comida", "chat", "servicios", "operativo", "comercial", "control", "supervision", "salida",
    )

    fun tiene(clave: String?): Boolean = clave != null && dibujo(clave) != null

    /** Acepta el nombre del módulo («PAGOS_EMPLEADOS»), su clave («erp-pagos-empleados») o el del dibujo («pagos»). */
    internal fun dibujo(clave: String): String? {
        val k = clave.lowercase()
        return DE_CLAVE[k] ?: DE_CLAVE[k.removePrefix("erp-").replace('-', '_')] ?: k.takeIf { it in NOMBRES }
    }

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
            "barras" -> { r(4f, 15f, 6.5f, 13f, amarillo, 2f); r(12.75f, 9f, 6.5f, 19f, azul, 2f); r(21.5f, 4f, 6.5f, 24f, naranja, 2f) }
            "actividades" -> { r(5f, 5f, 22f, 24f, tealCl, 4f); r(11f, 2.5f, 10f, 5.5f, teal, 2f); c(10.5f, 13f, 2f, teal); r(14f, 11.9f, 9f, 2.2f, tealOsc, 1.1f); c(10.5f, 18.5f, 2f, teal); r(14f, 17.4f, 9f, 2.2f, tealOsc, 1.1f); c(10.5f, 24f, 2f, naranja); r(14f, 22.9f, 6f, 2.2f, tealOsc, 1.1f) }
            "asistencia" -> { r(5f, 4f, 22f, 25f, azul, 4f); r(12.5f, 2f, 7f, 4.5f, tinta, 2f); c(16f, 12.5f, 4f, Color.White); r(10f, 18.5f, 12f, 5f, Color.White, 2.5f); c(24f, 24f, 6f, verde); l(Color.White, 2.2f, 21.2f to 24.2f, 23.3f to 26.2f, 26.8f to 22.4f) }
            "desempeno" -> { l(naranja, 2.4f, 8.5f to 7.5f, 5.5f to 7.5f, 5.5f to 10.5f, 6.5f to 13.5f, 10.5f to 15.5f); l(naranja, 2.4f, 23.5f to 7.5f, 26.5f to 7.5f, 26.5f to 10.5f, 25.5f to 13.5f, 21.5f to 15.5f); r(8.5f, 4f, 15f, 9f, amarillo, 1.5f); c(16f, 13f, 7.5f, amarillo); r(14.5f, 19f, 3f, 5f, naranja, 0f); r(9.5f, 23.5f, 13f, 4.5f, cafe, 2f) }
            "cotizaciones" -> { r(5f, 3f, 16f, 21f, azulCl, 3f); r(10f, 8f, 17f, 21f, azul, 3f); r(13.5f, 13f, 10f, 2.2f, Color.White, 1.1f); r(13.5f, 17.5f, 10f, 2.2f, Color.White, 1.1f, 0.8f); r(13.5f, 22f, 6f, 2.2f, amarillo, 1.1f) }
            "documentos" -> { r(3f, 5.5f, 11f, 6f, naranja, 2f); r(3f, 8f, 26f, 19f, naranja, 3f); r(7f, 10f, 18f, 8f, Color.White, 1.5f); r(3f, 13f, 26f, 15f, amarillo, 3f) }
            "planos" -> { r(4f, 24f, 12f, 3.5f, gris, 1.75f); r(8.5f, 15f, 3f, 10f, gris, 1.5f); r(4f, 7f, 20f, 10f, azul, 3.5f); r(23f, 8.5f, 5f, 7f, tinta, 2f); c(9f, 12f, 1.8f, rojo) }
            "maleta" -> { r(11.5f, 3.5f, 9f, 8f, tinta, 3f); r(14f, 6f, 4f, 4f, Color.White, 1f); r(3f, 9f, 26f, 19f, azul, 4f); r(8.5f, 9f, 3f, 19f, azulCl, 0f); r(20.5f, 9f, 3f, 19f, azulCl, 0f); r(3f, 16f, 26f, 2.4f, tinta, 0f, 0.25f) }
            "inicio" -> { r(6f, 13f, 20f, 16f, tealCl, 3f); p(teal, 16f to 3f, 29.5f to 14.5f, 2.5f to 14.5f); r(13f, 19f, 6f, 10f, tealOsc, 2f) }
            "modulos" -> { r(3f, 3f, 12f, 12f, azul, 3.5f); r(17f, 3f, 12f, 12f, naranja, 6f); r(3f, 17f, 12f, 12f, amarillo, 3.5f); r(17f, 17f, 12f, 12f, teal, 3.5f) }
            "tarjeta" -> { r(5f, 5f, 20f, 9f, tealCl, 2.5f); r(3f, 9f, 26f, 19f, teal, 4f); r(19f, 15f, 10f, 7f, tealOsc, 3f); c(23f, 18.5f, 1.5f, Color.White) }
            "pagos" -> { r(6f, 5f, 23f, 15f, verdeCl, 3f); r(3f, 11f, 23f, 15f, verde, 3f); c(14.5f, 18.5f, 3.6f, Color.White); c(7f, 15f, 1.3f, Color.White, 0.7f); c(22f, 22f, 1.3f, Color.White, 0.7f) }
            "comida" -> { c(18f, 16f, 11f, naranja); c(18f, 16f, 7f, Color.White); c(18f, 16f, 4f, amarillo); r(3f, 4f, 1.6f, 8f, tinta, 0.8f); r(5.6f, 4f, 1.6f, 8f, tinta, 0.8f); r(3f, 10f, 4.2f, 3f, tinta, 1.2f); r(4.2f, 11f, 1.8f, 17f, tinta, 0.9f) }
            "factura" -> { p(rosa, 7f to 3f, 25f to 3f, 25f to 28f, 22f to 26f, 19f to 28f, 16f to 26f, 13f to 28f, 10f to 26f, 7f to 28f); r(11f, 8.5f, 10f, 2.2f, Color.White, 1.1f); r(11f, 13.5f, 10f, 2.2f, Color.White, 1.1f, 0.8f); r(11f, 18.5f, 6f, 2.2f, amarillo, 1.1f) }
            "vehiculo" -> { p(azulCl, 7f to 14f, 10f to 8f, 20f to 8f, 23f to 14f); r(3f, 13f, 26f, 10f, naranja, 3f); r(3f, 16f, 4f, 2.5f, amarillo, 1f); c(9.5f, 23.5f, 3.4f, tinta); c(9.5f, 23.5f, 1.3f, gris); c(22.5f, 23.5f, 3.4f, tinta); c(22.5f, 23.5f, 1.3f, gris) }
            "herramientas" -> { rotate(-45f, Offset(16f * u, 16f * u)) { r(15f, 4f, 2f, 14f, gris, 1f); r(13f, 17f, 6f, 12f, naranja, 3f) }; rotate(45f, Offset(16f * u, 16f * u)) { r(14.5f, 10f, 3f, 19f, azul, 1.5f); c(16f, 8f, 5.5f, azul); r(14.2f, 1.5f, 3.6f, 6f, Color.White, 1f) } }
            "reuniones" -> { r(4f, 6f, 24f, 22f, moradoCl, 5f); r(4f, 6f, 24f, 7.5f, morado, 3.5f); r(9f, 3f, 2.8f, 6f, tinta, 1.4f); r(20.2f, 3f, 2.8f, 6f, tinta, 1.4f); r(9f, 17f, 5f, 4.5f, Color.White, 1.2f); r(17f, 17f, 5f, 4.5f, naranja, 1.2f) }
            "ventas" -> { c(14f, 18f, 11f, rojo); c(14f, 18f, 7.5f, Color.White); c(14f, 18f, 4f, rojo); l(azul, 2.6f, 14f to 18f, 26f to 6f); l(azul, 2.6f, 22.5f to 4.5f, 27f to 5f, 27.5f to 9.5f) }
            "usuarios" -> { c(21.5f, 9.5f, 4.5f, azulCl); r(14f, 16f, 15f, 11f, azulCl, 5.5f); c(12f, 11f, 5f, tinta); r(3f, 18f, 18f, 10f, teal, 5f) }
            "incidencias" -> { p(rojo, 16f to 2.5f, 27.5f to 6.5f, 27.5f to 14.5f, 25.5f to 20.5f, 21f to 25.5f, 16f to 29f, 11f to 25.5f, 6.5f to 20.5f, 4.5f to 14.5f, 4.5f to 6.5f); p(naranja, 16f to 2.5f, 27.5f to 6.5f, 27.5f to 14.5f, 25.5f to 20.5f, 21f to 25.5f, 16f to 29f); r(14.5f, 9f, 3f, 10f, Color.White, 1.5f); c(16f, 22.5f, 1.9f, Color.White) }
            "almacen" -> { p(amarillo, 16f to 3f, 28f to 9f, 16f to 15f, 4f to 9f); p(naranja, 4f to 9f, 16f to 15f, 16f to 29f, 4f to 23f); p(cafe, 16f to 15f, 28f to 9f, 28f to 23f, 16f to 29f) }
            "aprobaciones" -> { c(16f, 16f, 12f, teal); l(Color.White, 3f, 10.5f to 16.5f, 14.3f to 20.3f, 21.8f to 12.3f) }
            // El plan y el cierre del día: el sol sobre la hoja palomeada. Con el dibujo de Actividades eran dos módulos iguales.
            "supervision" -> { c(16f, 13f, 6.5f, amarillo); l(naranja, 2.2f, 16f to 2.8f, 16f to 4f); l(naranja, 2.2f, 7.2f to 6f, 8.2f to 7f); l(naranja, 2.2f, 24.8f to 6f, 23.8f to 7f); r(4f, 15f, 24f, 13.5f, azul, 3.5f); r(8f, 18.8f, 8.5f, 2.2f, Color.White, 1.1f); r(8f, 23f, 6f, 2.2f, Color.White, 1.1f); l(Color.White, 2.2f, 18.8f to 21.8f, 20.8f to 23.8f, 24.4f to 19.6f) }
            // La puerta con flecha: «Salida» llevaba el alfiler de «Compartiendo tu ubicación».
            "salida" -> { r(5f, 4f, 14f, 24f, azul, 3f); r(8f, 7f, 8f, 18f, azulCl, 1.5f); c(14f, 16.5f, 1.3f, azul); l(naranja, 2.8f, 17f to 16f, 27.5f to 16f); l(naranja, 2.8f, 23.5f to 11.5f, 28f to 16f, 23.5f to 20.5f) }
            "chat" -> { r(5f, 3f, 22f, 18f, azul, 4f); p(azul, 9f to 19f, 15f to 19f, 9f to 26f); c(11f, 12f, 1.8f, Color.White); c(16f, 12f, 1.8f, Color.White); c(21f, 12f, 1.8f, Color.White) }
            "servicios" -> { l(morado, 3f, 6f to 18f, 6f to 15f, 6.6f to 11.58f, 8.34f to 8.57f, 11f to 6.34f, 14.26f to 5.15f, 17.74f to 5.15f, 21f to 6.34f, 23.66f to 8.57f, 25.4f to 11.58f, 26f to 15f, 26f to 18f); r(3.5f, 15f, 6.5f, 10f, morado, 3f); r(22f, 15f, 6.5f, 10f, morado, 3f); l(teal, 2.2f, 25f to 25f, 25f to 26f, 24.1f to 28.1f, 22f to 29f, 19f to 29f); c(18f, 29f, 2f, teal) }
            "operativo" -> { c(5.5f, 26f, 2.2f, teal); c(10.5f, 27f, 1.5f, teal); c(15f, 26f, 1.5f, teal); c(20f, 15f, 8f, naranja); p(naranja, 13f to 18.5f, 27f to 18.5f, 20f to 29f); c(20f, 15f, 3.2f, Color.White) }
            "control" -> { r(3f, 4f, 26f, 24f, tinta, 4.5f); r(8f, 10f, 16f, 2.4f, gris, 1.2f); c(13f, 11.2f, 3.2f, teal); r(8f, 19.6f, 16f, 2.4f, gris, 1.2f); c(20f, 20.8f, 3.2f, amarillo) }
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
        NxIconoColorDibujo(clave, lado * 0.68f)
    }
}
