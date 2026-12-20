package mx.nexara.mobile.nativeapp.ui.console.reuniones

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
        assertEquals("Elige de un proyecto.", ConvocarRules.primerError(valido.copy(destino = Destino.PROYECTO)))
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
}
