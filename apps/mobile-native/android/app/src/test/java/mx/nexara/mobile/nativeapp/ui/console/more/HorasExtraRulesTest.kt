package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.KpiExtraPorDecidirDto
import mx.nexara.mobile.nativeapp.data.api.KpiPersonaDto
import mx.nexara.mobile.nativeapp.data.api.KpiPersonaFilaDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

/** Espejo de `HorasExtraRulesTests.swift`. */
class HorasExtraRulesTest {
    private fun fila(id: Long, nombre: String, vararg dias: Pair<String, Int>) = KpiPersonaFilaDto(
        persona = KpiPersonaDto(id = id, nombre = nombre),
        extraPorDecidir = dias.map { KpiExtraPorDecidirDto(fecha = it.first, minutos = it.second) },
    )

    @Test
    fun `solo sale quien tiene dias por decidir y lo decidido se quita`() {
        val filas = listOf(
            fila(2, "Beto", "2026-12-22" to 135, "2026-12-21" to 40),
            fila(1, "Ana", "2026-12-22" to 60),
            fila(3, "Carla"),
            KpiPersonaFilaDto(persona = KpiPersonaDto(id = 4, nombre = "API vieja")),
        )
        assertEquals(listOf("Ana", "Beto"), HorasExtraRules.pendientes(filas).map { it.nombre })
        assertEquals(3, HorasExtraRules.cuantos(HorasExtraRules.pendientes(filas)))
        assertEquals(1, HorasExtraRules.cuantos(HorasExtraRules.pendientes(filas, setOf("2:2026-12-22"), solo = 2)))
        assertEquals("Aprobar horas extra · 1 día", HorasExtraRules.boton(1))
        assertEquals("Aprobar horas extra · 3 días", HorasExtraRules.boton(3))
    }

    @Test
    fun `se autoriza por cuartos de hora sin pasar de lo que salio ni bajar a cero`() {
        assertEquals(120, HorasExtraRules.menos(135))
        assertEquals(120, HorasExtraRules.menos(128))
        assertEquals(15, HorasExtraRules.menos(15))
        assertEquals(8, HorasExtraRules.menos(8))
        assertEquals(135, HorasExtraRules.mas(120, 140))
        assertEquals(140, HorasExtraRules.mas(135, 140))
        assertEquals(140, HorasExtraRules.mas(140, 140))
        assertEquals(720, HorasExtraRules.porOmision(800))
        assertNotNull(HorasExtraRules.aviso(721))
        assertNull(HorasExtraRules.aviso(720))
    }

    @Test
    fun `se lee en palabras y en hora de Mexico`() {
        val d = KpiExtraPorDecidirDto("2026-12-22", 135, "2026-12-22T16:02:00.000Z", "2026-12-23T02:15:00.000Z")
        assertEquals("Martes 22 dic", HorasExtraRules.dia(d.fecha))
        assertEquals("De 10:02 a 20:15 · salieron 2 h 15 min", HorasExtraRules.detalle(d))
        assertEquals("Salieron 45 min", HorasExtraRules.detalle(KpiExtraPorDecidirDto("2026-12-22", 45)))
        assertEquals("Aprobaste 2 h a Ana, martes 22 dic.", HorasExtraRules.hecho("Ana", d.fecha, 120, true))
        assertEquals("Rechazaste el extra de Ana, martes 22 dic.", HorasExtraRules.hecho("Ana", d.fecha, 135, false))
    }
}
