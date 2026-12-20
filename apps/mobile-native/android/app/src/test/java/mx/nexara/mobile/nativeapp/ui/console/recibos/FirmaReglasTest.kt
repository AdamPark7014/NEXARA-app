package mx.nexara.mobile.nativeapp.ui.console.recibos

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** La firma del recibo: el PNG que el API revisa por sus bytes y el trazo mínimo para no mandar un lienzo vacío. */
class FirmaReglasTest {

    private val magic = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)

    private fun png(tamano: Int): ByteArray = magic + ByteArray(tamano - magic.size) { 7 }

    private fun trazo(n: Int, paso: Float = 20f): List<PuntoFirma> = List(n) { PuntoFirma(it * paso, 10f + (it % 3) * 4f) }

    @Test
    fun `el png sale mas grande que el minimo del contrato`() {
        assertTrue(FirmaReglas.ANCHO_PNG >= FirmaReglas.MIN_ANCHO_PNG)
        assertTrue(FirmaReglas.ALTO_PNG >= FirmaReglas.MIN_ALTO_PNG)
        assertEquals(600, FirmaReglas.MIN_ANCHO_PNG)
        assertEquals(200, FirmaReglas.MIN_ALTO_PNG)
        // El lienzo de la pantalla tiene la proporción del PNG: el trazo no se deforma al pasarlo.
        assertEquals(FirmaReglas.ANCHO_PNG.toFloat() / FirmaReglas.ALTO_PNG, FirmaReglas.PROPORCION, 0.0001f)
    }

    @Test
    fun `sin trazo no se puede firmar`() {
        assertFalse(FirmaReglas.trazoSuficiente(emptyList()))
        assertEquals(0f, FirmaReglas.largo(emptyList()), 0f)
    }

    @Test
    fun `un toque suelto o una rayita no es una firma`() {
        assertFalse(FirmaReglas.trazoSuficiente(listOf(listOf(PuntoFirma(5f, 5f)))))
        // Pocos puntos aunque el trazo sea largo.
        assertFalse(FirmaReglas.trazoSuficiente(listOf(listOf(PuntoFirma(0f, 0f), PuntoFirma(500f, 0f)))))
        // Muchos puntos pero casi sin recorrido.
        assertFalse(FirmaReglas.trazoSuficiente(listOf(List(30) { PuntoFirma(it * 0.5f, 0f) })))
    }

    @Test
    fun `un garabato con recorrido suficiente si cuenta`() {
        assertTrue(FirmaReglas.trazoSuficiente(listOf(trazo(20))))
        // Varios trazos cuentan juntos (la firma con una raya aparte).
        assertTrue(FirmaReglas.trazoSuficiente(listOf(trazo(5), trazo(5))))
    }

    @Test
    fun `la regla vale igual en un telefono chico y en una tableta`() {
        // El mismo garabato visto en un lienzo de 300 px (escala 3) pasa; a 900 px (escala 1) mide lo mismo en el PNG.
        val chico = listOf(trazo(12, paso = 12f))
        assertTrue(FirmaReglas.trazoSuficiente(chico, FirmaReglas.escalaA(300f)))
        assertEquals(3f, FirmaReglas.escalaA(300f), 0.0001f)
        assertEquals(1f, FirmaReglas.escalaA(900f), 0.0001f)
        assertEquals(1f, FirmaReglas.escalaA(0f), 0f)
    }

    @Test
    fun `el largo suma todos los trazos`() {
        val a = listOf(PuntoFirma(0f, 0f), PuntoFirma(3f, 4f))
        val b = listOf(PuntoFirma(10f, 10f), PuntoFirma(10f, 20f))
        assertEquals(15f, FirmaReglas.largo(listOf(a, b)), 0.0001f)
    }

    @Test
    fun `el png se revisa por sus bytes`() {
        assertNull(FirmaReglas.faltaDelPng(png(2_000)))
        assertEquals("Falta tu firma", FirmaReglas.faltaDelPng(null))
        assertEquals("Falta tu firma", FirmaReglas.faltaDelPng(ByteArray(0)))
        // Un JPEG o texto con extensión png no pasa.
        assertEquals("La firma debe ser una imagen PNG", FirmaReglas.faltaDelPng(ByteArray(2_000) { 1 }))
        assertEquals("La firma está vacía; traza tu firma", FirmaReglas.faltaDelPng(png(300)))
        assertEquals("La firma pesa más de 1 MB", FirmaReglas.faltaDelPng(png(FirmaReglas.MAX_BYTES + 1)))
        assertNull(FirmaReglas.faltaDelPng(png(FirmaReglas.MAX_BYTES)))
        assertNull(FirmaReglas.faltaDelPng(png(FirmaReglas.MIN_BYTES)))
    }
}
