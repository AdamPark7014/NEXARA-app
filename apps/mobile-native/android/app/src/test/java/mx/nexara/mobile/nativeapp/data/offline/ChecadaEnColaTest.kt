package mx.nexara.mobile.nativeapp.data.offline

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ChecadaEnColaTest {
    private fun m(tipo: String, cuando: String, url: String = "https://x.mx/api/attendance", rechazo: String? = null) = QueuedMutation(
        id = cuando, method = "POST", url = url, body = """{"type":"$tipo","capturedAt":"$cuando","mockLocation":false}""", rechazo = rechazo,
    )

    @Test
    fun `la ultima checada de hoy que espera senal`() {
        assertNull(ChecadaEnCola.de(emptyList(), "2026-12-25"))
        assertEquals("entrada", ChecadaEnCola.de(listOf(m("entrada", "2026-12-25T15:58:00Z")), "2026-12-25"))
        assertEquals(
            "salida",
            ChecadaEnCola.de(listOf(m("salida", "2026-12-26T00:10:00.123Z"), m("entrada", "2026-12-25T15:58:00Z")), "2026-12-25"),
        )
    }

    @Test
    fun `lo de ayer, lo rechazado y otras rutas no apagan el boton`() {
        assertNull(ChecadaEnCola.de(listOf(m("entrada", "2026-12-24T16:00:00Z")), "2026-12-25"))
        assertNull(ChecadaEnCola.de(listOf(m("entrada", "2026-12-25T16:00:00Z", rechazo = "No")), "2026-12-25"))
        assertNull(ChecadaEnCola.de(listOf(m("entrada", "2026-12-25T16:00:00Z", url = "https://x.mx/api/attendance/gps/consent")), "2026-12-25"))
    }

    @Test
    fun `el letrero del boton`() {
        assertEquals("Registrando…", ChecadaEnCola.letrero("salida", registrando = true, enCola = false))
        assertEquals("Salida por enviar", ChecadaEnCola.letrero("salida", registrando = false, enCola = true))
        assertEquals("Entrada por enviar", ChecadaEnCola.letrero("entrada", registrando = false, enCola = true))
        assertEquals("Terminar jornada", ChecadaEnCola.letrero("salida", registrando = false, enCola = false))
    }
}
