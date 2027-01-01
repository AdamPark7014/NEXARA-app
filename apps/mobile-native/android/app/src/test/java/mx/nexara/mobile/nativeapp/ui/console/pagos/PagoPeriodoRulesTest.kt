package mx.nexara.mobile.nativeapp.ui.console.pagos

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.access.PlatformAccounts
import mx.nexara.mobile.nativeapp.data.api.AsistenciaNominaDto
import mx.nexara.mobile.nativeapp.data.api.DescuentoSugeridoDto
import mx.nexara.mobile.nativeapp.data.api.DiaDeNominaDto
import mx.nexara.mobile.nativeapp.data.api.YaPagadoDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PagoPeriodoRulesTest {
    private fun p(a: String, b: String) = Periodo(LocalDate.parse(a), LocalDate.parse(b))
    private val r = PagoPeriodoRules

    @Test
    fun `semana, quincena y mes que contienen el dia, y el de al lado`() {
        val dia = LocalDate.parse("2026-12-24")
        assertEquals(p("2026-12-21", "2026-12-27"), r.periodoDe(PagoPeriodoRules.Tipo.SEMANA, dia))
        val quincena = r.periodoDe(PagoPeriodoRules.Tipo.QUINCENA, dia)
        assertEquals(p("2026-12-16", "2026-12-31"), quincena)
        assertEquals(p("2027-01-01", "2027-01-15"), r.mover(PagoPeriodoRules.Tipo.QUINCENA, quincena, 1))
        assertEquals(p("2026-11-01", "2026-11-30"), r.mover(PagoPeriodoRules.Tipo.MES, p("2026-12-01", "2026-12-31"), -1))
        assertEquals(p("2026-12-06", "2026-12-10"), r.mover(PagoPeriodoRules.Tipo.FECHAS, p("2026-12-01", "2026-12-05"), 1))
    }

    @Test
    fun `el calendario cierra el rango en cualquier orden`() {
        val diez = LocalDate.parse("2026-12-10")
        val cinco = LocalDate.parse("2026-12-05")
        assertEquals(diez to null, r.tocar(cinco, diez, diez))
        assertEquals(cinco to diez, r.tocar(diez, null, cinco))
        assertEquals(6, r.diasEntre(cinco, diez).size)
    }

    @Test
    fun `de lo pagado a medias dice que dias faltan`() {
        val semana = p("2026-12-14", "2026-12-20")
        assertEquals(p("2026-12-16", "2026-12-20"), r.loQueFalta(semana, YaPagadoDto(desde = "2026-12-01", hasta = "2026-12-15")))
        assertEquals(p("2026-12-14", "2026-12-17"), r.loQueFalta(semana, YaPagadoDto(desde = "2026-12-18", hasta = "2026-12-31")))
        assertNull(r.loQueFalta(semana, YaPagadoDto(desde = "2026-12-01", hasta = "2026-12-31")))
        assertNull(r.loQueFalta(semana, null))
    }

    @Test
    fun `descuentos y ajuste cambian el total en centavos`() {
        val s = listOf(DescuentoSugeridoDto("2026-12-03", "Falta", 583.33), DescuentoSugeridoDto("2026-12-04", "Falta", 583.33))
        assertEquals(641_667L, r.totalElegido(7000.0, s, setOf("2026-12-03"), 0))
        assertEquals(690_000L, r.totalElegido(7000.0, s, emptySet(), -10_000))
        assertEquals("6416.67", r.decimal(641_667))
        assertEquals("-100.00", r.decimal(-10_000))
    }

    @Test
    fun `sin comprobante solo se paga en efectivo`() {
        assertEquals("Adjunta el comprobante de la transferencia o del depósito.", r.faltaParaPagar(100, "deposito", false, null, ""))
        assertNull(r.faltaParaPagar(100, "efectivo", false, null, ""))
        assertNull(r.faltaParaPagar(100, "transferencia", true, 500, "Bono de obra"))
        assertEquals("Escribe cuánto sumar o restar en el ajuste.", r.faltaParaPagar(100, "efectivo", false, 0, "Bono"))
        assertEquals("El total queda en cero: no hay nada que pagar.", r.faltaParaPagar(0, "efectivo", false, null, ""))
    }

    @Test
    fun `la asistencia dice solo lo que hay`() {
        val a = AsistenciaNominaDto(diasEsperados = 11, diasTrabajados = 9, faltasInjustificadas = 2, retardos = 1, minutosTarde = 25)
        assertEquals("9 de 11 días · 2 faltas · 1 retardo", r.asistenciaCorta(a))
        assertEquals("Sin días por checar", r.asistenciaCorta(AsistenciaNominaDto()))
        // Trabajó un día que no se le esperaba: no se lee «1 de 4» junto a 4 faltas ni «1 de 0».
        assertEquals("5 de 5 días · 1 festivo trabajado · 1 retardo", r.asistenciaCorta(AsistenciaNominaDto(diasEsperados = 5, diasTrabajados = 5, retardos = 1, festivosTrabajados = 1)))
        assertEquals("1 día trabajado · 4 faltas", r.asistenciaCorta(AsistenciaNominaDto(diasEsperados = 4, diasTrabajados = 1, faltasInjustificadas = 4)))
        assertEquals("1 día trabajado", r.asistenciaCorta(AsistenciaNominaDto(diasEsperados = 0, diasTrabajados = 1)))
        assertEquals("1 vez, 25 min", r.asistenciaEnDatos(a).toMap()["Llegó tarde"])
        // Sin los días (el recibo, un API viejo) queda el número; con ellos, de cuándo son.
        assertEquals("2", r.asistenciaEnDatos(a).toMap()["Faltas sin justificar"])
        fun falta(dia: String) = DiaDeNominaDto(fecha = dia, lugar = "Falta")
        val dias = listOf(falta("2026-12-29"), falta("2026-12-28"), DiaDeNominaDto("2026-12-30", "Oficina"))
        assertEquals("2: lun 28 dic, mar 29 dic", r.asistenciaEnDatos(a, dias).toMap()["Faltas sin justificar"])
        assertEquals("0", r.asistenciaEnDatos(a, dias).toMap()["Faltas justificadas"])
        val cinco = (21..25).map { falta("2026-12-$it") }
        assertEquals("5: lun 21 dic, mar 22 dic, mié 23 dic y 2 más", r.asistenciaEnDatos(a.copy(faltasInjustificadas = 5), cinco).toMap()["Faltas sin justificar"])
        assertEquals("Ninguna", r.asistenciaEnDatos(a).toMap()["Horas extra pagadas"])
    }

    @Test
    fun `paga direccion, no cualquier rol ceo ni recursos humanos`() {
        assertTrue(PlatformAccounts.puedePagarNomina(PlatformAccounts.DIRECCION_GENERAL_EMAIL, superAdmin = false))
        assertTrue(PlatformAccounts.puedePagarNomina("alguien@ejemplo.test", superAdmin = true))
        assertFalse(PlatformAccounts.puedePagarNomina("alguien@ejemplo.test", superAdmin = false))
    }
}
