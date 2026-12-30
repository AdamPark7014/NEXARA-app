package mx.nexara.mobile.nativeapp.ui.console.screens

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.AttendanceDayDto
import mx.nexara.mobile.nativeapp.ui.theme.NxPreferencias
import mx.nexara.mobile.nativeapp.ui.theme.NxTema
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Perfil v2: la semana L–V, el deslizador de letra y el tema. */
class PerfilV2RulesTest {
    private val viernes = LocalDate.of(2026, 12, 4)

    @Test
    fun laSemanaVaDeLunesAViernesConHoyMarcado() {
        val dias = listOf(AttendanceDayDto("2026-11-30", 480), AttendanceDayDto("2026-12-01", 450), AttendanceDayDto("2026-12-04T00:00:00Z", 60))
        val s = PerfilV2Rules.semana(dias, viernes)
        assertEquals(listOf("Lun", "Mar", "Mié", "Jue", "Vie"), s.map { it.letra })
        assertEquals(listOf(480, 450, 0, 0, 60), s.map { it.minutos })
        assertEquals(listOf(false, false, false, false, true), s.map { it.esHoy })
        assertTrue(s.none { it.futuro })
        assertEquals(LocalDate.of(2026, 11, 30), PerfilV2Rules.lunesDe(viernes))
    }

    @Test
    fun elFinDeSemanaSaleSiEsHoyOSiSeTrabajo() {
        val sabado = LocalDate.of(2026, 12, 5)
        val s = PerfilV2Rules.semana(listOf(AttendanceDayDto("2026-12-05", 90)), sabado)
        assertEquals("Sáb", s.last().letra)
        assertTrue(s.last().esHoy)
        assertEquals(90, PerfilV2Rules.totalMinutos(s))
        val domingo = PerfilV2Rules.semana(listOf(AttendanceDayDto("2026-12-05", 90)), sabado.plusDays(1))
        assertEquals(listOf("Sáb", "Dom"), domingo.drop(5).map { it.letra })
    }

    @Test
    fun ElMartesLosDiasQueVienenSonFuturo() {
        val s = PerfilV2Rules.semana(null, LocalDate.of(2026, 12, 1))
        assertEquals(listOf(false, false, true, true, true), s.map { it.futuro })
    }

    @Test
    fun elTotalSeDiceEnHorasYMinutos() {
        assertEquals("Aún sin horas esta semana", PerfilV2Rules.textoTotal(0))
        assertEquals("32 h esta semana", PerfilV2Rules.textoTotal(1920))
        assertEquals("5 h 30 min esta semana", PerfilV2Rules.textoTotal(330))
        assertEquals("40 min esta semana", PerfilV2Rules.textoTotal(40))
    }

    @Test
    fun lasBarrasNuncaDejanInvisibleUnDiaConHoras() {
        assertEquals(0f, PerfilV2Rules.alturaBarra(0, 480), 0f)
        assertEquals(1f, PerfilV2Rules.alturaBarra(480, 480), 0f)
        assertTrue(PerfilV2Rules.alturaBarra(5, 480) >= 0.08f)
    }

    @Test
    fun elDeslizadorDeLetraTieneCincoPasosYElPrimeroEsLoQueYaTienenTodos() {
        assertEquals(5, NxPreferencias.ESCALAS.size)
        assertEquals(1f, NxPreferencias.ESCALAS[1], 0f)
        assertEquals(1, PerfilV2Rules.pasoDeEscala(1f))
        assertEquals(1, PerfilV2Rules.pasoDeEscala(1.01f))
        assertEquals(4, PerfilV2Rules.pasoDeEscala(1.6f))
        assertEquals(NxPreferencias.ESCALAS.size, NxPreferencias.ETIQUETAS_ESCALA.size)
    }

    @Test
    fun laLetraSeSumaALaDelTelefonoConTopes() {
        assertEquals(1.3f, NxPreferencias.escalaTotal(1.3f, 1f), 0.001f)
        assertEquals(1.5f, NxPreferencias.escalaTotal(1f, 1.5f), 0.001f)
        assertEquals(2.0f, NxPreferencias.escalaTotal(1.8f, 1.5f), 0.001f)
        assertEquals(0.85f, NxPreferencias.escalaTotal(0.8f, 0.9f), 0.001f)
    }

    @Test
    fun elTemaAutomaticoSigueAlSistema() {
        assertTrue(NxPreferencias.esOscuro(NxTema.AUTO, true))
        assertFalse(NxPreferencias.esOscuro(NxTema.AUTO, false))
        assertFalse(NxPreferencias.esOscuro(NxTema.CLARO, true))
        assertTrue(NxPreferencias.esOscuro(NxTema.OSCURO, false))
        assertEquals(NxTema.AUTO, NxTema.deClave("raro"))
        assertEquals(NxTema.OSCURO, NxTema.deClave("oscuro"))
    }

    @Test
    fun elPuestoYElEquipoSinRelleno() {
        assertEquals("Directora general" to "NEXARA", PerfilV2Rules.puestoYEquipo("Directora general", "NEXARA"))
        assertEquals("Equipo NEXARA" to null, PerfilV2Rules.puestoYEquipo("", " "))
    }

    @Test
    fun lasHorasDeCadaDiaSeDicenCortas() {
        assertEquals("—", PerfilV2Rules.horasCorto(0))
        assertEquals("45 min", PerfilV2Rules.horasCorto(45))
        assertEquals("8 h", PerfilV2Rules.horasCorto(480))
        assertEquals("7 h 45", PerfilV2Rules.horasCorto(465))
        assertEquals("8 h 03", PerfilV2Rules.horasCorto(483))
    }

    @Test
    fun lasBarrasDeHorasUsanLaMismaFormaQueLasDeAprobaciones() {
        val b = PerfilV2Rules.barrasDeHoras(PerfilV2Rules.semana(listOf(AttendanceDayDto("2026-12-04", 49)), viernes))
        assertEquals("49 min", b.last().etiqueta)
        assertTrue(b.last().esHoy)
        assertEquals(5, b.size)
    }

    @Test
    fun lasCifrasDeQuienChecaSonHorasDiasYHoy() {
        val dias = listOf(AttendanceDayDto("2026-11-30", 480), AttendanceDayDto("2026-12-01", 465), AttendanceDayDto("2026-12-04", 49))
        val c = PerfilV2Rules.cifrasDeSemana(PerfilV2Rules.semana(dias, viernes))
        assertEquals(listOf("16 h 34", "3", "49 min"), c.map { it.valor })
        assertEquals(listOf("esta semana", "días con jornada", "hoy"), c.map { it.pie })
        assertTrue("sin horas no se inventan cifras", PerfilV2Rules.cifrasDeSemana(PerfilV2Rules.semana(null, viernes)).isEmpty())
    }

    @Test
    fun lasCifrasDelQueDecideSalenDeLaSemanaDelServidor() {
        val s = mx.nexara.mobile.nativeapp.data.api.MiFirmaSemanaDto(aprobadas = 9, rechazadas = 1, montoAprobado = "184500.5", esperaPromedioHoras = 0.3)
        val c = MiFirmaReglas.cifras(s)
        assertEquals(listOf("10", "18 min", "$184,500.50"), c.map { it.valor })
        assertEquals("decisiones", c.first().pie)
        assertEquals("una sola decisión va en singular", "decisión", MiFirmaReglas.cifras(mx.nexara.mobile.nativeapp.data.api.MiFirmaSemanaDto(aprobadas = 1)).first().pie)
        assertEquals("sin monto ni espera no se inventan: raya", listOf("1", "—", "—"), MiFirmaReglas.cifras(mx.nexara.mobile.nativeapp.data.api.MiFirmaSemanaDto(aprobadas = 1)).map { it.valor })
        assertTrue("sin decisiones no hay cifras", MiFirmaReglas.cifras(mx.nexara.mobile.nativeapp.data.api.MiFirmaSemanaDto()).isEmpty())
    }
}
