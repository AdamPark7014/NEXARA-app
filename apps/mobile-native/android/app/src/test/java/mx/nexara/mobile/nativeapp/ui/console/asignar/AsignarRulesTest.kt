package mx.nexara.mobile.nativeapp.ui.console.asignar

import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.ActividadAsignableDto
import mx.nexara.mobile.nativeapp.data.api.PersonaParaAsignarDto
import mx.nexara.mobile.nativeapp.data.api.PuedeAsignarDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Los mismos casos que `AsignarReglasTests.swift`. Jueves 24-dic-2026, 10:10 en México. */
class AsignarRulesTest {
    private val ahora = Instant.parse("2026-12-24T16:10:00Z")

    @Test
    fun `una actividad se nombra con lo que la distingue`() {
        val a = ActividadAsignableDto(id = 7, folio = "AN-0042", titulo = "Cambio de cámaras", fecha = "2026-12-28T20:00:00.000Z", de = "IPADE")
        assertEquals("Cambio de cámaras", AsignarRules.tituloDe(a))
        assertEquals("IPADE · lun 28 dic · AN-0042", AsignarRules.detalleDe(a))
        assertEquals(
            "IPADE · Marco Ruiz · lun 28 dic · Terminada · AN-0042",
            AsignarRules.detalleDe(a.copy(responsable = "Marco Ruiz", terminada = true)),
        )
        assertEquals("AN-0042", AsignarRules.tituloDe(a.copy(titulo = " ")))
        assertEquals("Actividad 7", AsignarRules.tituloDe(ActividadAsignableDto(id = 7)))
        assertNull(AsignarRules.detalleDe(ActividadAsignableDto(id = 7)))
    }

    @Test
    fun `se busca por nombre o puesto sin acentos`() {
        val gente = listOf(PersonaParaAsignarDto(1, "Óscar Muñoz", "Técnico"), PersonaParaAsignarDto(2, "Lizeth Antonio", "Coordinación"))
        assertEquals(listOf(1L), AsignarRules.buscarPersonas(gente, "oscar").map { it.id })
        assertEquals(listOf(2L), AsignarRules.buscarPersonas(gente, "COORDINACION").map { it.id })
        assertEquals(2, AsignarRules.buscarPersonas(gente, "  ").size)
    }

    @Test
    fun `solo una actividad de otro dia mueve las fechas`() {
        assertEquals("2026-12-28T09:00", AsignarRules.fechasDeActividad("2026-12-29T03:00:00Z", ahora)?.first.toString())
        assertNull(AsignarRules.fechasDeActividad("2026-12-24T23:00:00Z", ahora))
        assertNull(AsignarRules.fechasDeActividad("no es fecha", ahora))
    }

    @Test
    fun `a una actividad abierta se le asigna solo lo que la API deja`() {
        val puede = PuedeAsignarDto(vehiculo = true, viatico = true, herramienta = false)
        assertEquals(listOf(Recurso.VEHICULO, Recurso.VIATICO), AsignarRules.recursos(puede, "En Proceso"))
        assertEquals(emptyList<Recurso>(), AsignarRules.recursos(null, "En Proceso"))
        listOf("Cancelada", "No cumplida", "Por validar", "Finalizada").forEach {
            assertEquals(it, emptyList<Recurso>(), AsignarRules.recursos(puede, it))
        }
    }

    @Test
    fun `lo ya asignado solo se pide a quien asigna algo mas que vehiculos`() {
        assertEquals(false, AsignarRules.leeLoAsignado(null))
        assertEquals(false, AsignarRules.leeLoAsignado(PuedeAsignarDto(vehiculo = true)))
        assertEquals(true, AsignarRules.leeLoAsignado(PuedeAsignarDto(material = true)))
        assertEquals(Recurso.HERRAMIENTA, AsignarRules.recursoDe("herramienta"))
        assertEquals(Recurso.VIATICO, AsignarRules.recursoDe("viatico"))
    }
}
