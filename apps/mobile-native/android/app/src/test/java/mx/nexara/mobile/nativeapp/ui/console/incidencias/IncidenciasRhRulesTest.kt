package mx.nexara.mobile.nativeapp.ui.console.incidencias

import java.time.LocalDate
import java.time.YearMonth
import mx.nexara.mobile.nativeapp.data.api.DecisionIncidenciaDto
import mx.nexara.mobile.nativeapp.data.api.IncidenciaDetalleDto
import mx.nexara.mobile.nativeapp.data.api.IncidenciaFilaDto
import mx.nexara.mobile.nativeapp.data.api.OpcionIncidenciaDto
import mx.nexara.mobile.nativeapp.data.api.PersonaIncidenciaDto
import mx.nexara.mobile.nativeapp.data.api.SituacionIncidenciaDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class IncidenciasRhRulesTest {
    private val r = IncidenciasRhRules
    private val hoy = LocalDate.of(2026, 12, 24)
    private fun fila(id: Long, clave: String, persona: Long = 7) =
        IncidenciaFilaDto(id = id, persona = PersonaIncidenciaDto(persona), situacion = SituacionIncidenciaDto(clave))
    private val registro = OpcionIncidenciaDto(clave = "SOLO_REGISTRO")
    private val adeudo = OpcionIncidenciaDto(clave = "DESCUENTO", causa = "ADEUDO")
    private val dia = OpcionIncidenciaDto(clave = "DESCUENTO", causa = "DIA_NO_TRABAJADO")

    @Test
    fun `a cada quien lo que le toca y nunca lo suyo`() {
        val filas = listOf(fila(1, "CERRADA"), fila(2, "CON_DIRECCION"), fila(3, "POR_DECIDIR"), fila(4, "POR_DECIDIR", persona = 5))
        assertEquals(
            listOf("Te toca decidir" to listOf(3L), "En espera" to listOf(2L, 4L), "Cerradas" to listOf(1L)),
            r.grupos(filas, autoriza = false, yo = 5).map { g -> g.titulo to g.filas.map { it.id } },
        )
        assertEquals(listOf(2L, 3L), r.grupos(filas, autoriza = true, yo = 5).first().filas.map { it.id })
    }

    @Test
    fun `desde cinco se separan por dia, lo mas nuevo primero`() {
        fun g(vararg dias: String) = IncidenciasRhRules.Grupo("Te toca decidir", dias.mapIndexed { i, d -> IncidenciaFilaDto(id = i + 1L, fecha = d) })
        val pocas = g("2026-12-24", "2026-12-23")
        assertEquals(listOf(pocas), r.porDia(pocas, hoy))
        val muchas = r.porDia(g("2026-12-23", "2026-12-24", "2026-12-24", "2026-12-14", "2026-12-24"), hoy)
        assertEquals(listOf("Te toca decidir · Hoy", "Te toca decidir · Ayer", "Te toca decidir · Lun 14"), muchas.map { it.titulo })
        assertEquals(listOf(2L, 3L, 5L), muchas.first().filas.map { it.id })
    }

    @Test
    fun `las fechas como en la web`() {
        assertEquals("Hoy", r.cuando("2026-12-24", hoy))
        assertEquals("Ayer", r.cuando("2026-12-23", hoy))
        assertEquals("Lun 14", r.cuando("2026-12-14", hoy))
        assertEquals("Lun 16 nov", r.cuando("2026-11-16", hoy))
        assertEquals("", r.cuando(null, hoy))
        assertEquals("Hoy 9:30", r.momento("2026-12-24T15:30:00.000Z", hoy))
        assertEquals("Diciembre", r.nombreDelMes(YearMonth.of(2026, 12), hoy))
    }

    @Test
    fun `cada medida pide lo suyo`() {
        assertEquals("Elige qué procede", r.falta(null, null, "", ""))
        assertEquals("Elige qué procede", r.falta(registro, "SOLO_REGISTRO", "", ""))
        assertEquals("Elige qué procede", r.falta(dia.copy(noProcede = "No"), null, "", ""))
        assertNull(r.falta(registro, null, "", ""))
        assertNull(r.falta(dia, null, "", ""))
        assertEquals("Escribe de cuánto es", r.falta(adeudo, null, "Vale de gasolina", "0"))
        assertEquals("De qué es el adeudo: al menos 5 letras", r.falta(adeudo, null, "Vale", "350"))
        assertNull(r.falta(adeudo, null, "Vale de gasolina", "$1,350.50"))
        assertEquals(1350.5, r.cuerpo(adeudo, " Vale ", "1,350.50").monto!!, 0.001)
        assertEquals("DIA_NO_TRABAJADO", r.cuerpo(dia, "", "9").causa)
        assertNull(r.cuerpo(dia, "", "9").monto)
        assertNull(r.cuerpo(registro, "", "").causa)
    }

    @Test
    fun `el boton dice a donde va el descuento`() {
        assertEquals("Guardar", r.accion(registro, false))
        assertEquals("Mandar a Dirección", r.accion(dia, false))
        assertEquals("Descontar", r.accion(dia, true))
    }

    @Test
    fun `lo decidido se lee en palabras`() {
        val d = IncidenciaDetalleDto(
            situacion = SituacionIncidenciaDto("CON_DIRECCION"),
            decision = DecisionIncidenciaDto(clave = "DESCUENTO", causa = "DIA_NO_TRABAJADO", por = "Tere", at = "2026-12-24T15:30:00.000Z"),
        )
        assertEquals("Descuento. El día que no trabajó.", r.decidido(d) { "$$it" })
        assertEquals("Tere, hoy 9:30. Falta que Dirección lo autorice.", r.quienDecidio(d, hoy))
        assertNull(r.decidido(IncidenciaDetalleDto()) { "" })
    }

    @Test
    fun `quienes la ven y la version`() {
        assertEquals("La ven Ana, Luis y tú.", r.quienesLaVen(IncidenciaDetalleDto(laVen = listOf("Ana Pérez", "Luis Aguilar", "tú"))))
        assertEquals("Ana e Israel", r.enLista(listOf("Ana", "Israel")))
        assertEquals("Cuenta qué pasó (mínimo 5 letras)", r.faltaVersion(" si "))
        assertNull(r.faltaVersion("Había bloqueo"))
        assertEquals("1 incidencia en 90 días · 1 del mismo tipo", r.cuenta(IncidenciaDetalleDto(en90Dias = 1, delMismoTipo = 1)))
    }
}
