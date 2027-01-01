package mx.nexara.mobile.nativeapp.ui.console.desempeno

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.AtencionPersonaDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoResumenDto
import mx.nexara.mobile.nativeapp.ui.console.desempeno.DesempenoRules.Periodo
import mx.nexara.mobile.nativeapp.ui.console.desempeno.DesempenoRules.Tono
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DesempenoRulesTest {
    private val r = DesempenoRules
    private val jueves = LocalDate.parse("2026-12-17")

    @Test fun semanaDeLunesADomingoYMes() {
        assertEquals(DesempenoRules.Rango(LocalDate.parse("2026-12-14"), LocalDate.parse("2026-12-20")), r.periodoDe(Periodo.SEMANA, jueves))
        assertEquals(DesempenoRules.Rango(LocalDate.parse("2026-12-01"), LocalDate.parse("2026-12-31")), r.periodoDe(Periodo.MES, jueves))
        assertEquals(LocalDate.parse("2026-12-07"), r.moverPeriodo(Periodo.SEMANA, LocalDate.parse("2026-12-14"), -1).desde)
        assertEquals(LocalDate.parse("2027-01-01"), r.moverPeriodo(Periodo.MES, LocalDate.parse("2026-12-01"), 1).desde)
    }

    @Test fun etiquetasComoLaWeb() {
        assertEquals("Esta semana", r.etiquetaPeriodo(Periodo.SEMANA, r.periodoDe(Periodo.SEMANA, jueves), jueves))
        assertEquals("7 – 13 dic", r.etiquetaPeriodo(Periodo.SEMANA, r.periodoDe(Periodo.SEMANA, LocalDate.parse("2026-12-08")), jueves))
        assertEquals("28 dic – 3 ene", r.etiquetaPeriodo(Periodo.SEMANA, r.periodoDe(Periodo.SEMANA, LocalDate.parse("2026-12-30")), jueves))
        assertEquals("noviembre 2026", r.etiquetaPeriodo(Periodo.MES, r.periodoDe(Periodo.MES, LocalDate.parse("2026-11-03")), jueves))
        assertEquals("jue 17 dic", r.diaCorto("2026-12-17"))
    }

    @Test fun numerosYLecturas() {
        assertEquals("2 h 30 min", r.minutos(150.0))
        assertEquals("45 min", r.minutos(45.0))
        assertEquals("—", r.minutos(null))
        assertEquals(0.5f, r.anchoBarra(100.0))
        assertEquals(0.04f, r.anchoBarra(20.0))
        assertEquals("8 actividades · 1 no cumplida", r.lecturaFila(DesempenoResumenDto(medidas = 8, noCumplidas = 1)))
        assertEquals("Te faltan 2 actividades para entrar", r.tuLugarTitulo(null, 5, 3, 1))
        assertEquals("0 de 3 que cuentan", r.faltanParaLugar(3, 0))
        assertEquals(null, r.noCuentan(DesempenoResumenDto(medidas = 2)))
        assertEquals("1 terminada no cuenta para el lugar: le faltan horas planeadas o tiempo registrado.", r.tuLugarDetalle(DesempenoResumenDto(sinMedir = 1)))
        assertEquals("1 terminada no cuenta para el lugar: le faltan horas planeadas.", r.noCuentan(DesempenoResumenDto(sinMedir = 1, sinPlan = 1)))
        assertEquals("2 terminadas no cuentan para el lugar: les falta tiempo registrado.", r.noCuentan(DesempenoResumenDto(sinMedir = 2, sinPlan = 0)))
        assertEquals("Cuentan las terminadas con horas planeadas y tiempo registrado.", r.tuLugarDetalle(DesempenoResumenDto()))
        assertEquals("Vas en el lugar 2 de 5", r.tuLugarTitulo(2, 5, 3, 4))
        assertEquals("jue 17 dic · Plan 2 h · Real 2 h 30 min · +25 %", r.tiemposActividad("2026-12-17", 120.0, 150.0, 25.0, "BAJO"))
        assertEquals("jue 17 dic · Plan 2 h · sin tiempo registrado", r.tiemposActividad("2026-12-17", 120.0, null, 10.0, "NO_CUMPLIDA"))
        assertEquals("jue 17 dic · Por revisar · Plan 2 h", r.tiemposActividad("2026-12-17", 120.0, null, null, "SIN_TIEMPO", "Por Validar"))
        assertEquals("jue 17 dic · Plan 2 h", r.tiemposActividad("2026-12-17", 120.0, 0.0, null, "SIN_TIEMPO"))
        assertEquals("jue 17 dic · Real 45 min", r.tiemposActividad("2026-12-17", null, 45.0, null, "SIN_PLAN"))
    }

    @Test fun atencionDeLiz() {
        assertEquals("24 min", r.horasCortas(0.4))
        assertEquals("3 h 30 min", r.horasCortas(3.5))
        assertEquals("1 d 6 h", r.horasCortas(30.0))
        val bien = AtencionPersonaDto(userId = 1, atendidas = 8, dentroDeMetaPct = 95.0, metaHoras = 4.0)
        assertEquals(Tono.EXITO, r.tonoAtencion(bien))
        assertEquals(Tono.PELIGRO, r.tonoAtencion(bien.copy(pendientesFueraDeMeta = 1)))
        assertEquals(Tono.AVISO, r.tonoAtencion(bien.copy(dentroDeMetaPct = 75.0)))
        assertEquals(Tono.NEUTRO, r.tonoAtencion(bien.copy(dentroDeMetaPct = null)))
        // Una sola respondida no es «100 % a tiempo».
        assertEquals(Tono.NEUTRO, r.tonoAtencion(bien.copy(atendidas = 1, dentroDeMetaPct = 100.0)))
        assertEquals("—", r.cifrasAtencion(bien.copy(atendidas = 1, dentroDeMetaPct = 100.0)).first().valor)
        assertEquals(listOf("A tiempo", "Atendidas", "Esperando"), r.cifrasAtencion(bien.copy(atendidas = 1)).map { it.etiqueta })
        assertEquals("Respondió 1 solicitud", r.respuestas(1))
        val cifras = r.cifrasAtencion(bien.copy(pendientes = 2, pendientesFueraDeMeta = 1, masAntiguaHoras = 6.0))
        assertEquals(listOf("A tiempo", "Responde en", "Atendidas", "Esperando"), cifras.map { it.etiqueta })
        assertEquals("95 %", cifras[0].valor)
        assertEquals("1 pasada de la meta · la más vieja 6 h", cifras[3].pie)
        assertTrue(r.subtituloAtencion(bien).endsWith("Meta: 4 h."))
        assertFalse(r.esActual(Periodo.SEMANA, r.periodoDe(Periodo.SEMANA, LocalDate.parse("2026-12-08")), jueves))
    }
}
