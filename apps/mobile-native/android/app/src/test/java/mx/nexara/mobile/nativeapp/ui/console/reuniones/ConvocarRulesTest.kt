package mx.nexara.mobile.nativeapp.ui.console.reuniones

import mx.nexara.mobile.nativeapp.data.api.ReunionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.DeQueEsDto
import mx.nexara.mobile.nativeapp.data.api.AsistenteDto
import java.time.DayOfWeek
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.ui.console.reuniones.ConvocarRules.Destino
import mx.nexara.mobile.nativeapp.ui.console.reuniones.ConvocarRules.Formulario
import mx.nexara.mobile.nativeapp.ui.console.reuniones.ConvocarRules.InvitadoEditable
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ConvocarRulesTest {
    private val valido = Formulario(tipo = "DIARIA", fecha = "2026-12-21")

    @Test
    fun `convocan los roles de direccion, coordinacion, RH, diseno y soporte`() {
        listOf("super_admin", "ceo", "arquitecto", "dir_operaciones", "dir_admin", "coord_admin", "coord_operaciones", "coord_ventas", "lider_diseno", "rh", "enc_soporte")
            .forEach { assertTrue("$it debe convocar", ConvocarRules.puedeConducir(it, null, null)) }
    }

    @Test
    fun `no convocan los roles de campo, ventas, clientes ni quien no tiene rol`() {
        listOf("vendedor", "ing_campo", "ing_soporte", "disenador", "administrativo", "contabilidad", "cliente")
            .forEach { assertFalse("$it no debe convocar", ConvocarRules.puedeConducir(it, null, null)) }
        assertFalse(ConvocarRules.puedeConducir(null, null, null))
    }

    @Test
    fun `el superadministrador siempre conduce y el rol de la organizacion tambien cuenta`() {
        assertTrue(ConvocarRules.puedeConducir("vendedor", null, null, esSuperAdmin = true))
        assertTrue(ConvocarRules.puedeConducir(null, "dir_admin", null))
    }

    @Test
    fun `hay cinco tipos de reunion y la sugerida depende del dia`() {
        assertEquals(listOf("DIARIA", "PLANEACION_SEMANAL", "REVISION_AVANCES", "CIERRE_SEMANAL", "EXTRAORDINARIA"), ConvocarRules.TIPOS.map { it.first })
        assertEquals("PLANEACION_SEMANAL", ConvocarRules.tipoSugerido(DayOfWeek.MONDAY))
        assertEquals("DIARIA", ConvocarRules.tipoSugerido(DayOfWeek.TUESDAY))
        assertEquals("REVISION_AVANCES", ConvocarRules.tipoSugerido(DayOfWeek.WEDNESDAY))
        assertEquals("DIARIA", ConvocarRules.tipoSugerido(DayOfWeek.THURSDAY))
        assertEquals("CIERRE_SEMANAL", ConvocarRules.tipoSugerido(DayOfWeek.FRIDAY))
        assertEquals("DIARIA", ConvocarRules.tipoSugerido(DayOfWeek.SUNDAY))
    }

    @Test
    fun `la hora va en 24 horas o se deja en blanco`() {
        listOf("10:00", "00:00", "23:59", "16:30", "", "  ").forEach { assertTrue("«$it»", ConvocarRules.horaValida(it)) }
        listOf("24:00", "9:30", "10:60", "1030", "10:0", "abc").forEach { assertFalse("«$it»", ConvocarRules.horaValida(it)) }
        assertTrue(ConvocarRules.horaValida(null))
        assertEquals("09:05", ConvocarRules.horaDe(9, 5))
        assertEquals("23:59", ConvocarRules.horaDe(99, 99))
    }

    @Test
    fun `abre en una hora que todavia no pasa`() {
        fun cuando(t: String) = ConvocarRules.cuandoPorOmision(java.time.LocalDateTime.parse(t)).let { "${it.first} ${it.second}" }
        assertEquals("2026-12-18 10:00", cuando("2026-12-18T09:00:00"))
        assertEquals("2026-12-18 10:00", cuando("2026-12-18T09:45:00"))
        assertEquals("2026-12-18 11:00", cuando("2026-12-18T09:46:00"))
        assertEquals("2026-12-18 14:00", cuando("2026-12-18T13:20:00"))
        assertEquals("2026-12-18 18:00", cuando("2026-12-18T17:45:00"))
        // Viernes por la noche: el lunes.
        assertEquals("2026-12-21 10:00", cuando("2026-12-18T17:50:00"))
        assertEquals("2026-12-21 10:00", cuando("2026-12-18T23:55:00"))
        val ahora = java.time.LocalDateTime.parse("2026-12-18T13:20:30")
        assertTrue(ConvocarRules.esDeHoraPasada("2026-12-18", "10:00", ahora))
        assertFalse(ConvocarRules.esDeHoraPasada("2026-12-18", "13:20", ahora))
        assertFalse(ConvocarRules.esDeHoraPasada("2026-12-19", "10:00", ahora))
        assertFalse(ConvocarRules.esDeHoraPasada("2026-12-18", "", ahora))
    }

    @Test
    fun `la fecha debe existir y se avisa de un dia que ya paso`() {
        assertTrue(ConvocarRules.fechaValida("2026-12-20"))
        assertTrue(ConvocarRules.fechaValida(" 2026-02-28 "))
        listOf("", "  ", "2026-13-01", "2026-02-30", "20/12/2026", "mañana").forEach { assertFalse("«$it»", ConvocarRules.fechaValida(it)) }
        assertFalse(ConvocarRules.fechaValida(null))
        val hoy = LocalDate.of(2026, 12, 20)
        assertTrue(ConvocarRules.esDeDiaPasado("2026-12-19", hoy))
        assertFalse(ConvocarRules.esDeDiaPasado("2026-12-20", hoy))
        assertFalse(ConvocarRules.esDeDiaPasado("basura", hoy))
    }

    @Test
    fun `de que es pide elegir cual solo cuando no es interna`() {
        assertTrue(ConvocarRules.deQueEsCompleto(Destino.INTERNA, null))
        assertFalse(ConvocarRules.deQueEsCompleto(Destino.PROYECTO, null))
        assertFalse(ConvocarRules.deQueEsCompleto(Destino.SERVICIO, 0))
        assertTrue(ConvocarRules.deQueEsCompleto(Destino.COMERCIAL, 12))
        val interna = ConvocarRules.pedirDeQueEs(Destino.INTERNA, 99)
        assertEquals("INTERNA", interna.destino)
        assertNull(interna.id)
        val proyecto = ConvocarRules.pedirDeQueEs(Destino.PROYECTO, 5)
        assertEquals("PROYECTO", proyecto.destino)
        assertEquals(5L, proyecto.id)
        assertEquals("Proyecto · IPADE", ConvocarRules.etiquetaProyecto("Proyecto", "IPADE"))
        assertEquals("Torre B", ConvocarRules.etiquetaProyecto(" Torre B ", null))
        assertEquals("Proyecto", ConvocarRules.etiquetaProyecto(null, " "))
    }

    @Test
    fun `un invitado necesita nombre y un correo con forma de correo`() {
        assertNotNull(ConvocarRules.errorDeInvitado(InvitadoEditable(correo = "a@b.com")))
        assertNotNull(ConvocarRules.errorDeInvitado(InvitadoEditable(nombre = "x".repeat(121))))
        assertTrue(ConvocarRules.errorDeInvitado(InvitadoEditable(nombre = "Ana", correo = "ana@")).orEmpty().contains("Ana"))
        assertNull(ConvocarRules.errorDeInvitado(InvitadoEditable(nombre = "Ana")))
        assertNull(ConvocarRules.errorDeInvitado(InvitadoEditable(nombre = "Ana", correo = " ana@empresa.mx ")))
    }

    @Test
    fun `los invitados que se mandan van limpios, sin vacios y sin repetidos`() {
        val l = listOf(
            InvitadoEditable("  Ana   Pérez ", "ACME", " Compras ", " ANA@ACME.MX "),
            InvitadoEditable(),
            InvitadoEditable("ana pérez", "acme", "", ""),
            InvitadoEditable("Ana Pérez", "Otra", "", ""),
            InvitadoEditable("Luis", "", "", ""),
        )
        val r = ConvocarRules.invitadosParaEnviar(l)
        assertEquals(listOf("Ana Pérez", "Ana Pérez", "Luis"), r.map { it.nombre })
        assertEquals("ana@acme.mx", r.first().correo)
        assertEquals("Compras", r.first().puesto)
        assertNull(r.last().empresa)
    }

    @Test
    fun `un formulario correcto no tiene errores`() {
        assertNull(ConvocarRules.primerError(valido))
        assertNull(ConvocarRules.primerError(valido.copy(tipo = "EXTRAORDINARIA", titulo = "", hora = "")))
    }

    @Test
    fun `el primer error sale con palabras sencillas`() {
        assertEquals("Elige el tipo de reunión.", ConvocarRules.primerError(valido.copy(tipo = "OTRA")))
        assertEquals("Elige el día de la reunión.", ConvocarRules.primerError(valido.copy(fecha = "")))
        assertTrue(ConvocarRules.primerError(valido.copy(hora = "25:00")).orEmpty().contains("24 horas"))
        assertEquals("El título es muy largo.", ConvocarRules.primerError(valido.copy(titulo = "t".repeat(201))))
        assertEquals("Elige de cuál proyecto es, o déjala interna.", ConvocarRules.primerError(valido.copy(destino = Destino.PROYECTO)))
        assertEquals("Elige de cuál cliente es, o déjala interna.", ConvocarRules.primerError(valido.copy(destino = Destino.SERVICIO)))
        assertNull(ConvocarRules.primerError(valido.copy(destino = Destino.PROYECTO, destinoId = 4)))
        assertNotNull(ConvocarRules.primerError(valido.copy(invitados = listOf(InvitadoEditable(correo = "x@y.com")))))
        assertNull(ConvocarRules.primerError(valido.copy(invitados = listOf(InvitadoEditable()))))
        assertEquals("Máximo 30 invitados de fuera.", ConvocarRules.primerError(valido.copy(invitados = List(31) { InvitadoEditable("N$it") })))
    }

    @Test
    fun `el cuerpo del POST deja en blanco lo que pone el servidor`() {
        val c = ConvocarRules.cuerpo(valido.copy(titulo = "  ", fecha = " 2026-12-21 ", hora = "", agenda = " ", asistentes = emptySet()))
        assertEquals("DIARIA", c.tipo)
        assertNull(c.titulo)
        assertEquals("2026-12-21", c.fecha)
        assertNull(c.horaInicio)
        assertNull(c.agenda)
        assertNull(c.asistentes)
        assertEquals("INTERNA", c.deQueEs?.destino)
        val lleno = ConvocarRules.cuerpo(valido.copy(titulo = " Revisión ", hora = "16:30", agenda = "Puntos", asistentes = setOf(3L, 5L), destino = Destino.SERVICIO, destinoId = 8))
        assertEquals("Revisión", lleno.titulo)
        assertEquals("16:30", lleno.horaInicio)
        assertEquals(listOf(3L, 5L), lleno.asistentes)
        assertEquals(8L, lleno.deQueEs?.id)
    }

    @Test
    fun `una videollamada necesita hora porque a esa hora les suena`() {
        assertEquals("Una videollamada necesita hora: a esa hora les suena.", ConvocarRules.primerError(valido.copy(video = true, hora = "")))
        assertNull(ConvocarRules.primerError(valido.copy(video = true, hora = "16:00")))
    }

    @Test
    fun `se avisa en su telefono salvo que se apague`() {
        assertEquals(true, ConvocarRules.cuerpo(valido).avisar)
        assertEquals(false, ConvocarRules.cuerpo(valido.copy(avisar = false)).avisar)
    }

    @Test
    fun `grabar la que esta pasando crea la reunion de hoy a esta hora con quienes estan`() {
        val c = ConvocarRules.paraGrabar(setOf(7L, 3L), java.time.LocalDateTime.of(2026, 12, 18, 9, 5, 42))
        assertEquals(ConvocarRules.tipoSugerido(java.time.DayOfWeek.FRIDAY), c.tipo)
        assertEquals("2026-12-18", c.fecha)
        assertEquals("09:05", c.horaInicio)
        assertEquals(listOf(7L, 3L), c.asistentes)
    }

    // ── Editar una que ya existe ──

    private val guardada = ReunionDetalleDto(
        id = 5,
        tipo = "REVISION_AVANCES",
        titulo = "Avance Biblioteca",
        fecha = "2026-12-18T00:00:00.000Z",
        horaInicio = "16:00",
        estado = "PROGRAMADA",
        agenda = "Puntos",
        videollamada = true,
        deQueEs = DeQueEsDto(destino = "PROYECTO", id = 9),
        asistentes = listOf(AsistenteDto(userId = 3, asistio = true), AsistenteDto(userId = 4, asistio = false)),
    )

    @Test
    fun `editar arranca con lo que tiene la reunion`() {
        val f = ConvocarRules.desde(guardada)
        assertEquals("Avance Biblioteca", f.titulo)
        assertEquals("2026-12-18", f.fecha)
        assertEquals("16:00", f.hora)
        assertEquals(Destino.PROYECTO, f.destino)
        assertEquals(9L, f.destinoId)
        assertEquals(setOf(3L, 4L), f.asistentes)
        assertTrue(f.video)
        assertEquals(Destino.INTERNA, ConvocarRules.desde(guardada.copy(deQueEs = null)).destino)
        assertEquals("", ConvocarRules.desde(guardada.copy(horaInicio = null)).hora)
    }

    @Test
    fun `al editar el titulo no puede quedar vacio`() {
        val f = ConvocarRules.desde(guardada)
        assertNull(ConvocarRules.primerError(f, editando = true))
        assertEquals("Ponle un título.", ConvocarRules.primerError(f.copy(titulo = "  "), editando = true))
    }

    @Test
    fun `al editar solo se avisa si esta por venir y lo vacio borra`() {
        val f = ConvocarRules.desde(guardada).copy(hora = "", agenda = "")
        val c = ConvocarRules.cambios(f, porVenir = true)
        assertEquals("Avance Biblioteca", c.titulo)
        assertEquals("", c.horaInicio)
        assertEquals("", c.agenda)
        assertEquals("PROYECTO", c.deQueEs?.destino)
        assertEquals(true, c.avisar)
        assertEquals(false, ConvocarRules.cambios(f, porVenir = false).avisar)
        assertEquals(false, ConvocarRules.cambios(f.copy(avisar = false), porVenir = true).avisar)
    }

    @Test
    fun `cambiar quienes van conserva quien ya estaba palomeado`() {
        val f = ConvocarRules.desde(guardada)
        assertNull(ConvocarRules.nuevaLista(guardada, f.asistentes, porVenir = true))
        assertEquals(mapOf(3L to true, 8L to false), ConvocarRules.nuevaLista(guardada, setOf(3L, 8L), porVenir = true))
        assertEquals(mapOf(3L to true, 8L to true), ConvocarRules.nuevaLista(guardada, setOf(3L, 8L), porVenir = false))
    }
}
