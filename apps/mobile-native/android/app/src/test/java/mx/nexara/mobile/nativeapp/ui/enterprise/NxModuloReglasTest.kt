package mx.nexara.mobile.nativeapp.ui.enterprise

import java.io.File
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Ola 1 de UI/UX de teléfono (19-12-2026): cifras compactas, tinta de módulo legible y un solo idioma de botón. */
class NxModuloReglasTest {

    @Test
    fun `una cifra en cero o vacia no se muestra`() {
        listOf("0", "\$0", "\$0.00", "0 h", "—", "", "  ", "0%", "\$0.0").forEach { assertTrue("«$it» es una cifra vacía", nxCifraVacia(it)) }
        listOf("1", "\$2,270.50", "12", "0 de 8", "100", "\$0.01", "10:00").forEach { assertFalse("«$it» sí informa", nxCifraVacia(it)) }
    }

    @Test
    fun `la franja solo conserva las cifras con algo que decir`() {
        val cifras = listOf(
            NxMetric("a", "Por aprobar", "\$2,270.50"),
            NxMetric("b", "Por pagar", "\$0.00"),
            NxMetric("c", "Sin comprobante", "1"),
            NxMetric("d", "Pagado", "—"),
        )
        assertEquals(listOf("a", "c"), nxCifrasVisibles(cifras).map { it.clave })
        assertTrue(nxCifrasVisibles(listOf(NxMetric("x", "Todo", "0"))).isEmpty())
    }

    @Test
    fun `el texto de la tinta se lee sobre su fondo suave y sobre la tarjeta`() {
        fun contraste(a: androidx.compose.ui.graphics.Color, b: androidx.compose.ui.graphics.Color): Double {
            val la = NxOklch.luminanciaRelativa(a); val lb = NxOklch.luminanciaRelativa(b)
            return (maxOf(la, lb) + 0.05) / (minOf(la, lb) + 0.05)
        }
        for (oscuro in listOf(false, true)) {
            val tarjeta = if (oscuro) mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Dark.Surface else mx.nexara.mobile.nativeapp.ui.theme.NxTokens.Light.Surface
            ModulosRules.CATALOGO.filter { it.familia != NxFamiliaModulo.PLATAFORMA }.forEach { m ->
                val t = NxTintas.deModulo(m.familia, m.variacion, oscuro)
                val sobreSuave = contraste(t.texto, t.suave)
                val sobreTarjeta = contraste(t.texto, tarjeta)
                assertTrue("${m.etiqueta} (oscuro=$oscuro): texto sobre suave ${"%.2f".format(sobreSuave)}", sobreSuave >= 4.5)
                assertTrue("${m.etiqueta} (oscuro=$oscuro): texto sobre tarjeta ${"%.2f".format(sobreTarjeta)}", sobreTarjeta >= 4.5)
            }
        }
    }

    /**
     * Punto 5: una sola variante de botón. Las pantallas importan `Button`, `OutlinedButton` y `TextButton` de
     * `ui.enterprise` (radio único, principal en tinta); solo los dos archivos de otro hilo (formulario de actividad y alta de
     * cotización) conservan, de momento, los de Material.
     */
    @Test
    fun `ninguna pantalla usa los botones de Material con su pildora`() {
        val permitidos = setOf("CoreActivityFormScreen.kt", "NuevaCotizacionScreen.kt")
        val raiz = listOf(File("src/main/java"), File("app/src/main/java")).first { it.isDirectory }
        val culpables = raiz.walkTopDown()
            .filter { it.isFile && it.extension == "kt" && it.name !in permitidos && !it.path.replace('\\', '/').contains("/ui/enterprise/") }
            .filter { f ->
                f.readLines().any { l ->
                    l.trim() in setOf(
                        "import androidx.compose.material3.Button",
                        "import androidx.compose.material3.OutlinedButton",
                        "import androidx.compose.material3.TextButton",
                    ) || l.contains("androidx.compose.material3.TextButton(") || l.contains("androidx.compose.material3.Button(")
                }
            }
            .map { it.name }.toList()
        assertTrue("Importan el botón de Material en vez del del sistema: $culpables", culpables.isEmpty())
    }

    @Test
    fun `la barra activa en verde es una sola constante`() {
        // Si Adam la rechaza se cambia ESTE valor y nada más (NxNavigation.kt); la prueba solo recuerda dónde vive.
        assertTrue(BARRA_ACTIVA_EN_VERDE)
    }
}
