package mx.nexara.mobile.nativeapp.ui.console.screens

import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.AttendanceJustificacionDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AttendanceUxTest {

    private fun persona(
        id: Long,
        estado: AttendanceEstado,
        entrada: String? = null,
        salida: String? = null,
    ) = AttendancePersona(
        userId = id,
        nombre = "Persona $id",
        subtitulo = "Técnico",
        estado = estado,
        entradaIso = entrada,
        salidaIso = salida,
        fotoEntrada = null,
        fotoSalida = null,
        mapaEntrada = null,
        mapaSalida = null,
    )

    // ── Regla 7: una fila de ceros no informa ───────────────────────────────

    @Test
    fun sinNadieNoSePintanCifrasNiFiltros() {
        assertTrue(AttendanceUx.metricas(emptyList()).isEmpty())
        assertTrue(AttendanceUx.filtros(emptyList()).isEmpty())
    }

    @Test
    fun unDiaEnQueFaltaronTodosSiSeEnsena() {
        // El conteo real es 3: que las demás cifras den cero no lo esconde.
        val personas = (1L..3L).map { persona(it, AttendanceEstado.AUSENTE) }
        val metricas = AttendanceUx.metricas(personas)
        // Tres celdas: la cuarta obligaba a `NxMetricStrip` a partirse en dos
        // filas y empujaba a la primera persona fuera de la pantalla.
        assertEquals(3, metricas.size)
        assertTrue(metricas.none { it.clave == AttendanceUx.METRICA_TOTAL })
        assertEquals("3", metricas.first { it.clave == AttendanceUx.METRICA_SIN_CHECADA }.valor)
        assertEquals("0", metricas.first { it.clave == AttendanceUx.METRICA_EN_JORNADA }.valor)
    }

    // ── Color con significado ───────────────────────────────────────────────

    @Test
    fun sinFaltasLaTiraVaEnGris() {
        val personas = listOf(
            persona(1, AttendanceEstado.PRESENTE),
            persona(2, AttendanceEstado.COMPLETO),
        )
        assertTrue(AttendanceUx.metricas(personas).all { it.color == null })
    }

    @Test
    fun conFaltasSoloSeTineLaCeldaDeFaltas() {
        val personas = listOf(
            persona(1, AttendanceEstado.PRESENTE),
            persona(2, AttendanceEstado.AUSENTE),
        )
        val metricas = AttendanceUx.metricas(personas)
        assertEquals(
            listOf(AttendanceUx.METRICA_SIN_CHECADA),
            metricas.filter { it.color != null }.map { it.clave },
        )
        assertEquals(
            AttendanceUx.ROJO,
            metricas.first { it.clave == AttendanceUx.METRICA_SIN_CHECADA }.color,
        )
    }

    // ── La barra de filtros ─────────────────────────────────────────────────

    @Test
    fun faltaJustificadaSoloAparecCuandoHayAlguna() {
        val sinJustificadas = listOf(persona(1, AttendanceEstado.PRESENTE))
        assertTrue(
            AttendanceUx.filtros(sinJustificadas).none { it.estado == AttendanceEstado.JUSTIFICADA },
        )

        val conJustificada = sinJustificadas + persona(2, AttendanceEstado.JUSTIFICADA)
        assertTrue(
            AttendanceUx.filtros(conJustificada).any { it.estado == AttendanceEstado.JUSTIFICADA },
        )
    }

    @Test
    fun laBarraEmpiezaPorTodosConElTotal() {
        val personas = listOf(persona(1, AttendanceEstado.PRESENTE), persona(2, AttendanceEstado.COMPLETO))
        val primero = AttendanceUx.filtros(personas).first()
        assertNull(primero.estado)
        assertEquals("Todos", primero.etiqueta)
        assertEquals(2, primero.conteo)
    }

    @Test
    fun laCeldaYLaPastillaSonElMismoFiltro() {
        AttendanceEstado.entries.forEach { estado ->
            val clave = AttendanceUx.metricaDeEstado(estado)
            if (clave != null) assertEquals(estado, AttendanceUx.estadoDeMetrica(clave))
        }
        // «Equipo» no filtra nada: es el total.
        assertNull(AttendanceUx.estadoDeMetrica(AttendanceUx.METRICA_TOTAL))
        assertNull(AttendanceUx.metricaDeEstado(AttendanceEstado.JUSTIFICADA))
    }

    // ── El reloj del día ────────────────────────────────────────────────────

    @Test
    fun laJornadaAbiertaCuentaContraLaHoraActual() {
        val ahora = 1_000_000L
        val abierta = persona(1, AttendanceEstado.PRESENTE, entrada = "e")
        val total = AttendanceUx.jornadaEquipoMs(
            personas = listOf(abierta),
            ahoraMs = ahora,
            entradaMs = { ahora - 3_600_000L },
            salidaMs = { null },
        )
        assertEquals(3_600_000L, total)
    }

    @Test
    fun laJornadaCerradaCuentaSuDuracionYLaAusenteNoSuma() {
        val cerrada = persona(1, AttendanceEstado.COMPLETO, entrada = "e", salida = "s")
        val ausente = persona(2, AttendanceEstado.AUSENTE)
        val total = AttendanceUx.jornadaEquipoMs(
            personas = listOf(cerrada, ausente),
            ahoraMs = 9_999_999L,
            entradaMs = { p -> if (p.userId == 1L) 0L else null },
            salidaMs = { p -> if (p.userId == 1L) 7_200_000L else null },
        )
        assertEquals(7_200_000L, total)
    }

    @Test
    fun elRelojLateSiHayAlguienDentroOSiEsMiJornada() {
        val cerrados = listOf(persona(1, AttendanceEstado.COMPLETO))
        assertTrue(AttendanceUx.hayJornadaAbierta(cerrados, miJornadaAbierta = true))
        assertTrue(
            AttendanceUx.hayJornadaAbierta(
                cerrados + persona(2, AttendanceEstado.PRESENTE),
                miJornadaAbierta = false,
            ),
        )
        assertTrue(!AttendanceUx.hayJornadaAbierta(cerrados, miJornadaAbierta = false))
    }

    @Test
    fun elTituloDiceQueSeEstaViendoConElRecuentoAdentro() {
        // Un solo encabezado (capataz 03-12): el número va dentro, no entre paréntesis ni suelto.
        assertEquals("Equipo del día · 8", AttendanceUx.tituloLista(null, 8))
        assertEquals("Sin checada · 2", AttendanceUx.tituloLista(AttendanceEstado.AUSENTE, 2))
        assertEquals("Completaron · 3", AttendanceUx.tituloLista(AttendanceEstado.COMPLETO, 3))
    }

    @Test
    fun laPastillaDeFiltroVaEnPluralYLaFilaEnSingular() {
        val personas = listOf(persona(1, AttendanceEstado.COMPLETO))
        assertEquals("Completaron", AttendanceUx.filtros(personas).first { it.estado == AttendanceEstado.COMPLETO }.etiqueta)
        assertEquals("Completó", AttendanceEstado.COMPLETO.etiqueta)
        assertEquals("En jornada", AttendanceUx.etiquetaFiltro(AttendanceEstado.PRESENTE))
    }

    @Test
    fun laPistaDeSinChecadaNoDiceHayQuePreguntar() {
        val faltan = AttendanceUx.metricas(listOf(persona(1, AttendanceEstado.AUSENTE)))
        assertEquals("sin entrada registrada", faltan.first { it.clave == AttendanceUx.METRICA_SIN_CHECADA }.pista)
        val todos = AttendanceUx.metricas(listOf(persona(1, AttendanceEstado.PRESENTE)))
        assertEquals("todos registrados", todos.first { it.clave == AttendanceUx.METRICA_SIN_CHECADA }.pista)
    }

    // ── La fila de cada persona: sin cronómetros de cientos de horas ────────

    // 2026-12-04 16:42 hora de México (UTC-6, sin horario de verano) = 22:42 UTC.
    private val ahora = Instant.parse("2026-12-04T22:42:00Z")

    @Test
    fun unaJornadaAbiertaDiceLaEntradaYCuantoLlevaSinSegundos() {
        val p = persona(1, AttendanceEstado.PRESENTE, entrada = "2026-12-04T20:12:00Z")
        val fila = AttendanceUx.filaEstado(p, ahora, esHoy = true)
        assertEquals("En jornada", fila.etiqueta)
        assertEquals(AttendanceUx.VERDE, fila.color)
        // 20:12 UTC = 14:12 en México; lleva 2 h 30 min.
        assertEquals("Entrada 14:12 · 2 h 30 min", fila.detalle)
    }

    @Test
    fun unaJornadaDeSemanasSeLlamaSinSalidaYNuncaEsUnCronometro() {
        // El caso del demo: «1428:08:59». Pasadas 24 h es un olvido de salida, no una jornada.
        val p = persona(1, AttendanceEstado.PRESENTE, entrada = "2026-10-06T20:12:00Z")
        val fila = AttendanceUx.filaEstado(p, ahora, esHoy = true)
        assertEquals("Sin salida desde el 6 oct", fila.etiqueta)
        assertEquals(AttendanceUx.AMBAR, fila.color)
        assertEquals("Entrada 14:12", fila.detalle)
        assertTrue(!fila.detalle.contains(Regex("""\d+:\d{2}:\d{2}""")))
    }

    @Test
    fun unaJornadaCerradaDiceElRangoYLaDuracionEn24Horas() {
        val p = persona(1, AttendanceEstado.COMPLETO, entrada = "2026-12-04T21:50:00Z", salida = "2026-12-05T01:10:00Z")
        val fila = AttendanceUx.filaEstado(p, ahora, esHoy = true)
        assertEquals("Completó", fila.etiqueta)
        // 15:50 → 19:10 en México: nunca «3:50 p. m.».
        assertEquals("15:50 – 19:10 · 3 h 20 min", fila.detalle)
        assertTrue(!fila.detalle.contains("p. m."))
    }

    @Test
    fun sinChecadaDiceQueNoHayEntradaSegunElDia() {
        val p = persona(1, AttendanceEstado.AUSENTE)
        assertEquals("Aún sin entrada hoy", AttendanceUx.filaEstado(p, ahora, esHoy = true).detalle)
        assertEquals("No registró entrada", AttendanceUx.filaEstado(p, ahora, esHoy = false).detalle)
        assertEquals("Sin checada", AttendanceUx.filaEstado(p, ahora, esHoy = true).etiqueta)
    }

    @Test
    fun trabajandoSinEntradaEsLaUnicaAusenciaEnRojo() {
        val p = persona(1, AttendanceEstado.AUSENTE).copy(trabajandoSinEntrada = true)
        val fila = AttendanceUx.filaEstado(p, ahora, esHoy = true)
        assertEquals("Trabajando sin entrada", fila.etiqueta)
        assertEquals(AttendanceUx.ROJO, fila.color)
    }

    @Test
    fun laFaltaJustificadaDiceElMotivo() {
        val p = persona(1, AttendanceEstado.JUSTIFICADA)
            .copy(justificacion = AttendanceJustificacionDto(motivo = " Incapacidad del IMSS "))
        assertEquals("Incapacidad del IMSS", AttendanceUx.filaEstado(p, ahora, esHoy = false).detalle)
        assertEquals("Con justificación", AttendanceUx.filaEstado(persona(2, AttendanceEstado.JUSTIFICADA), ahora, false).detalle)
    }

    // ── Mi jornada ──────────────────────────────────────────────────────────

    @Test
    fun miJornadaDiceLoQueSigueSegunElEstado() {
        val inicio = Instant.parse("2026-12-04T20:12:00Z")
        assertEquals(
            "Entrada 14:12 · 2 h 30 min",
            AttendanceUx.detalleMiJornada(abierta = true, inicio = inicio, fin = null, ahora = ahora, esHoy = true),
        )
        assertEquals(
            "14:12 – 17:00 · 2 h 48 min",
            AttendanceUx.detalleMiJornada(
                abierta = false,
                inicio = inicio,
                fin = Instant.parse("2026-12-04T23:00:00Z"),
                ahora = ahora,
                esHoy = true,
            ),
        )
        assertEquals(
            "Se toma una foto y tu ubicación.",
            AttendanceUx.detalleMiJornada(false, null, null, ahora, esHoy = true),
        )
        assertEquals(
            "Solo se puede registrar el día de hoy.",
            AttendanceUx.detalleMiJornada(false, null, null, ahora, esHoy = false),
        )
    }

    @Test
    fun miJornadaOlvidadaDiceDesdeCuandoSinSalida() {
        val inicio = Instant.parse("2026-12-02T20:12:00Z")
        assertEquals(
            "Sin salida desde el 2 dic",
            AttendanceUx.detalleMiJornada(abierta = true, inicio = inicio, fin = null, ahora = ahora, esHoy = true),
        )
    }

    // ── Trayectoria: nada de coordenadas crudas ─────────────────────────────

    @Test
    fun laUbicacionDelEquipoDiceCuandoSeActualizoYEnQueVa() {
        assertEquals(
            "Actualizada 16:40",
            AttendanceUx.ubicacionEtiqueta("2026-12-04T22:40:00Z", ahora, null),
        )
        assertEquals(
            "Actualizada 16:40 · Instalación de cámaras",
            AttendanceUx.ubicacionEtiqueta("2026-12-04T22:40:00Z", ahora, " Instalación de cámaras "),
        )
        assertEquals(
            "Actualizada el 3 dic, 09:05",
            AttendanceUx.ubicacionEtiqueta("2026-12-03T15:05:00Z", ahora, null),
        )
        assertEquals("Sin hora de actualización", AttendanceUx.ubicacionEtiqueta(null, ahora, null))
        assertTrue(!AttendanceUx.ubicacionEtiqueta("2026-12-04T22:40:00Z", ahora, null).contains("19."))
    }

    // ── Jornadas abiertas de más de 24 h: no son «En jornada» ───────────────

    @Test
    fun unaJornadaVencidaNoCuentaComoEnJornadaNiEnLaTiraNiEnLaPastilla() {
        val personas = listOf(
            persona(1, AttendanceEstado.PRESENTE, entrada = "2026-12-04T20:12:00Z"),
            persona(2, AttendanceEstado.PRESENTE, entrada = "2026-10-05T16:42:00Z"),
            persona(3, AttendanceEstado.COMPLETO, entrada = "2026-12-04T15:00:00Z", salida = "2026-12-04T20:00:00Z"),
        )
        val celda = AttendanceUx.metricas(personas, ahora).first { it.clave == AttendanceUx.METRICA_EN_JORNADA }
        assertEquals("1", celda.valor)
        assertEquals("registraron entrada\n1 sin salida", celda.pista)
        val pastilla = AttendanceUx.filtros(personas, ahora).first { it.estado == AttendanceEstado.PRESENTE }
        assertEquals(1, pastilla.conteo)
        // La lista cuenta lo mismo que la pastilla.
        assertEquals(1, personas.count { AttendanceUx.coincide(it, AttendanceEstado.PRESENTE, ahora) })
        assertEquals(3, personas.count { AttendanceUx.coincide(it, null, ahora) })
        assertTrue(AttendanceUx.jornadaVencida(personas[1], ahora))
        assertTrue(!AttendanceUx.jornadaVencida(personas[0], ahora))
    }
}
