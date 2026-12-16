package mx.nexara.mobile.nativeapp.llamadas

import mx.nexara.mobile.nativeapp.data.api.LlamadaDto
import mx.nexara.mobile.nativeapp.data.api.ParticipanteDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Los textos de la pantalla de llamada dicen lo mismo que la web (`apps/web/lib/llamadas-api.ts`). */
class LlamadaTextosTest {
    @Test
    fun tipoDeLlamada() {
        assertEquals("Cliente · Soporte", LlamadaTextos.tipo("CLIENTE", "SOPORTE", false))
        assertEquals("Cliente", LlamadaTextos.tipo("CLIENTE", null, false))
        assertEquals("Videollamada de reunión", LlamadaTextos.tipo("REUNION", null, true))
        assertEquals("Videollamada", LlamadaTextos.tipo("INTERNA", null, true))
        assertEquals("Llamada", LlamadaTextos.tipo(null, null, false))
    }

    @Test
    fun tituloNombraALosDemas() {
        val l = LlamadaDto(
            origen = "INTERNA",
            participantes = listOf(
                ParticipanteDto(userId = 1, nombre = "Christian Del Pozo", estado = "DENTRO"),
                ParticipanteDto(userId = 8, nombre = "David Morales", estado = "DENTRO"),
                ParticipanteDto(userId = 6, nombre = "Daniela Galindo", estado = "SONANDO"),
                ParticipanteDto(userId = 5, nombre = "Mónica García", estado = "SALIO"),
            ),
        )
        assertEquals("David, Daniela", LlamadaTextos.titulo(l, 1))
        assertEquals("ACME", LlamadaTextos.titulo(LlamadaDto(origen = "CLIENTE", cliente = "ACME"), 1))
        assertEquals("Llamada", LlamadaTextos.titulo(LlamadaDto(origen = "INTERNA"), 1))
    }

    @Test
    fun cronometroEInicales() {
        assertEquals("00:00", LlamadaTextos.cronometro(-5))
        assertEquals("02:14", LlamadaTextos.cronometro(134))
        assertEquals("1:00:05", LlamadaTextos.cronometro(3605))
        assertEquals("CJ", LlamadaTextos.iniciales("Carolina Juárez Álvarez"))
        assertEquals("·", LlamadaTextos.iniciales("  "))
    }

    @Test
    fun fechaIso() {
        assertEquals(1_797_408_000_000L, LlamadaTextos.isoAMs("2026-12-16T08:00:00.000Z"))
        assertEquals(1_797_408_000_000L, LlamadaTextos.isoAMs("2026-12-16T08:00:00Z"))
        assertEquals(1_797_408_000_123L, LlamadaTextos.isoAMs("2026-12-16T08:00:00.123456Z"))
        assertNull(LlamadaTextos.isoAMs("ayer"))
        assertNull(LlamadaTextos.isoAMs(null))
    }

    @Test
    fun aQuienLeSuena() {
        assertEquals(listOf(8L), LlamadaTextos.destinatarios("DIRECT", 8, null, 1, false))
        assertEquals(emptyList<Long>(), LlamadaTextos.destinatarios("DIRECT", 8, null, 1, true))
        assertEquals(listOf(5L, 6L), LlamadaTextos.destinatarios("PRIVATE", null, listOf(1, 5, 6, 5), 1, false))
        assertEquals(emptyList<Long>(), LlamadaTextos.destinatarios("PUBLIC", null, (1L..20L).toList(), 1, false))
    }

    @Test
    fun erroresEnPalabras() {
        assertEquals("El servidor de video aún no está listo.", LlamadaTextos.error("HTTP 503 "))
        assertEquals("Sin señal. Intenta de nuevo.", LlamadaTextos.error("Unable to resolve host \"app.nexara.com.mx\""))
        assertEquals("No se pudo. Intenta de nuevo.", LlamadaTextos.error(null))
    }

    @Test
    fun cadaLlamadaTieneSuNotificacion() {
        assertNotEquals(LlamadaTextos.idNotificacion(1), LlamadaTextos.idNotificacion(2))
        assertEquals(LlamadaTextos.idNotificacion(7), LlamadaTextos.idNotificacion(7))
    }
}
