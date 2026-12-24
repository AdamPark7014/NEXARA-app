package mx.nexara.mobile.nativeapp.ui.console.herramientas

import java.time.Instant
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.HerramientaPersonaDto
import mx.nexara.mobile.nativeapp.data.api.KitPiezaDto
import mx.nexara.mobile.nativeapp.data.api.ParaQuePrestamoDto
import mx.nexara.mobile.nativeapp.data.api.PoseedorDto
import mx.nexara.mobile.nativeapp.data.api.PrestamoHerramientaDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Gemelo de `SeguimientoHerramientasTests.swift`: mismos casos. */
class SeguimientoHerramientasTest {
    // Jueves.
    private val hoy = LocalDate.of(2026, 12, 24)
    private val ahora = Instant.parse("2026-12-24T18:00:00Z")

    private fun prestamo(status: String, vuelve: String?, desde: String? = "2026-12-20T18:00:00.000Z", usuario: Long = 9) =
        PrestamoHerramientaDto(
            id = 1, usuarioId = usuario, toolName = "Taladro", status = status, startDate = desde,
            expectedReturnDate = vuelve?.let { "${it}T18:00:00.000Z" },
            usuario = HerramientaPersonaDto(id = usuario, nombre = "Ana López"),
        )

    private fun trae(tipo: String, vuelve: String? = null, tarde: Int = 0) =
        PoseedorDto(persona = HerramientaPersonaDto(id = 9, nombre = "Ana López"), tipo = tipo, vuelve = vuelve, tarde = tarde)

    @Test
    fun `los dias se dicen como en la web`() {
        assertEquals("hoy", SeguimientoHerramientas.elDia(hoy, hoy))
        assertEquals("mañana", SeguimientoHerramientas.elDia(hoy.plusDays(1), hoy))
        assertEquals("ayer", SeguimientoHerramientas.elDia(hoy.minusDays(1), hoy))
        assertEquals("el sáb 26", SeguimientoHerramientas.elDia(hoy.plusDays(2), hoy))
        assertEquals("el 31 dic", SeguimientoHerramientas.elDia(hoy.plusDays(7), hoy))
    }

    @Test
    fun `quien la trae y hasta cuando`() {
        assertEquals("La trae Ana López · vuelve el sáb 26", SeguimientoHerramientas.quienLaTrae(trae("PRESTAMO", "2026-12-26"), hoy))
        assertEquals("La trae Ana López · 3 días tarde", SeguimientoHerramientas.quienLaTrae(trae("PRESTAMO", "2026-12-21", 3), hoy))
        assertEquals("En el kit de Ana López", SeguimientoHerramientas.quienLaTrae(trae("KIT"), hoy))
        assertEquals("Reservada para Ana López", SeguimientoHerramientas.quienLaTrae(trae("APARTADA", "2026-12-26"), hoy))
        assertNull(SeguimientoHerramientas.quienLaTrae(null, hoy))
    }

    @Test
    fun `lo que no ha vuelto se marca en el inventario`() {
        val pieza = KitPiezaDto(id = 1, toolName = "Taladro", status = "ASSIGNED", poseedor = trae("PRESTAMO", "2026-12-21", 3))
        assertEquals("No ha vuelto", HerramientasRules.chipDePieza(pieza, HerramientasRules.quienLaTrae(pieza, emptyList(), emptyList(), hoy)).first)
    }

    @Test
    fun `para que se pidio`() {
        assertEquals("Proyecto: CCTV", SeguimientoHerramientas.paraQue(ParaQuePrestamoDto("PROYECTO", "CCTV")))
        assertEquals("Operativo", SeguimientoHerramientas.paraQue(ParaQuePrestamoDto("OPERATIVO", null)))
        assertNull(SeguimientoHerramientas.paraQue(null))
    }

    @Test
    fun `nadie decide lo suyo`() {
        val tarde = prestamo("IN_USE", "2026-12-21")
        assertTrue(SeguimientoHerramientas.puedeAvisar(tarde, 5, hoy))
        assertTrue(SeguimientoHerramientas.puedeMoverFecha(tarde, 5))
        assertFalse(SeguimientoHerramientas.puedeAvisar(tarde, 9, hoy))
        assertFalse(SeguimientoHerramientas.puedeMoverFecha(tarde, 9))
        assertFalse(SeguimientoHerramientas.puedeAvisar(prestamo("IN_USE", "2026-12-24"), 5, hoy))
        assertFalse(SeguimientoHerramientas.puedeAvisar(prestamo("APPROVED", "2026-12-21"), 5, hoy))
        assertFalse(SeguimientoHerramientas.puedeMoverFecha(prestamo("RETURNED", "2026-12-26"), 5))
    }

    @Test
    fun `un aviso por hora`() {
        assertFalse(SeguimientoHerramientas.yaSeLeAviso(null, ahora))
        assertTrue(SeguimientoHerramientas.yaSeLeAviso("2026-12-24T17:30:00.000Z", ahora))
        assertFalse(SeguimientoHerramientas.yaSeLeAviso("2026-12-24T17:00:00.000Z", ahora))
    }

    @Test
    fun `los atajos cuentan desde la fecha vigente o desde hoy`() {
        assertEquals(LocalDate.of(2026, 12, 26), SeguimientoHerramientas.atajos(prestamo("IN_USE", "2026-12-21"), hoy).first().second)
        assertEquals(LocalDate.of(2026, 12, 30), SeguimientoHerramientas.atajos(prestamo("IN_USE", "2026-12-28"), hoy).first().second)
    }

    @Test
    fun `que fecha no se puede guardar`() {
        val p = prestamo("PENDING", "2026-12-30", desde = "2026-12-28T18:00:00.000Z")
        assertEquals("Elige qué día la devuelve.", SeguimientoHerramientas.fallaDeFecha(null, p, hoy))
        assertEquals("Elige hoy o un día que venga.", SeguimientoHerramientas.fallaDeFecha(hoy.minusDays(1), p, hoy))
        assertEquals(
            "No puede ser antes del día en que empieza el préstamo.",
            SeguimientoHerramientas.fallaDeFecha(hoy.plusDays(1), p, hoy),
        )
        assertEquals("Es la fecha que ya tiene.", SeguimientoHerramientas.fallaDeFecha(LocalDate.of(2026, 12, 30), p, hoy))
        assertNull(SeguimientoHerramientas.fallaDeFecha(LocalDate.of(2026, 12, 29), p, hoy))
    }

    @Test
    fun `el aviso dice el dia nuevo y a quien se le aviso`() {
        assertEquals(
            "Taladro: ahora se devuelve el sáb 26. Se le avisó a Ana.",
            SeguimientoHerramientas.avisoDeFecha(prestamo("IN_USE", "2026-12-21"), LocalDate.of(2026, 12, 26), hoy),
        )
    }
}
