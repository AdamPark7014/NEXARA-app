package mx.nexara.mobile.nativeapp.ui.console.reuniones

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.AcuerdoDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ReunionesRulesTest {
    private val hoy = LocalDate.of(2026, 12, 12)

    @Test
    fun `el dia se lee en hora de Mexico`() {
        // 03:00 UTC del 12 = 21:00 del 11 en México.
        assertEquals(LocalDate.of(2026, 12, 11), ReunionesRules.dia("2026-12-12T03:00:00.000Z"))
        // Columna de solo fecha: medianoche UTC es ese mismo día, no el anterior en México.
        assertEquals(LocalDate.of(2026, 12, 17), ReunionesRules.dia("2026-12-17T00:00:00.000Z"))
        assertEquals(LocalDate.of(2026, 12, 17), ReunionesRules.dia("2026-12-17"))
        assertEquals("vie 11 dic · 10:00", ReunionesRules.cuando("2026-12-11T16:00:00.000Z", "10:00"))
    }

    @Test
    fun `proximas primero la mas cercana y pasadas la mas reciente`() {
        val l = listOf(
            ReunionDto(id = 1, estado = "PROGRAMADA", fecha = "2026-12-15T18:00:00.000Z"),
            ReunionDto(id = 2, estado = "PROGRAMADA", fecha = "2026-12-13T18:00:00.000Z"),
            ReunionDto(id = 3, estado = "REALIZADA", fecha = "2026-12-10T18:00:00.000Z"),
            ReunionDto(id = 4, estado = "REALIZADA", fecha = "2026-12-11T18:00:00.000Z"),
            ReunionDto(id = 5, estado = "PROGRAMADA", fecha = "2026-12-01T18:00:00.000Z"),
        )
        val p = ReunionesRules.partir(l, hoy)
        assertEquals(listOf(2L, 1L), p.proximas.map { it.id })
        assertEquals(listOf(4L, 3L, 5L), p.pasadas.map { it.id })
    }

    @Test
    fun `resumen y siguiente paso de un acuerdo`() {
        assertEquals("Junta de cierre · 6 personas · 1 acuerdo", ReunionesRules.resumen(ReunionDto(tipo = "CIERRE_SEMANAL", titulo = "Viernes", asistentes = 6, acuerdos = 1)))
        assertEquals("EN_PROCESO" to "Empezar", ReunionesRules.siguienteEstado(AcuerdoDto(estado = "PENDIENTE")))
        assertEquals("CUMPLIDO" to "Marcar cumplido", ReunionesRules.siguienteEstado(AcuerdoDto(estado = "EN_PROCESO")))
        assertNull(ReunionesRules.siguienteEstado(AcuerdoDto(estado = "CUMPLIDO")))
        assertEquals("Venció hace 3 días", ReunionesRules.plazo(AcuerdoDto(estado = "PENDIENTE", vencido = true, diasVencido = 3)))
    }

    @Test
    fun `acuerdos abiertos y vencidos arriba`() {
        val l = listOf(
            AcuerdoDto(id = 1, estado = "CUMPLIDO"),
            AcuerdoDto(id = 2, estado = "PENDIENTE", fechaCompromiso = "2026-12-20T00:00:00.000Z"),
            AcuerdoDto(id = 3, estado = "PENDIENTE", vencido = true, diasVencido = 4),
        )
        assertEquals(listOf(3L, 2L, 1L), ReunionesRules.ordenarAcuerdos(l).map { it.id })
    }

    @Test
    fun deQueEsSoloCuandoNoEsInterna() {
        val proyecto = mx.nexara.mobile.nativeapp.data.api.DeQueEsDto("PROYECTO", 3, "IPADE Santa Fe", "Proyecto · IPADE Santa Fe")
        val interna = mx.nexara.mobile.nativeapp.data.api.DeQueEsDto("INTERNA", null, null, "Interna")
        org.junit.Assert.assertEquals("Proyecto · IPADE Santa Fe", ReunionesRules.deQueEs(proyecto))
        org.junit.Assert.assertNull(ReunionesRules.deQueEs(interna))
        org.junit.Assert.assertNull(ReunionesRules.deQueEs(null))
        org.junit.Assert.assertEquals("Interna", ReunionesRules.deQueEsDetalle(null))
        val r = ReunionDto(tipo = "PLANEACION_SEMANAL", titulo = "Arranque", asistentes = 6, deQueEs = proyecto)
        org.junit.Assert.assertEquals("Proyecto · IPADE Santa Fe · Planeación semanal · 6 personas", ReunionesRules.resumen(r))
    }
}
