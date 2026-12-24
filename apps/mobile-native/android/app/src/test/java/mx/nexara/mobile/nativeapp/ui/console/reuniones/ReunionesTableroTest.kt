package mx.nexara.mobile.nativeapp.ui.console.reuniones

import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.AccesoTableroDto
import mx.nexara.mobile.nativeapp.data.api.AhoraReunionDto
import mx.nexara.mobile.nativeapp.data.api.CifrasReunionesDto
import mx.nexara.mobile.nativeapp.data.api.DeQueEsDto
import mx.nexara.mobile.nativeapp.data.api.FaltaEnReunionDto
import mx.nexara.mobile.nativeapp.data.api.LlamadaHistorialDto
import mx.nexara.mobile.nativeapp.data.api.PersonaBreveDto
import mx.nexara.mobile.nativeapp.data.api.PersonaHistorialDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDto
import mx.nexara.mobile.nativeapp.data.api.TableroReunionesDto
import mx.nexara.mobile.nativeapp.ui.console.reuniones.ReunionesTablero.FiltroLlamadas
import mx.nexara.mobile.nativeapp.ui.console.reuniones.ReunionesTablero.FiltroMinutas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Los mismos casos que la web (`lib/reuniones-tablero.spec.ts`): las dos pantallas tienen que decir lo mismo. */
class ReunionesTableroTest {
    private val hoy = "2026-12-16"

    private fun fila(
        id: Long = 1,
        titulo: String = "Arranque",
        fecha: String = hoy,
        hora: String? = null,
        estado: String = "REALIZADA",
        asistentes: Int = 6,
        medio: String? = "PERSONA",
        minuta: String? = null,
        duracionMin: Int? = null,
        enCurso: Boolean = false,
        deQueEs: DeQueEsDto? = null,
        convoco: String? = null,
        personas: List<String> = emptyList(),
    ) = ReunionDto(
        id = id, titulo = titulo, fecha = "${fecha}T00:00:00.000Z", horaInicio = hora, estado = estado, asistentes = asistentes, medio = medio,
        minuta = minuta, duracionMin = duracionMin, enCurso = enCurso, deQueEs = deQueEs, facilitador = convoco?.let { PersonaBreveDto(nombre = it) },
        personas = personas.map { PersonaBreveDto(nombre = it) },
    )

    private fun llamada(
        origen: String = "INTERNA",
        estado: String = "TERMINADA",
        contestada: Boolean = true,
        video: Boolean = false,
        duracionSeg: Int? = 360,
        cliente: String? = null,
        folio: String? = null,
        reunion: String? = null,
        minuta: String? = null,
        personas: List<PersonaHistorialDto> = emptyList(),
        yo: Boolean? = true,
        inicio: String = "${hoy}T18:00:00.000Z",
    ) = LlamadaHistorialDto(
        id = 1, origen = origen, estado = estado, video = video, inicio = inicio, contestadaAt = if (contestada) "${hoy}T18:00:05.000Z" else null,
        duracionSeg = duracionSeg, cliente = cliente, ticketFolio = folio, reunion = reunion, minuta = minuta, personas = personas, yo = yo,
    )

    // ── El día ──

    @Test fun `dice hoy, manana, ayer o el dia completo`() {
        assertEquals(
            listOf("Hoy", "Mañana", "Ayer", "Lunes 21 dic"),
            listOf(hoy, "2026-12-17", "2026-12-15", "2026-12-21").map { ReunionesTablero.rotuloDia(it, hoy) },
        )
        assertEquals("Miércoles 31 dic 2025", ReunionesTablero.rotuloDia("2025-12-31", hoy))
        assertEquals("vie 18 dic", ReunionesTablero.diaCorto("2026-12-18"))
    }

    @Test fun `una fecha rara no tumba la pantalla`() {
        assertEquals("Sin fecha", ReunionesTablero.rotuloDia("", hoy))
        assertEquals("", ReunionesTablero.diaCorto("x"))
    }

    @Test fun `junta por dia sin cambiar el orden`() {
        val g = ReunionesTablero.porDia(listOf(fila(1), fila(2), fila(3, fecha = "2026-12-17")), hoy) { ReunionesTablero.claveDia(it.fecha) }
        assertEquals(listOf("Hoy" to listOf(1L, 2L), "Mañana" to listOf(3L)), g.map { x -> x.titulo to x.filas.map { it.id } })
    }

    // ── La línea de cada renglón ──

    @Test fun `la que ya paso dice por donde, cuanto duro y cuantos`() {
        assertEquals("En persona · 34 min · 6 personas", ReunionesTablero.lineaDeFila(fila(duracionMin = 34), hoy))
        assertEquals(
            "En persona · 6 personas · Biblioteca",
            ReunionesTablero.lineaDeFila(fila(deQueEs = DeQueEsDto("PROYECTO", 2, "Biblioteca", "")), hoy),
        )
        assertEquals("En persona · 1 persona", ReunionesTablero.lineaDeFila(fila(asistentes = 1, deQueEs = DeQueEsDto("INTERNA")), hoy))
    }

    @Test fun `la videollamada de hoy avisa a quien le va a sonar`() {
        assertEquals(
            "Timbra a 6 personas en su app a las 9:00",
            ReunionesTablero.lineaDeFila(fila(estado = "PROGRAMADA", medio = "VIDEO", hora = "09:00"), hoy),
        )
        assertEquals(
            "Videollamada · 6 personas · la convocó Christian",
            ReunionesTablero.lineaDeFila(fila(estado = "PROGRAMADA", medio = "VIDEO", hora = "09:00", fecha = "2026-12-18", convoco = "Christian Pozo"), hoy),
        )
    }

    @Test fun `en curso cuenta a los que estan dentro`() {
        val ahora = AhoraReunionDto(llamadaId = 7, dentro = listOf(PersonaBreveDto(), PersonaBreveDto()))
        assertEquals("Videollamada · 2 dentro", ReunionesTablero.lineaDeFila(fila(medio = "VIDEO"), hoy, ahora))
        assertEquals("En persona · 6 personas", ReunionesTablero.lineaDeFila(fila(), hoy, AhoraReunionDto(grabando = true)))
    }

    @Test fun `con un servidor anterior no inventa por donde fue ni que no tiene minuta`() {
        val vieja = fila(medio = null)
        assertEquals("6 personas", ReunionesTablero.lineaDeFila(vieja, hoy))
        assertEquals("Realizada", ReunionesTablero.insigniaDeFila(vieja, hoy).texto)
    }

    // ── La insignia ──

    @Test fun `cancelada gana, luego lo que esta pasando, luego la minuta`() {
        fun t(r: ReunionDto) = ReunionesTablero.insigniaDeFila(r, hoy).texto
        assertEquals("Cancelada", t(fila(estado = "CANCELADA", minuta = "POR_APROBAR")))
        assertEquals("En curso", t(fila(enCurso = true, minuta = "GRABANDO")))
        assertEquals(ReunionesTablero.Insignia("Minuta por aprobar", NxTone.Warning), ReunionesTablero.insigniaDeFila(fila(minuta = "POR_APROBAR"), hoy))
        assertEquals("Minuta lista", t(fila(minuta = "A_MANO")))
        assertEquals("Sin minuta", t(fila()))
    }

    @Test fun `una programada que ya paso queda sin cerrar`() {
        assertEquals(
            listOf("Programada", "Mañana", "Programada", "Sin cerrar"),
            listOf(hoy, "2026-12-17", "2026-12-20", "2026-12-10").map { ReunionesTablero.insigniaDeFila(fila(estado = "PROGRAMADA", fecha = it), hoy).texto },
        )
    }

    // ── Minutas ──

    @Test fun `cada reunion cae en un solo filtro aparte de Todas`() {
        for (m in listOf("POR_APROBAR", "REPARTIENDO", "SIN_CONCLUIR", "ERROR", "ESCRIBIENDO", "GRABANDO", "APROBADA", "A_MANO", null)) {
            assertEquals("$m", 1, ReunionesTablero.FiltroMinutas.entries.count { it != ReunionesTablero.FiltroMinutas.TODAS && it.pasa(fila(minuta = m)) })
        }
    }

    @Test fun `busca sin acentos en el titulo, de que fue y quien estuvo`() {
        val filas = listOf(fila(1, titulo = "Revisión de obra"), fila(2, personas = listOf("Mónica García")))
        assertEquals(listOf(1L), ReunionesTablero.buscar(filas, "revision").map { it.id })
        assertEquals(listOf(2L), ReunionesTablero.buscar(filas, " MONICA ").map { it.id })
        assertEquals(2, ReunionesTablero.buscar(filas, "").size)
    }

    @Test fun `en Minutas van las que ya pasaron, no las que faltan de hoy`() {
        assertFalse(ReunionesTablero.yaPaso(fila(estado = "PROGRAMADA"), hoy))
        assertTrue(ReunionesTablero.yaPaso(fila(estado = "PROGRAMADA", minuta = "GRABANDO"), hoy))
        assertTrue(ReunionesTablero.yaPaso(fila(estado = "PROGRAMADA", fecha = "2026-12-15"), hoy))
        assertTrue(ReunionesTablero.yaPaso(fila(), hoy))
    }

    @Test fun `refrescar no tira las antiguas que ya se pidieron ni repite`() {
        val antes = listOf(fila(5, fecha = "2026-12-14"), fila(4, fecha = "2026-12-10"), fila(3, fecha = "2026-12-01"))
        val nuevas = listOf(fila(6, fecha = "2026-12-15"), fila(4, fecha = "2026-12-10", minuta = "APROBADA"))
        val r = ReunionesTablero.juntarMinutas(antes, nuevas)
        // La 5 ya no viene en el rango nuevo: se borró o cambió de día. La 3 es más vieja que lo que llegó.
        assertEquals(listOf(6L, 4L, 3L), r.map { it.id })
        assertEquals("APROBADA", r[1].minuta)
    }

    // ── Ahora ──

    @Test fun `ahora dice si suena, si se graba o cuanto lleva`() {
        val base = AhoraReunionDto(llamadaId = 7, desde = "2026-12-16T18:00:00Z")
        val t = Instant.parse("2026-12-16T18:12:40Z")
        assertEquals("En curso · 12 min", ReunionesTablero.insigniaAhora(base, t).texto)
        assertEquals("Sonando", ReunionesTablero.insigniaAhora(base.copy(sonando = true, desde = null), t).texto)
        assertEquals("Grabando · 12 min", ReunionesTablero.insigniaAhora(base.copy(llamadaId = null, grabando = true), t).texto)
        assertEquals("En curso · 0 min", ReunionesTablero.insigniaAhora(base.copy(desde = "2026-12-16T19:00:00Z"), t).texto)
    }

    @Test fun `ahora dice quien falta por su nombre`() {
        fun a(vararg faltan: String) = AhoraReunionDto(
            llamadaId = 7, dentro = listOf(PersonaBreveDto(), PersonaBreveDto()), faltan = faltan.mapIndexed { i, n -> FaltaEnReunionDto(i.toLong(), n) },
        )
        assertEquals("2 dentro", ReunionesTablero.quienesAhora(a()))
        assertEquals("2 dentro · Karen no ha entrado", ReunionesTablero.quienesAhora(a("Karen Elizalde")))
        assertEquals("2 dentro · Karen y David no han entrado", ReunionesTablero.quienesAhora(a("Karen Elizalde", "David M")))
        assertEquals("2 dentro · faltan 3", ReunionesTablero.quienesAhora(a("Karen Elizalde", "David M", "Luis A")))
        assertEquals("1 persona", ReunionesTablero.quienesAhora(AhoraReunionDto(grabando = true, dentro = listOf(PersonaBreveDto()))))
    }

    @Test fun `el boton de timbrar cambia si ya esta sonando o si falta uno solo`() {
        assertEquals("Timbrarle otra vez", ReunionesTablero.textoTimbrar(FaltaEnReunionDto(1, "Karen Elizalde"), 1))
        assertEquals("Timbrar a Karen", ReunionesTablero.textoTimbrar(FaltaEnReunionDto(1, "Karen Elizalde"), 2))
        assertEquals("Sonando a Karen", ReunionesTablero.textoTimbrar(FaltaEnReunionDto(1, "Karen Elizalde", sonando = true), 1))
    }

    @Test fun `la linea de ahora dice hora, por donde y quien convoco`() {
        assertEquals(
            "9:00 · videollamada · la convocó Christian",
            ReunionesTablero.lineaAhora(AhoraReunionDto(horaInicio = "09:00", medio = "VIDEO", convoco = "Christian Pozo")),
        )
        assertEquals("en persona", ReunionesTablero.lineaAhora(AhoraReunionDto(medio = "PERSONA")))
    }

    // ── Llamadas ──

    @Test fun `el dia y la hora de una llamada son los de Mexico`() {
        assertEquals(hoy, ReunionesTablero.diaDeLlamada("2026-12-17T04:30:00.000Z"))
        assertEquals("22:30", ReunionesTablero.horaDeLlamada("2026-12-17T04:30:00.000Z"))
        assertEquals("0:05", ReunionesTablero.horaDeLlamada("2026-12-17T06:05:00.000Z"))
    }

    @Test fun `dice cuanto duro`() {
        assertEquals(listOf("40 s", "6 min", "1 h", "1 h 5 min", null), listOf(40, 360, 3600, 3900, null).map { ReunionesTablero.duracionDe(it) })
    }

    @Test fun `lleva el nombre del cliente, de la reunion o de los demas`() {
        fun p(id: Long, n: String) = PersonaHistorialDto(userId = id, nombre = n, rol = "PARTICIPANTE", estado = "SALIO")
        assertEquals("Llamada de Biblioteca", ReunionesTablero.tituloDeLlamada(llamada(origen = "CLIENTE", cliente = "Biblioteca"), 1))
        assertEquals("Cierre", ReunionesTablero.tituloDeLlamada(llamada(origen = "REUNION", reunion = "Cierre"), 1))
        assertEquals("David Morales", ReunionesTablero.tituloDeLlamada(llamada(personas = listOf(p(1, "Yo Mismo"), p(2, "David Morales"))), 1))
        assertEquals(
            "David, Karen y 2 más",
            ReunionesTablero.tituloDeLlamada(llamada(personas = listOf(p(2, "David Morales"), p(3, "Karen Elizalde"), p(4, "Joan S"), p(5, "Iván C"))), 1),
        )
        assertEquals("Llamada", ReunionesTablero.tituloDeLlamada(llamada(), 1))
    }

    @Test fun `la de un cliente dice quien la tomo`() {
        val carolina = PersonaHistorialDto(userId = 3, nombre = "Carolina Juárez", rol = "PARTICIPANTE", estado = "SALIO")
        assertEquals(
            "Contestó NEXARA · la tomó Carolina · 6 min · TK-1",
            ReunionesTablero.lineaDeLlamada(llamada(origen = "CLIENTE", folio = "TK-1", personas = listOf(carolina))),
        )
        assertEquals("Videollamada · 6 min", ReunionesTablero.lineaDeLlamada(llamada(video = true)))
    }

    @Test fun `sin contestar no es lo mismo que perder a un cliente`() {
        assertEquals(ReunionesTablero.Insignia("Sin contestar", NxTone.Warning), ReunionesTablero.insigniaDeLlamada(llamada(contestada = false)))
        assertEquals(ReunionesTablero.Insignia("Perdida", NxTone.Danger), ReunionesTablero.insigniaDeLlamada(llamada(contestada = false, origen = "CLIENTE")))
        assertEquals("Minuta por aprobar", ReunionesTablero.insigniaDeLlamada(llamada(minuta = "POR_APROBAR")).texto)
        assertEquals("Sonando", ReunionesTablero.insigniaDeLlamada(llamada(estado = "SONANDO", contestada = false)).texto)
        assertEquals("En curso", ReunionesTablero.insigniaDeLlamada(llamada(estado = "EN_CURSO")).texto)
    }

    @Test fun `una que esta sonando no cuenta como sin contestar`() {
        val f = ReunionesTablero.FiltroLlamadas.SIN_CONTESTAR
        assertTrue(f.pasa(llamada(contestada = false)))
        assertFalse(f.pasa(llamada(contestada = false, estado = "SONANDO")))
        assertTrue(ReunionesTablero.FiltroLlamadas.CLIENTES.pasa(llamada(origen = "CLIENTE")))
        assertTrue(ReunionesTablero.FiltroLlamadas.EQUIPO.pasa(llamada(origen = "REUNION")))
    }

    @Test fun `solo se regresa una llamada entre el equipo en la que estuve`() {
        val gente = listOf(PersonaHistorialDto(userId = 1, nombre = "Yo", rol = "PARTICIPANTE"), PersonaHistorialDto(userId = 2, nombre = "David", rol = "PARTICIPANTE"))
        assertEquals(listOf(2L), ReunionesTablero.aQuienRegresar(llamada(personas = gente), 1))
        assertEquals(emptyList<Long>(), ReunionesTablero.aQuienRegresar(llamada(personas = gente, yo = false), 1))
        assertEquals(emptyList<Long>(), ReunionesTablero.aQuienRegresar(llamada(personas = gente, origen = "CLIENTE"), 1))
        assertEquals(emptyList<Long>(), ReunionesTablero.aQuienRegresar(llamada(personas = gente, estado = "EN_CURSO"), 1))
    }

    @Test fun `el estado de cada quien en una llamada`() {
        assertEquals("No contestó", ReunionesTablero.estadoEnLlamada("NO_CONTESTO").texto)
        assertEquals("Estuvo", ReunionesTablero.estadoEnLlamada("SALIO").texto)
        assertEquals("", ReunionesTablero.estadoEnLlamada("ALGO_NUEVO").texto)
    }

    // ── Un servidor anterior al tablero ──

    @Test fun `sin tablero en el servidor la agenda sale de la lista de reuniones`() {
        val t = ReunionesTablero.deRespaldo(
            listOf(
                fila(1, fecha = "2026-12-20", estado = "PROGRAMADA"),
                fila(2, estado = "PROGRAMADA", hora = "16:00"),
                fila(3, estado = "PROGRAMADA", hora = "09:00"),
                fila(4, fecha = "2026-12-10"),
                fila(5, estado = "CANCELADA"),
            ),
            acuerdosAbiertos = 3,
            hoy = hoy,
            convoca = true,
        )
        assertEquals(listOf(3L, 2L, 5L, 1L), t.agenda?.map { it.id })
        assertEquals(2, t.cifras?.reunionesHoy)
        assertEquals(3, t.cifras?.acuerdosAbiertos)
        assertEquals(true, t.acceso?.convocar)
        assertEquals(hoy, t.hoy)
        assertTrue(t.ahora.orEmpty().isEmpty())
    }

    @Test fun `las minutas por aprobar de otros dias se avisan aparte`() {
        val agenda = listOf(fila(minuta = "POR_APROBAR"), fila(minuta = "APROBADA"))
        assertEquals("2 minutas de otros días están por aprobar.", ReunionesTablero.avisoDeOtrosDias(3, agenda))
        assertEquals("1 minuta de otro día está por aprobar.", ReunionesTablero.avisoDeOtrosDias(2, agenda))
        assertNull(ReunionesTablero.avisoDeOtrosDias(1, agenda))
        assertNull(ReunionesTablero.avisoDeOtrosDias(null, agenda))
    }

    @Test fun `mientras algo pasa se mira seguido`() {
        assertTrue(ReunionesTablero.seMueve(listOf(AhoraReunionDto()), emptyList()))
        assertTrue(ReunionesTablero.seMueve(emptyList(), listOf(fila(minuta = "ESCRIBIENDO"))))
        assertFalse(ReunionesTablero.seMueve(emptyList(), listOf(fila(minuta = "APROBADA"))))
    }

    // ── Las cifras de arriba ──

    @Test fun `las cifras dicen lo del dia y cada una lleva a su lista`() {
        val t = TableroReunionesDto(
            acceso = AccesoTableroDto(convocar = true),
            cifras = CifrasReunionesDto(reunionesHoy = 1, llamadasAtendidasHoy = 4, minutasPorAprobar = 2, acuerdosAbiertos = 1),
        )
        assertEquals(
            listOf("agenda: 1 reunión hoy", "llamadas: 4 llamadas atendidas", "por-aprobar: 2 minutas por aprobar", "acuerdos: 1 acuerdo abierto"),
            ReunionesTablero.cifras(t).map { "${it.clave}: ${it.valor} ${it.etiqueta}" },
        )
    }

    @Test fun `quien no convoca no ve minutas por aprobar`() {
        val t = TableroReunionesDto(acceso = AccesoTableroDto(convocar = false), cifras = CifrasReunionesDto(minutasPorAprobar = 3))
        assertFalse(ReunionesTablero.cifras(t).any { it.clave == "por-aprobar" })
        assertTrue(ReunionesTablero.cifras(null).isEmpty())
    }

    // ── Filtros y paginas ──

    @Test fun `un filtro sin nada no se enseña, salvo todas y el elegido`() {
        val filas = listOf(fila(minuta = "APROBADA"), fila(minuta = "POR_APROBAR"), fila(minuta = "APROBADA"))
        assertEquals(
            listOf(FiltroMinutas.TODAS to 3, FiltroMinutas.POR_APROBAR to 1, FiltroMinutas.LISTAS to 2),
            ReunionesTablero.filtrosDeMinutas(filas, FiltroMinutas.TODAS),
        )
        assertTrue(ReunionesTablero.filtrosDeMinutas(filas, FiltroMinutas.SIN_MINUTA).contains(FiltroMinutas.SIN_MINUTA to 0))
        val llamadas = listOf(LlamadaHistorialDto(id = 1, origen = "INTERNA", estado = "TERMINADA"))
        assertEquals(
            listOf(FiltroLlamadas.TODAS to 1, FiltroLlamadas.SIN_CONTESTAR to 1, FiltroLlamadas.EQUIPO to 1),
            ReunionesTablero.filtrosDeLlamadas(llamadas, FiltroLlamadas.TODAS),
        )
    }

    @Test fun `refrescar las llamadas no tira las antiguas que ya se pidieron`() {
        fun ll(id: Long, estado: String = "TERMINADA") = LlamadaHistorialDto(id = id, estado = estado)
        val juntas = ReunionesTablero.juntarLlamadas(listOf(ll(9, "EN_CURSO"), ll(8), ll(5), ll(4)), listOf(ll(10), ll(9), ll(8)))
        assertEquals(listOf(10L, 9L, 8L, 5L, 4L), juntas.map { it.id })
        assertEquals("TERMINADA", juntas[1].estado)
        assertTrue(ReunionesTablero.juntarLlamadas(listOf(ll(3)), emptyList()).isEmpty())
    }

    // ── Una llamada de cerca ──

    @Test fun `de una llamada se dice de quien es, cuando y si fue con video`() {
        val cliente = LlamadaHistorialDto(origen = "CLIENTE", carril = "SOPORTE", video = false, inicio = "2026-12-16T15:05:00Z", duracionSeg = 360)
        assertEquals("Cliente · Soporte", ReunionesTablero.deQueLlamada(cliente))
        assertEquals("Hoy 9:05 · solo voz · 6 min", ReunionesTablero.lineaCompletaDeLlamada(cliente, hoy))
        assertEquals("Cliente", ReunionesTablero.deQueLlamada(cliente.copy(carril = null)))
        assertEquals("Videollamada de una reunión", ReunionesTablero.deQueLlamada(LlamadaHistorialDto(origen = "REUNION")))
        assertEquals("Entre el equipo", ReunionesTablero.deQueLlamada(LlamadaHistorialDto(origen = "INTERNA")))
        assertEquals("Ayer 9:05 · con video", ReunionesTablero.lineaCompletaDeLlamada(cliente.copy(inicio = "2026-12-15T15:05:00Z", video = true, duracionSeg = null), hoy))
    }
}
