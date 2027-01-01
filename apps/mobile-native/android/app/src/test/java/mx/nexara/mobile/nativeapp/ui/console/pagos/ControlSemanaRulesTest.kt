package mx.nexara.mobile.nativeapp.ui.console.pagos

import mx.nexara.mobile.nativeapp.data.api.AjusteDiaDto
import mx.nexara.mobile.nativeapp.data.api.CierreSemanaDto
import mx.nexara.mobile.nativeapp.data.api.ControlSemanaDto
import mx.nexara.mobile.nativeapp.data.api.DescuentoControlDto
import mx.nexara.mobile.nativeapp.data.api.DiaControlDto
import mx.nexara.mobile.nativeapp.data.api.FestivoDelDiaDto
import mx.nexara.mobile.nativeapp.data.api.FilaControlDto
import mx.nexara.mobile.nativeapp.data.api.PagoDeFilaDto
import mx.nexara.mobile.nativeapp.data.api.PersonaControlDto
import mx.nexara.mobile.nativeapp.data.api.SemanaControlDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ControlSemanaRulesTest {
    private val sugerido = DescuentoControlDto("sugerido-2026-12-14", "Falta", 285.71, sugerido = true, aceptado = false)
    private val dia = DiaControlDto("2026-12-14", "10:00", "18:30", 8.5, "Oficina", "auto")

    @Test
    fun `el dia dice sus horas y quien lo cambio`() {
        assertEquals("10:00 a 18:30 · 8 h 30 min", ControlSemanaRules.detalleDia(dia))
        assertEquals("Entró 10:00, sin salida", ControlSemanaRules.detalleDia(dia.copy(salida = null)))
        assertEquals(
            "Sin registro · Lo cambió Tere",
            ControlSemanaRules.detalleDia(DiaControlDto("2026-12-14", lugar = "Permiso", lugarOrigen = "manual", ajuste = AjusteDiaDto("Tere"))),
        )
        assertEquals("No le tocaba trabajar", ControlSemanaRules.detalleDia(DiaControlDto("2026-12-19", lugar = "Descanso")))
        assertEquals("Sin registro", ControlSemanaRules.detalleDia(DiaControlDto("2026-12-14", lugar = "Falta", falta = true)))
    }

    @Test
    fun `la semana del equipo cabe en una linea`() {
        val ana = FilaControlDto(1, "Ana", dias = listOf(dia), horasTotales = 32.0, faltas = 2, descuentos = listOf(sugerido))
        val luis = FilaControlDto(2, "Luis", dias = listOf(dia), horasTotales = 8.5, faltas = 0)
        assertEquals("2 personas · 2 faltas · 40 h 30 min trabajadas · 1 descuento por aceptar", ControlSemanaRules.resumenEquipo(listOf(ana, luis)))
        assertEquals("1 persona · sin faltas", ControlSemanaRules.resumenEquipo(listOf(FilaControlDto(3, "Eva", faltas = 0))))
    }

    @Test
    fun `una falta sin decidir no se da por falta y un festivo se dice`() {
        val martes = DiaControlDto("2026-12-22", lugar = "Falta", falta = true, porDecidir = true)
        assertEquals("Sin checada mar, por decidir", ControlSemanaRules.resumenPersona(FilaControlDto(1, "Ana", dias = listOf(martes), faltas = 1)))
        assertEquals("Por decidir", ControlSemanaRules.lugar(martes))
        assertEquals("Sin checada · RH decide si es falta", ControlSemanaRules.detalleDia(martes))
        val lunes = DiaControlDto("2026-12-21", lugar = "Falta", falta = true)
        val fila = FilaControlDto(1, "Ana", dias = listOf(lunes, martes), faltas = 2)
        assertEquals("Faltó lun · sin checada mar, por decidir", ControlSemanaRules.resumenPersona(fila))
        assertTrue(ControlSemanaRules.textoCierre(listOf(fila)).startsWith("Hay 1 falta por decidir."))
        // Arriba tampoco: se cuenta aparte y en su propio grupo.
        val soloMartes = FilaControlDto(2, "Eva", dias = listOf(martes), faltas = 1)
        assertEquals("2 personas · 1 falta · 2 por decidir", ControlSemanaRules.resumenEquipo(listOf(fila, soloMartes)))
        assertEquals("1 persona · 1 por decidir", ControlSemanaRules.resumenEquipo(listOf(soloMartes)))
        assertEquals(listOf(2L, 3L), ControlSemanaRules.porDecidirPrimero(listOf(FilaControlDto(3, "Luis", faltas = 0), soloMartes)).map { it.userId })
        assertEquals(
            listOf("Con faltas" to listOf(1L), "Por decidir" to listOf(2L), "Sin faltas" to listOf(3L), "No checan entrada" to listOf(4L)),
            ControlSemanaRules.porFaltas(listOf(FilaControlDto(4, "Tere", faltas = 0, noRegistraEntrada = true), FilaControlDto(3, "Luis", faltas = 0), soloMartes, fila)).map { (t, f) -> t to f.map { it.userId } },
        )
        val navidad = DiaControlDto("2026-12-25", lugar = "Descanso", festivo = FestivoDelDiaDto("Navidad"))
        assertEquals("Festivo", ControlSemanaRules.lugar(navidad))
        assertEquals("Festivo: Navidad", ControlSemanaRules.detalleDia(navidad))
    }

    @Test
    fun `la persona resume faltas, horas y lo que falta aceptar`() {
        val f = FilaControlDto(1, "Ana", dias = listOf(dia), horasTotales = 32.0, faltas = 1, descuentos = listOf(sugerido))
        assertEquals("1 falta · 32 h trabajadas · 1 descuento por aceptar", ControlSemanaRules.resumenPersona(f))
        val falto = listOf("2026-12-14", "2026-12-16").map { DiaControlDto(it, falta = true) }
        assertEquals("Faltó lun y mié", ControlSemanaRules.resumenPersona(FilaControlDto(1, "Ana", dias = falto, faltas = 2)))
        assertEquals("No registra entrada", ControlSemanaRules.resumenPersona(FilaControlDto(userId = 1, faltas = 0, noRegistraEntrada = true)))
        assertEquals("Sin faltas", ControlSemanaRules.resumenPersona(FilaControlDto(1, "Ana", faltas = 0, horasTotales = 0.0)))
    }

    @Test
    fun `el estado dice quien cerro o reabrio`() {
        val cerrada = ControlSemanaDto(SemanaControlDto(estado = "CERRADA", cerradaPor = PersonaControlDto("Paulina")))
        assertTrue(ControlSemanaRules.cerrada(cerrada))
        assertEquals("Cerrada por Paulina", ControlSemanaRules.estado(cerrada))
        val reabierta = ControlSemanaDto(SemanaControlDto(estado = "BORRADOR", reabiertaPor = PersonaControlDto("Christian"), reabiertaMotivo = "Falta mal puesta"))
        assertEquals("Reabierta por Christian: Falta mal puesta", ControlSemanaRules.estado(reabierta))
    }

    @Test
    fun `cada formulario dice que le falta`() {
        assertEquals("Escribe de qué es el descuento", ControlSemanaRules.faltaDescuento("ab", "50"))
        assertEquals("Escribe cuánto se descuenta", ControlSemanaRules.faltaDescuento("Uniforme", ""))
        assertNull(ControlSemanaRules.faltaDescuento("Uniforme", "50"))
        assertNotNull(ControlSemanaRules.faltaAjuste("50", "abc"))
        assertNull(ControlSemanaRules.faltaAjuste("50", "Apoyo"))
        assertNotNull(ControlSemanaRules.faltaReabrir("corto"))
        assertNull(ControlSemanaRules.faltaReabrir("Falta mal puesta"))
    }

    @Test
    fun `antes de cerrar se dice que va a pasar`() {
        val filas = listOf(
            FilaControlDto(1, total = 2000.0, descuentos = listOf(sugerido), extrasMinutosPendientes = 90),
            FilaControlDto(2, total = 1500.0, pago = PagoDeFilaDto(9)),
            FilaControlDto(3, total = 0.0),
        )
        assertEquals(
            "Se crea 1 pago en borrador por $2,000.00. 1 persona ya tiene su pago: no se duplica. 1 persona sin monto a pagar. " +
                "1 h 30 min extra sin aprobar no entran. 1 descuento sugerido sin aceptar no se aplica. " +
                "Después ya no se puede corregir, salvo que se reabra con un motivo.",
            ControlSemanaRules.textoCierre(filas),
        )
    }

    @Test
    fun `el cierre cuenta lo que hizo`() {
        assertEquals(
            "Semana cerrada: se crearon 2 pagos en borrador. 1 borrador que ya existía se actualizó.",
            ControlSemanaRules.resultadoCierre(CierreSemanaDto(creados = 2, actualizados = 1, omitidos = 3, errores = 0)),
        )
    }
}
