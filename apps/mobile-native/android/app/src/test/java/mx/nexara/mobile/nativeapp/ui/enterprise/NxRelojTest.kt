package mx.nexara.mobile.nativeapp.ui.enterprise

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

/** El reloj de la interfaz: el del teléfono salvo que una prueba o una captura lo congele; «hoy» se lee en la zona que se pida. */
class NxRelojTest {
    @After fun suelta() = NxReloj.restaurar()

    @Test fun `congelado dice siempre la misma hora y el mismo dia de Mexico`() {
        // 04-dic-2026 15:41 UTC = 09:41 en Ciudad de México.
        NxReloj.fijar(Instant.parse("2026-12-04T15:41:00Z"), ZoneId.of("America/Mexico_City"))
        assertEquals(Instant.parse("2026-12-04T15:41:00Z"), NxReloj.ahora())
        assertEquals(Instant.parse("2026-12-04T15:41:00Z").toEpochMilli(), NxReloj.ahoraMs())
        assertEquals(LocalDate.of(2026, 12, 4), NxReloj.hoy())
        assertEquals(LocalDate.of(2026, 12, 4), NxFormat.hoyMexico())
    }

    @Test fun `hoy depende de la zona pedida y no del dia en UTC`() {
        // 03:30 UTC del 5 es todavía la noche del 4 en México, pero ya es el 5 en Madrid.
        NxReloj.fijar(Instant.parse("2026-12-05T03:30:00Z"), ZoneId.of("America/Mexico_City"))
        assertEquals(LocalDate.of(2026, 12, 4), NxReloj.hoyEn(ZoneId.of("America/Mexico_City")))
        assertEquals(LocalDate.of(2026, 12, 5), NxReloj.hoyEn(ZoneId.of("Europe/Madrid")))
    }

    @Test fun `al restaurarlo vuelve a correr`() {
        NxReloj.fijar(Instant.parse("2020-01-01T00:00:00Z"))
        NxReloj.restaurar()
        assertNotEquals(Instant.parse("2020-01-01T00:00:00Z"), NxReloj.ahora())
    }
}
