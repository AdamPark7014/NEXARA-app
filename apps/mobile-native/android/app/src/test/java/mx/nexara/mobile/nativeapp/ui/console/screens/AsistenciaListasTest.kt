package mx.nexara.mobile.nativeapp.ui.console.screens

import java.time.Instant
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.AttendanceDayDto
import mx.nexara.mobile.nativeapp.data.api.AttendanceEventDto
import mx.nexara.mobile.nativeapp.data.api.ComidaMiDiaDto
import mx.nexara.mobile.nativeapp.data.api.ComidaRegistroDto
import mx.nexara.mobile.nativeapp.data.api.ComidaVentanaDto
import mx.nexara.mobile.nativeapp.ui.console.screens.AsistenciaEquipoListas.Seccion
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Las listas de Asistencia (maqueta v4, 24-12-2026): los mismos casos que `AsistenciaPremiumTests` de iPhone. */
class AsistenciaListasTest {
    private val ahora = Instant.parse("2026-12-18T19:04:00Z")

    private fun persona(
        estado: AttendanceEstado,
        entrada: String? = null,
        salida: String? = null,
        trabajando: Boolean = false,
    ) = AttendancePersona(
        userId = 1,
        nombre = "Persona de prueba",
        subtitulo = "Técnico · Operaciones",
        estado = estado,
        entradaIso = entrada,
        salidaIso = salida,
        fotoEntrada = null,
        fotoSalida = null,
        mapaEntrada = null,
        mapaSalida = null,
        trabajandoSinEntrada = trabajando,
        departamento = "Operaciones",
    )

    @Test
    fun `en Inicio van las cifras de hoy y quien falta`() {
        fun p(estado: AttendanceEstado, nombre: String, tarde: Int? = null) = persona(estado).copy(nombre = nombre, minutosTarde = tarde)
        val equipo = listOf(
            p(AttendanceEstado.PRESENTE, "Pablo Nieto", tarde = 25), p(AttendanceEstado.PRESENTE, "Luz Mora"), p(AttendanceEstado.COMPLETO, "Rosa Gil"),
            p(AttendanceEstado.AUSENTE, "Irene Cano Ruiz"), p(AttendanceEstado.AUSENTE, "Ana Solís"), p(AttendanceEstado.JUSTIFICADA, "Marco Ruiz"),
        )
        // Las mismas cifras del módulo, sin «ya salieron»; la de retardos solo si hubo.
        val cifras = AsistenciaEquipoListas.cifrasDeHoy(equipo)
        assertEquals(listOf("Con entrada", "Sin entrada", "Tarde"), cifras.map { it.etiqueta })
        assertEquals(listOf("3", "2", "1"), cifras.map { it.valor })
        assertEquals(listOf(AsistenciaEquipoListas.CON_ENTRADA, AsistenciaEquipoListas.SIN_ENTRADA, AsistenciaEquipoListas.TARDE), cifras.map { it.clave })
        assertEquals(listOf("Con entrada", "Sin entrada"), AsistenciaEquipoListas.cifrasDeHoy(equipo.filter { it.minutosTarde == null }).map { it.etiqueta })
        assertTrue(AsistenciaEquipoListas.cifrasDeHoy(emptyList()).isEmpty())
        // Quién falta: nombre corto, en orden y con «e» antes de «Irene».
        assertEquals("Aún sin entrada: Ana Solís e Irene Cano", AsistenciaEquipoListas.quienFalta(equipo))
        assertEquals("Aún sin entrada: Ana Solís", AsistenciaEquipoListas.quienFalta(equipo.filter { it.nombre != "Irene Cano Ruiz" }))
        // Nadie falta, faltan demasiados para nombrarlos o todavía no llega nadie: no se nombra a nadie.
        assertNull(AsistenciaEquipoListas.quienFalta(equipo.filter { it.estado != AttendanceEstado.AUSENTE }))
        assertNull(AsistenciaEquipoListas.quienFalta(equipo + p(AttendanceEstado.AUSENTE, "Uno Más") + p(AttendanceEstado.AUSENTE, "Otro Más")))
        assertNull(AsistenciaEquipoListas.quienFalta(equipo.filter { it.estado == AttendanceEstado.AUSENTE }))
        // La cifra tocada en Inicio se toma una sola vez.
        AsistenciaEquipoListas.filtroPedido = AsistenciaEquipoListas.SIN_ENTRADA
        assertEquals(AsistenciaEquipoListas.SIN_ENTRADA, AsistenciaEquipoListas.tomarFiltroPedido())
        assertNull(AsistenciaEquipoListas.tomarFiltroPedido())
    }

    @Test
    fun `cifras del equipo y filtro`() {
        val equipo = listOf(
            persona(AttendanceEstado.PRESENTE), persona(AttendanceEstado.PRESENTE), persona(AttendanceEstado.PRESENTE),
            persona(AttendanceEstado.COMPLETO), persona(AttendanceEstado.AUSENTE), persona(AttendanceEstado.JUSTIFICADA),
        )
        val conComida = AsistenciaEquipoListas.cifras(equipo, enComida = 1)
        assertEquals(listOf("4", "1", "1"), conComida.map { it.valor })
        assertEquals("En comida", conComida.last().etiqueta)
        assertEquals("Ya salieron", AsistenciaEquipoListas.cifras(equipo, enComida = null).last().etiqueta)
        assertTrue(AsistenciaEquipoListas.cifras(emptyList(), enComida = 3).isEmpty())
        // Quien llegó tarde se cuenta y se puede ver aparte; sin retardos la cifra no sale.
        val conTarde = equipo + persona(AttendanceEstado.PRESENTE).copy(minutosTarde = 25)
        assertEquals(listOf("Con entrada", "Sin entrada", "Tarde", "En comida"), AsistenciaEquipoListas.cifras(conTarde, enComida = 1).map { it.etiqueta })
        assertEquals(1, AsistenciaEquipoListas.conFiltro(conTarde, AsistenciaEquipoListas.TARDE).size)
        assertEquals(conTarde.size, AsistenciaEquipoListas.conFiltro(conTarde, null).size)
        assertEquals(listOf(Seccion.SIN_ENTRADA), AsistenciaEquipoListas.secciones(AsistenciaEquipoListas.SIN_ENTRADA))
        assertEquals(Seccion.SIN_ENTRADA, AsistenciaEquipoListas.secciones(null).first())
    }

    @Test
    fun `linea y horas de cada persona`() {
        fun linea(p: AttendancePersona, hoy: Boolean = true) = AsistenciaEquipoListas.lineaDeFila(p, ahora, hoy)
        assertEquals("Aún sin entrada hoy", linea(persona(AttendanceEstado.AUSENTE)))
        assertEquals("No registró entrada", linea(persona(AttendanceEstado.AUSENTE), hoy = false))
        assertEquals("Con actividad en curso, sin entrada", linea(persona(AttendanceEstado.AUSENTE, trabajando = true)))
        assertEquals("Jornada abierta · Operaciones", linea(persona(AttendanceEstado.PRESENTE)))
        val enJornada = persona(AttendanceEstado.PRESENTE, entrada = "2026-12-18T14:31:00Z")
        assertEquals("Entrada 08:31 · Operaciones", linea(enJornada))
        assertEquals("4 h 33 min", AsistenciaEquipoListas.horasDeFila(enJornada, ahora))
        val lejos = enJornada.copy(avisosEntrada = AttendanceBadges.de(fueraDeSitio = true, distanciaSitioM = 8400, sitioNombre = "Oficina"))
        assertEquals("Entrada 08:31 · Fuera de sitio · 8.4 km", linea(lejos))
        assertEquals("Entrada 08:31 · 47 min tarde", linea(enJornada.copy(minutosTarde = 47)))
        assertEquals("Entrada 08:31 · 1 h 20 min tarde · Fuera de sitio · 8.4 km", linea(lejos.copy(minutosTarde = 80)))
        assertEquals("2 h tarde", AsistenciaEquipoListas.tarde(120))
        assertNull(AsistenciaEquipoListas.fueraDeSitio(enJornada))
        assertNull(AsistenciaEquipoListas.pieDeCifras(listOf(enJornada)))
        assertEquals("1 persona checó fuera de sitio", AsistenciaEquipoListas.pieDeCifras(listOf(enJornada, lejos)))
        assertEquals("2 personas checaron fuera de sitio", AsistenciaEquipoListas.pieDeCifras(listOf(lejos, lejos)))
        val olvidada = persona(AttendanceEstado.PRESENTE, entrada = "2026-12-16T14:31:00Z")
        assertEquals(Seccion.SIN_SALIDA, AsistenciaEquipoListas.seccionDe(olvidada, ahora))
        assertNull(AsistenciaEquipoListas.horasDeFila(olvidada, ahora))
    }

    @Test
    fun `filas de hoy`() {
        val entrada = Instant.parse("2026-12-18T14:52:00Z")
        val sinEntrada = AsistenciaEquipoListas.filasHoy(null, null, null, ahora)
        assertEquals(listOf("Aún sin registrar", "Sin registrar todavía", "Después de tu entrada"), sinEntrada.map { it.subtitulo })
        val comida = ComidaMiDiaDto(
            registro = ComidaRegistroDto(id = 1, checkinTime = "2026-12-18T18:00:00Z", checkoutTime = "2026-12-18T18:30:00Z"),
        )
        val filas = AsistenciaEquipoListas.filasHoy(entrada, comida, null, ahora)
        assertEquals("08:52", filas[0].valor)
        assertEquals("30 min", filas[1].valor)
        assertEquals("Al terminar tu jornada", filas[2].subtitulo)
        assertEquals(
            "Te toca de 15:00 a 16:00",
            AsistenciaEquipoListas.filasHoy(entrada, ComidaMiDiaDto(debeRegistrar = true), null, ahora)[1].subtitulo,
        )
        // 15:00 a 16:00 en México; se mira a las 15:30 y a las 18:00.
        val conVentana = ComidaMiDiaDto(
            debeRegistrar = true,
            ventana = ComidaVentanaDto(inicio = "2026-12-18T21:00:00Z", fin = "2026-12-18T22:00:00Z"),
        )
        fun a(hora: String) = AsistenciaEquipoListas.filasHoy(entrada, conVentana, null, Instant.parse(hora))[1].subtitulo
        assertEquals("Te toca de 15:00 a 16:00", a("2026-12-18T21:30:00Z"))
        assertEquals("Era de 15:00 a 16:00 · sin registrar", a("2026-12-19T00:00:00Z"))
    }

    @Test
    fun `semana con horas y checadas`() {
        val hoy = LocalDate.of(2026, 12, 18)
        val dias = AsistenciaPremiumRules.semana(
            dias = listOf(AttendanceDayDto(date = "2026-12-14", totalMinutes = 540)),
            hoy = hoy,
            checadas = listOf(
                AttendanceEventDto(type = "entrada", timestamp = "2026-12-14T14:50:00Z"),
                AttendanceEventDto(type = "salida", timestamp = "2026-12-15T00:04:00Z"),
                AttendanceEventDto(type = "entrada", timestamp = "2026-12-15T15:00:00Z"),
            ),
            justificadas = setOf("2026-12-16"),
        )
        assertEquals("08:50 a 18:04", AsistenciaEquipoListas.tramoDelDia(dias[0]))
        assertEquals("Lun 14", AsistenciaEquipoListas.nombreDelDia(dias[0]))
        assertEquals("Sin salida", AsistenciaEquipoListas.estadoDelDia(dias[1]))
        assertEquals("Falta justificada", AsistenciaEquipoListas.estadoDelDia(dias[2]))
        assertEquals("Sin registro", AsistenciaEquipoListas.estadoDelDia(dias[3]))
        assertEquals("Por venir", AsistenciaEquipoListas.estadoDelDia(dias[5]))
        assertEquals("08:55", AsistenciaEquipoListas.entradaMedia(dias))
        assertEquals(5, AsistenciaEquipoListas.diasALaVista(dias).size)
        assertEquals("14 – 18 de diciembre", AsistenciaEquipoListas.etiquetaSemana(LocalDate.of(2026, 12, 14)))
        assertEquals("28 dic – 1 ene", AsistenciaEquipoListas.etiquetaSemana(LocalDate.of(2026, 12, 28)))
    }
}
