package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionItemGuardadoDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class EditarCotizacionRulesTest {
    private val hoy = LocalDate.of(2026, 12, 24)
    private val guardada = CotizacionDetalleDto(
        id = 7, folio = "COT-7", estado = "BORRADOR", salesClientId = 3, clientName = "Ana", clientEmail = "ana@example.com",
        projectName = "Cámaras", issueDate = "2026-12-20T00:00:00.000Z", validUntil = "2027-01-19T00:00:00.000Z", currency = "MXN",
        conIva = true, depositPercent = "50", updatedAt = "2026-12-20T10:00:00.000Z",
        items = listOf(
            CotizacionItemGuardadoDto(id = 11, name = "Cámara", unit = "PZA", qty = "2", unitPrice = "1000.50", tax = "8", discount = "10"),
            CotizacionItemGuardadoDto(id = 12, name = "Instalación", qty = "1", unitPrice = "0", tax = "8", laborHours = "4", laborRate = "250"),
        ),
    )
    private val original = EditarCotizacionRules.borradorDe(guardada)

    @Test fun `abre con lo guardado y sus condiciones`() {
        val v = EditarCotizacionRules.valoresDe(guardada)
        assertEquals(30L, v.vigenciaDias)
        assertEquals(50, v.anticipoPct)
        assertEquals(8, v.ivaPct)
        assertEquals(100_050L, original.partidas[0].precioCentavos)
        assertEquals(100_000L, original.partidas[1].importeCentavos)
        assertFalse(EditarCotizacionRules.hayCambios(original, original.copy(revisorId = 9)))
    }

    @Test fun `solo viaja lo que cambio, con la version abierta`() {
        val c = EditarCotizacionRules.cuerpo(guardada, original, original.copy(proyecto = "Cámaras fase 2"), hoy)
        assertEquals("2026-12-20T10:00:00.000Z", c.versionEsperada)
        assertEquals("Cámaras fase 2", c.projectName)
        assertNull(c.items)
        assertNull(c.salesClientId)
        assertNull(c.validUntil)
        assertNull(c.marginPercent)
    }

    @Test fun `las partidas llevan su id, descuento e impuesto`() {
        val b = original.copy(partidas = original.partidas.map { it.copy(cantidad = 3) })
        val i = EditarCotizacionRules.cuerpo(guardada, original, b, hoy).items!!
        assertEquals(listOf(11L, 12L), i.map { it.id })
        assertEquals(10, i[0].discount)
        assertEquals(8, i[0].tax)
        assertEquals(4.0, i[1].laborHours!!, 0.0)
    }

    @Test fun `cliente sin alta quita la liga con el anterior`() {
        val b = original.copy(cliente = NuevaCotizacionRules.Cliente(id = null, nombre = "Beto"))
        val c = EditarCotizacionRules.cuerpo(guardada, original, b, hoy)
        assertEquals(0L, c.salesClientId)
        assertEquals("Beto", c.clientName)
    }

    @Test fun `la vigencia se cuenta desde la emision`() {
        assertEquals("2026-12-30", EditarCotizacionRules.cuerpo(guardada, original, original.copy(vigenciaDias = 10), hoy).validUntil)
    }

    @Test fun `una ganada no se edita, una en dolares si y una enviada avisa`() {
        assertTrue(EditarCotizacionRules.puede(guardada))
        assertFalse(EditarCotizacionRules.puede(guardada.copy(estado = "APROBADA")))
        assertFalse(EditarCotizacionRules.puede(guardada.copy(currency = "EUR")))
        // La lleva otra persona y no se ve su margen: guardarla la dejaría sin costos.
        assertFalse(EditarCotizacionRules.puede(guardada.copy(margenReservado = true)))
        val usd = guardada.copy(currency = "USD")
        assertTrue(EditarCotizacionRules.puede(usd))
        assertEquals("USD", EditarCotizacionRules.valoresDe(usd).moneda)
        assertNull("sin tocarla no viaja", EditarCotizacionRules.cuerpo(usd, original, original, hoy).currency)
        val aPesos = NuevaCotizacionRules.conDolares(original, false, EditarCotizacionRules.valoresDe(usd))
        assertEquals("MXN", EditarCotizacionRules.cuerpo(usd, original, aPesos, hoy).currency)
        assertNull(EditarCotizacionRules.avisoDeVersion(guardada))
        assertNotNull(EditarCotizacionRules.avisoDeVersion(guardada.copy(bloqueada = true)))
    }

    @Test fun `correo, copias y mensaje`() {
        assertNotNull(EditarCotizacionRules.problemaDeCorreo("", ""))
        assertNotNull(EditarCotizacionRules.problemaDeCorreo("ana@example.com", "beto"))
        assertNull(EditarCotizacionRules.problemaDeCorreo("ana@example.com", "b@example.com; c@example.com"))
        assertEquals(2, EditarCotizacionRules.copias("b@example.com, c@example.com").validas.size)
        assertTrue(EditarCotizacionRules.mensajeInicial(guardada).startsWith("Estimado(a) Ana:"))
    }
}
