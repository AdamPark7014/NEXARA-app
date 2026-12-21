package mx.nexara.mobile.nativeapp.ui.console.screens

import mx.nexara.mobile.nativeapp.data.api.AttendanceDayDto
import mx.nexara.mobile.nativeapp.data.api.GpsLocationDto
import mx.nexara.mobile.nativeapp.data.api.GpsUserDto
import mx.nexara.mobile.nativeapp.ui.console.screens.AsistenciaPremiumRules.Calidad
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinTipo
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.DayOfWeek
import java.time.LocalDate

/** Asistencia A1 «Obra»: precisión del GPS, jornada, semana, equipo y recorrido. */
class AsistenciaPremiumRulesTest {

    // ── Precisión ───────────────────────────────────────────────────────────

    @Test
    fun laPrecisionSeDiceEnMetrosYSeClasificaPorLoQueUbica() {
        assertEquals("Precisión ±12 m", AsistenciaPremiumRules.precisionTexto(12.4f))
        assertEquals("Precisión ±13 m", AsistenciaPremiumRules.precisionTexto(12.6f))
        assertNull(AsistenciaPremiumRules.precisionTexto(null))
        assertNull(AsistenciaPremiumRules.precisionTexto(0f))
        assertNull(AsistenciaPremiumRules.precisionTexto(Float.NaN))
        assertEquals(Calidad.BUENA, AsistenciaPremiumRules.calidad(25f))
        assertEquals(Calidad.REGULAR, AsistenciaPremiumRules.calidad(60f))
        assertEquals(Calidad.BAJA, AsistenciaPremiumRules.calidad(250f))
        assertNull(AsistenciaPremiumRules.calidad(null))
    }

    // ── Jornada ─────────────────────────────────────────────────────────────

    @Test
    fun lasHorasSeEscribenComoSeHablan() {
        assertEquals("45 min", AsistenciaPremiumRules.minutosTexto(45))
        assertEquals("2 h", AsistenciaPremiumRules.minutosTexto(120))
        assertEquals("5 h 08 min", AsistenciaPremiumRules.minutosTexto(308))
        assertEquals("0 min", AsistenciaPremiumRules.minutosTexto(-5))
    }

    @Test
    fun elAnilloDelDiaLlegaALas8HorasYNoPasa() {
        assertEquals(0f, AsistenciaPremiumRules.avanceDia(0), 0f)
        assertEquals(0.5f, AsistenciaPremiumRules.avanceDia(240), 0.001f)
        assertEquals(1f, AsistenciaPremiumRules.avanceDia(600), 0f)
    }

    @Test
    fun laLineaDelDiaVaDeLas7ALas19YSeRecortaEnLosExtremos() {
        assertEquals(0f, AsistenciaPremiumRules.posicionEnLinea(6 * 60), 0f)
        assertEquals(0f, AsistenciaPremiumRules.posicionEnLinea(7 * 60), 0f)
        assertEquals(0.5f, AsistenciaPremiumRules.posicionEnLinea(13 * 60), 0.001f)
        assertEquals(1f, AsistenciaPremiumRules.posicionEnLinea(22 * 60), 0f)
        // La entrada de las 08:52 cae cerca del primer octavo de la línea.
        assertEquals(0.1556f, AsistenciaPremiumRules.posicionEnLinea(8 * 60 + 52), 0.001f)
    }

    // ── Semana ──────────────────────────────────────────────────────────────

    @Test
    fun laSemanaEmpiezaElLunesYTieneSieteDias() {
        val viernes = LocalDate.of(2026, 12, 4)
        assertEquals(LocalDate.of(2026, 11, 30), AsistenciaPremiumRules.lunesDe(viernes))
        assertEquals(LocalDate.of(2026, 11, 30), AsistenciaPremiumRules.lunesDe(LocalDate.of(2026, 11, 30)))
        assertEquals("el domingo todavía es de la semana que termina", LocalDate.of(2026, 11, 30), AsistenciaPremiumRules.lunesDe(LocalDate.of(2026, 12, 6)))
        val dias = AsistenciaPremiumRules.semana(emptyList(), viernes)
        assertEquals(7, dias.size)
        assertEquals(DayOfWeek.MONDAY, dias.first().fecha.dayOfWeek)
        assertEquals(DayOfWeek.SUNDAY, dias.last().fecha.dayOfWeek)
        assertEquals("viernes: sábado y domingo todavía no llegan", listOf(false, false, false, false, false, true, true), dias.map { it.futuro })
    }

    @Test
    fun cadaDiaSumaSusMinutosYMarcaHoyYLoFuturo() {
        val viernes = LocalDate.of(2026, 12, 4)
        val dias = AsistenciaPremiumRules.semana(
            listOf(
                AttendanceDayDto(date = "2026-11-30", totalMinutes = 480),
                AttendanceDayDto(date = "2026-12-01T00:00:00.000Z", totalMinutes = 455),
                AttendanceDayDto(date = "2026-12-04", totalMinutes = 49, isOpen = true),
                AttendanceDayDto(date = "2026-12-04", totalMinutes = 10),
                AttendanceDayDto(date = "2026-11-20", totalMinutes = 999),
            ),
            viernes,
        )
        assertEquals(480, dias[0].minutos)
        assertEquals("la fecha con hora también cuenta", 455, dias[1].minutos)
        assertEquals(0, dias[2].minutos)
        val hoy = dias[4]
        assertTrue(hoy.esHoy)
        assertEquals("dos registros del mismo día se suman", 59, hoy.minutos)
        assertTrue(hoy.abierto)
        assertTrue("sábado y domingo todavía no llegan", dias[5].futuro && dias[6].futuro)
        assertEquals("lo de otra semana no entra", 480 + 455 + 59, AsistenciaPremiumRules.totalSemana(dias))
        assertEquals("16 h 34 min de 40 h", AsistenciaPremiumRules.resumenSemana(dias))
        assertTrue(AsistenciaPremiumRules.etiquetaSemana(dias).startsWith("Tu semana: Lunes 8 h"))
    }

    // ── Equipo ──────────────────────────────────────────────────────────────

    private fun persona(id: Long, estado: AttendanceEstado) = AttendancePersona(
        userId = id, nombre = "Persona $id", subtitulo = "", estado = estado,
        entradaIso = null, salidaIso = null, fotoEntrada = null, fotoSalida = null, mapaEntrada = null, mapaSalida = null,
    )

    @Test
    fun elEquipoSeCuentaSinLaPersonaQueMira() {
        val personas = listOf(
            persona(1, AttendanceEstado.PRESENTE),   // yo
            persona(2, AttendanceEstado.PRESENTE),
            persona(3, AttendanceEstado.COMPLETO),
            persona(4, AttendanceEstado.AUSENTE),
            persona(5, AttendanceEstado.AUSENTE),
            persona(6, AttendanceEstado.JUSTIFICADA),
        )
        val r = AsistenciaPremiumRules.resumenEquipo(personas, yoId = 1L)
        assertEquals(5, r.total)
        assertEquals(1, r.enJornada)
        assertEquals(1, r.completos)
        assertEquals(2, r.sinEntrada)
        assertEquals(1, r.justificadas)
        assertEquals(2, r.conEntrada)
        assertEquals("2/5", AsistenciaPremiumRules.fraccionEquipo(r))
        assertEquals("la justificada no debe entrada: 2 de 4", 0.5f, AsistenciaPremiumRules.avanceEquipo(r), 0.001f)
        assertEquals("2 sin entrada", AsistenciaPremiumRules.atencionEquipo(r))
        assertEquals("2 de 5 con entrada · 1 justificada", AsistenciaPremiumRules.detalleEquipo(r))
        assertEquals("1 de 3 con entrada", AsistenciaPremiumRules.detalleEquipo(AsistenciaPremiumRules.ResumenEquipo(enJornada = 1, completos = 0, sinEntrada = 2, justificadas = 0, total = 3)))
        assertEquals("1 de 4 con entrada · 2 justificadas", AsistenciaPremiumRules.detalleEquipo(AsistenciaPremiumRules.ResumenEquipo(enJornada = 0, completos = 1, sinEntrada = 1, justificadas = 2, total = 4)))
    }

    @Test
    fun lasPalabrasDelEquipoSeAjustanALaCantidad() {
        assertEquals("Sin equipo", AsistenciaPremiumRules.atencionEquipo(AsistenciaPremiumRules.resumenEquipo(emptyList(), null)))
        val todos = AsistenciaPremiumRules.resumenEquipo(listOf(persona(2, AttendanceEstado.PRESENTE)), 1L)
        assertEquals("Todos con entrada", AsistenciaPremiumRules.atencionEquipo(todos))
        assertEquals(1f, AsistenciaPremiumRules.avanceEquipo(todos), 0f)
        val uno = AsistenciaPremiumRules.resumenEquipo(listOf(persona(2, AttendanceEstado.AUSENTE)), 1L)
        assertEquals("1 sin entrada", AsistenciaPremiumRules.atencionEquipo(uno))
        assertEquals("nadie debe entrada: el anillo no se llena por nada", 0f, AsistenciaPremiumRules.avanceEquipo(
            AsistenciaPremiumRules.ResumenEquipo(enJornada = 0, completos = 0, sinEntrada = 0, justificadas = 2, total = 2),
        ), 0f)
    }

    // ── Mapa y recorrido ────────────────────────────────────────────────────

    private fun gps(id: Long, lat: Any, lng: Any, nombre: String?) = GpsLocationDto(
        id = id, usuarioId = id, latitud = lat, longitud = lng, usuario = nombre?.let { GpsUserDto(id = id, nombre = it) },
    )

    @Test
    fun cadaPersonaConUbicacionValidaEsUnPinConSusIniciales() {
        val pines = AsistenciaPremiumRules.pinesEquipo(
            listOf(
                gps(1, 19.04, -98.20, "Diego Ramírez Soto"),
                gps(2, "19.05", "-98.21", "Brenda"),
                gps(3, 0.0, 0.0, "Sin GPS"),
                gps(4, "abc", -98.2, "Mal dato"),
            ),
        )
        assertEquals(2, pines.size)
        assertTrue(pines.all { it.tipo == NxPinTipo.PERSONA })
        assertEquals(listOf("DR", "B"), pines.map { it.iniciales })
    }

    @Test
    fun lasInicialesAguantanNombresRaros() {
        assertEquals("?", AsistenciaPremiumRules.inicialesDe(null))
        assertEquals("?", AsistenciaPremiumRules.inicialesDe("   "))
        assertEquals("ML", AsistenciaPremiumRules.inicialesDe("  mariana   lópez "))
        assertEquals("V", AsistenciaPremiumRules.inicialesDe("Valeria"))
    }

    @Test
    fun elRecorridoSoloLlevaLosPuntosValidosEnOrden() {
        val r = AsistenciaPremiumRules.recorrido(
            listOf(gps(1, 19.04, -98.20, null), gps(2, 0.0, 0.0, null), gps(3, "19.05", "-98.21", null)),
        )
        assertEquals(2, r.size)
        assertEquals(19.04, r.first().lat, 0.0)
        assertEquals(19.05, r.last().lat, 0.0)
    }

    @Test
    fun estaSemanaEnLista() {
        val lunes = java.time.LocalDate.of(2026, 12, 14)
        val dias = (0..6).map { i ->
            AsistenciaPremiumRules.DiaSemana(
                fecha = lunes.plusDays(i.toLong()),
                minutos = if (i < 3) 480 else 0,
                abierto = i == 3,
                esHoy = i == 3,
                futuro = i > 3,
            )
        }
        assertEquals(4 to 4, AsistenciaPremiumRules.diasConJornada(dias))
        assertEquals("24 h", AsistenciaPremiumRules.horasDecimal(1440))
        assertEquals("37.2 h", AsistenciaPremiumRules.horasDecimal(2232))
    }
}
