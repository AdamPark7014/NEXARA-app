package mx.nexara.mobile.nativeapp.ui.chat

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** «Archivo: nota-de-voz-….m4a» es el cuerpo que guarda la API cuando solo se manda el adjunto: no se pinta; lo que alguien escribió, sí. */
class CuerpoAdjuntoTest {
    @Test fun `el cuerpo que es solo el nombre del archivo no se pinta`() {
        assertTrue(CuerpoAdjunto.esSoloNombreDeArchivo("Archivo: nota-de-voz-1796397660000-23s.m4a", "nota-de-voz-1796397660000-23s.m4a"))
        assertTrue(CuerpoAdjunto.esSoloNombreDeArchivo("  archivo: Foto.JPG ", "foto.jpg"))
        assertNull(CuerpoAdjunto.textoVisible("Archivo: plano.pdf", "plano.pdf"))
        assertNull(CuerpoAdjunto.textoVisible("", "plano.pdf"))
        assertNull(CuerpoAdjunto.textoVisible("   ", null))
    }

    @Test fun `lo que alguien escribio siempre se pinta`() {
        assertFalse(CuerpoAdjunto.esSoloNombreDeArchivo("Aquí va el plano", "plano.pdf"))
        assertEquals("Aquí va el plano", CuerpoAdjunto.textoVisible("Aquí va el plano", "plano.pdf"))
        // Empieza igual pero no es el nombre del adjunto: es texto de la persona.
        assertFalse(CuerpoAdjunto.esSoloNombreDeArchivo("Archivo: revisen la versión nueva antes del viernes", "plano.pdf"))
        assertFalse(CuerpoAdjunto.esSoloNombreDeArchivo("Archivo: otro.pdf", "plano.pdf"))
    }

    @Test fun `sin nombre de adjunto solo cuenta una palabra suelta`() {
        assertTrue(CuerpoAdjunto.esSoloNombreDeArchivo("Archivo: nota.m4a", null))
        assertFalse(CuerpoAdjunto.esSoloNombreDeArchivo("Archivo: dos palabras", null))
        assertFalse(CuerpoAdjunto.esSoloNombreDeArchivo(null, "x.pdf"))
    }
}
