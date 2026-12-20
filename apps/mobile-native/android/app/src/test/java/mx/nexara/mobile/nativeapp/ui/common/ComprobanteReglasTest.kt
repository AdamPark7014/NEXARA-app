package mx.nexara.mobile.nativeapp.ui.common

import mx.nexara.mobile.nativeapp.ui.common.ComprobanteReglas.Tipo
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Comprobante de pago: PDF o imagen, ≤ 10 MB, con el mime real y un nombre sin trampas (`docs/RECIBOS-NOMINA.md`). */
class ComprobanteReglasTest {

    @Test
    fun `el selector ofrece PDF e imagenes y nada mas`() {
        assertEquals(listOf("application/pdf", "image/*"), ComprobanteReglas.TIPOS_SELECTOR.toList())
    }

    @Test
    fun `clasifica por el mime real`() {
        assertEquals(Tipo.PDF, ComprobanteReglas.clasificar("application/pdf", "lo-que-sea"))
        assertEquals(Tipo.PDF, ComprobanteReglas.clasificar("Application/PDF", null))
        assertEquals(Tipo.IMAGEN, ComprobanteReglas.clasificar("image/jpeg", "banco.pdf"))
        assertEquals(Tipo.IMAGEN, ComprobanteReglas.clasificar("image/heic", null))
    }

    @Test
    fun `un mime de otra cosa no se acepta aunque el nombre diga pdf`() {
        assertNull(ComprobanteReglas.clasificar("text/html", "banco.pdf"))
        assertNull(ComprobanteReglas.clasificar("application/zip", "comprobante.jpg"))
        assertNull(ComprobanteReglas.clasificar("video/mp4", null))
    }

    @Test
    fun `sin mime o con octet-stream manda la extension`() {
        assertEquals(Tipo.PDF, ComprobanteReglas.clasificar(null, "SPEI.PDF"))
        assertEquals(Tipo.PDF, ComprobanteReglas.clasificar("application/octet-stream", "spei.pdf"))
        assertEquals(Tipo.IMAGEN, ComprobanteReglas.clasificar("", "captura.PNG"))
        assertEquals(Tipo.IMAGEN, ComprobanteReglas.clasificar("*/*", "foto.heic"))
        assertNull(ComprobanteReglas.clasificar(null, "hoja.xlsx"))
        assertNull(ComprobanteReglas.clasificar(null, null))
        assertNull(ComprobanteReglas.clasificar(null, "sin-extension"))
    }

    @Test
    fun `limites de tamano de un PDF y de una imagen`() {
        assertNull(ComprobanteReglas.faltaDelArchivo(Tipo.PDF, 1))
        assertNull(ComprobanteReglas.faltaDelArchivo(Tipo.PDF, ComprobanteReglas.MAX_BYTES))
        assertEquals(
            "El PDF pesa más de 10 MB. Elige uno más ligero.",
            ComprobanteReglas.faltaDelArchivo(Tipo.PDF, ComprobanteReglas.MAX_BYTES + 1),
        )
        // Una imagen grande se recomprime: cabe hasta 15 MB de origen.
        assertNull(ComprobanteReglas.faltaDelArchivo(Tipo.IMAGEN, 12 * 1024 * 1024))
        assertTrue(ComprobanteReglas.faltaDelArchivo(Tipo.IMAGEN, ComprobanteReglas.MAX_IMAGEN_ORIGEN + 1)!!.contains("15 MB"))
    }

    @Test
    fun `un archivo vacio o de otro tipo se rechaza con su frase`() {
        assertEquals("El archivo está vacío.", ComprobanteReglas.faltaDelArchivo(Tipo.PDF, 0))
        assertEquals("Solo se puede adjuntar un PDF o una imagen (JPG, PNG).", ComprobanteReglas.faltaDelArchivo(null, 10))
    }

    @Test
    fun `lo ya listo para mandar cabe en el limite del API`() {
        assertTrue(ComprobanteReglas.cabeAlMandar(1))
        assertTrue(ComprobanteReglas.cabeAlMandar(ComprobanteReglas.MAX_BYTES))
        assertFalse(ComprobanteReglas.cabeAlMandar(0))
        assertFalse(ComprobanteReglas.cabeAlMandar(ComprobanteReglas.MAX_BYTES + 1))
    }

    @Test
    fun `el nombre viaja sin rutas ni caracteres raros y con la extension de lo que se manda`() {
        assertEquals("banco_1.pdf", ComprobanteReglas.nombreSeguro("banco (1).pdf", Tipo.PDF))
        assertEquals("foo.pdf", ComprobanteReglas.nombreSeguro("a/b/foo.pdf", Tipo.PDF))
        assertEquals("foo.pdf", ComprobanteReglas.nombreSeguro("C:\\temp\\foo.pdf", Tipo.PDF))
        // Las imágenes se recomprimen a JPEG: salen .jpg aunque el origen fuera PNG.
        assertEquals("captura.jpg", ComprobanteReglas.nombreSeguro("captura.png", Tipo.IMAGEN))
        assertEquals("comprobante-pago.pdf", ComprobanteReglas.nombreSeguro(null, Tipo.PDF))
        assertEquals("comprobante-pago.jpg", ComprobanteReglas.nombreSeguro("   ", Tipo.IMAGEN))
        assertEquals("comprobante-pago.pdf", ComprobanteReglas.nombreSeguro(".pdf", Tipo.PDF))
        assertTrue(ComprobanteReglas.nombreSeguro("x".repeat(200) + ".pdf", Tipo.PDF).length <= 64)
    }

    @Test
    fun `tamanos legibles y mime de envio`() {
        assertEquals("512 B", ComprobanteReglas.tamano(512))
        assertEquals("240 KB", ComprobanteReglas.tamano(240 * 1024))
        assertEquals("1.5 MB", ComprobanteReglas.tamano(1_572_864))
        assertEquals("banco.pdf · 240 KB", ComprobanteReglas.resumen("banco.pdf", 240 * 1024))
        assertEquals("application/pdf", ComprobanteReglas.mimeDeEnvio(Tipo.PDF))
        assertEquals("image/jpeg", ComprobanteReglas.mimeDeEnvio(Tipo.IMAGEN))
    }
}
