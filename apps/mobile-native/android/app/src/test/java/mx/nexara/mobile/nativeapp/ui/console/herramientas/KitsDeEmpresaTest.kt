package mx.nexara.mobile.nativeapp.ui.console.herramientas

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.HerramientaPersonaDto
import mx.nexara.mobile.nativeapp.data.api.KitAsignacionDto
import mx.nexara.mobile.nativeapp.data.api.KitEventoDto
import mx.nexara.mobile.nativeapp.data.api.KitPiezaDto
import mx.nexara.mobile.nativeapp.data.api.PoseedorDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Gemelo de `KitsDeEmpresaTests.swift`: mismos casos. */
class KitsDeEmpresaTest {
    private val hoy = LocalDate.of(2026, 12, 24)

    private fun kit(
        id: Long,
        persona: Pair<Long, String> = 1L to "Ana López",
        revision: String? = null,
        activo: Boolean = true,
        estatus: String = "ASSIGNED",
        eventos: List<KitEventoDto> = emptyList(),
        nombre: String = "Taladro",
    ) = KitAsignacionDto(
        id = id,
        isActive = activo,
        proximaInspeccion = revision?.let { "${it}T00:00:00.000Z" },
        inventoryItem = KitPiezaDto(id = id, toolName = nombre, status = estatus),
        events = eventos,
        user = HerramientaPersonaDto(id = persona.first, nombre = persona.second),
    )

    private val danio = KitEventoDto(id = 7, description = "No prende", resolution = "PENDING")

    @Test
    fun `agrupa por persona, sin lo que ya devolvio`() {
        val kits = listOf(kit(1, 2L to "Óscar"), kit(2), kit(3), kit(4, activo = false))
        val grupos = KitsDeEmpresa.porPersona(kits, "", hoy)
        assertEquals(listOf("Ana López", "Óscar"), grupos.map { it.nombre })
        assertEquals(2, grupos.first().piezas.size)
    }

    @Test
    fun `busca por persona sin acentos o por herramienta`() {
        val kits = listOf(kit(1, 2L to "Óscar"), kit(2), kit(3, nombre = "Multímetro"))
        assertEquals(listOf("Óscar"), KitsDeEmpresa.porPersona(kits, "oscar", hoy).map { it.nombre })
        assertEquals(listOf(3L), KitsDeEmpresa.porPersona(kits, "multimetro", hoy).single().piezas.map { it.id })
        assertTrue(KitsDeEmpresa.porPersona(kits, "escalera", hoy).isEmpty())
    }

    @Test
    fun `por revisar son los atrasados y los de la proxima semana`() {
        val kits = listOf(
            kit(1, revision = "2026-12-31"), kit(2, revision = "2026-12-20"), kit(3, revision = "2027-01-01"), kit(4),
        )
        assertEquals(listOf(2L, 1L), KitsDeEmpresa.porRevisar(kits, hoy).map { it.id })
        assertEquals("4 días de atraso", KitsDeEmpresa.cuandoToca(kits[1], hoy)?.first)
        assertEquals("En 7 días", KitsDeEmpresa.cuandoToca(kits[0], hoy)?.first)
        assertEquals("Toca hoy", KitsDeEmpresa.cuandoToca(kit(5, revision = "2026-12-24"), hoy)?.first)
        assertNull(KitsDeEmpresa.cuandoToca(kits[3], hoy))
    }

    @Test
    fun `el chip dice lo mas urgente`() {
        assertEquals("Daño reportado", KitsDeEmpresa.chip(kit(1, revision = "2026-12-01", eventos = listOf(danio)), hoy).first)
        assertEquals("En reparación", KitsDeEmpresa.chip(kit(1, estatus = "IN_REPAIR"), hoy).first)
        assertEquals("Por revisar", KitsDeEmpresa.chip(kit(1, revision = "2026-12-24"), hoy).first)
        assertEquals("Sin pendientes", KitsDeEmpresa.chip(kit(1), hoy).first)
    }

    @Test
    fun `con un danio sin resolver no se regresa`() {
        assertFalse(KitsDeEmpresa.puedeRegresar(kit(1, eventos = listOf(danio))))
        assertTrue(KitsDeEmpresa.puedeRegresar(kit(1, eventos = listOf(danio.copy(resolution = "EQUIPMENT_FAILURE")))))
        assertFalse(KitsDeEmpresa.puedeRegresar(kit(1, activo = false)))
    }

    @Test
    fun `lo que falta en cada hoja`() {
        assertEquals("Elige la herramienta.", KitsDeEmpresa.faltaParaAsignar(null, 1))
        assertEquals("Elige a la persona.", KitsDeEmpresa.faltaParaAsignar(1, null))
        assertNull(KitsDeEmpresa.faltaParaAsignar(1, 1))
        assertNull(KitsDeEmpresa.faltaParaRevision(KitsDeEmpresa.Estado.OK, ""))
        assertEquals("Escribe qué observaste.", KitsDeEmpresa.faltaParaRevision(KitsDeEmpresa.Estado.DANADO, " "))
        assertEquals("Elige qué pasó.", KitsDeEmpresa.faltaParaResolver(null, ""))
        assertNull(KitsDeEmpresa.faltaParaResolver(KitsDeEmpresa.Causa.FALLA, ""))
        assertEquals("Escribe el monto de la multa.", KitsDeEmpresa.faltaParaResolver(KitsDeEmpresa.Causa.MAL_USO, "0"))
        assertNull(KitsDeEmpresa.faltaParaResolver(KitsDeEmpresa.Causa.MAL_USO, "$1,250.50"))
        assertEquals(1250.5, KitsDeEmpresa.monto("$1,250.50")!!, 0.001)
    }

    @Test
    fun `a mano solo se cambia lo que nadie trae prestado`() {
        fun pieza(estatus: String, tipo: String?) = KitPiezaDto(id = 1, status = estatus, poseedor = tipo?.let { PoseedorDto(tipo = it) })
        assertTrue(KitsDeEmpresa.estadosEditables(pieza("ASSIGNED", "PRESTAMO")).isEmpty())
        assertEquals(listOf("IN_REPAIR", "AVAILABLE"), KitsDeEmpresa.estadosEditables(pieza("IN_REPAIR", "KIT")).map { it.first })
        assertEquals(listOf("ASSIGNED", "IN_REPAIR"), KitsDeEmpresa.estadosEditables(pieza("ASSIGNED", "KIT")).map { it.first })
        assertEquals(listOf("AVAILABLE", "IN_REPAIR", "RETIRED"), KitsDeEmpresa.estadosEditables(pieza("AVAILABLE", null)).map { it.first })
    }
}
