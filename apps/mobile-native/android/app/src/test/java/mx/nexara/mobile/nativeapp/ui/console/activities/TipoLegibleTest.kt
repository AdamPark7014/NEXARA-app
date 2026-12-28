package mx.nexara.mobile.nativeapp.ui.console.activities

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class TipoLegibleTest {
    @Test
    fun elTipoViejoSeLeeComoPalabra() {
        assertEquals("Instalación", TipoLegible.de(null, "INSTALACION"))
        assertEquals("Garantía", TipoLegible.de("", "garantia"))
        assertEquals("Otro tipo", TipoLegible.de(null, "OTRO_TIPO"))
        assertEquals("Diseño, CAD y memoria técnica", TipoLegible.de("Diseño, CAD y memoria técnica", "OTRO"))
        assertNull(TipoLegible.de(null, " "))
        // La clave tal cual en el campo libre no se grita; una sigla sí se respeta.
        assertEquals("Administrativa", TipoLegible.de("ADMINISTRATIVA", null))
        assertEquals("CCTV", TipoLegible.de("CCTV", null))
    }
}
