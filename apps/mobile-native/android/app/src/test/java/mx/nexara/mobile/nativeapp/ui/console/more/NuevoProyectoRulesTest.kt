package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.console.more.NuevoProyectoRules.Borrador
import mx.nexara.mobile.nativeapp.ui.console.more.NuevoProyectoRules.Cliente
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Mismas expectativas que `NuevoProyectoTests.swift`. */
class NuevoProyectoRulesTest {
    private val r = NuevoProyectoRules
    private val ipade = Cliente(id = 3, nombre = "IPADE", servicioId = 40, razonSocial = "Instituto Panamericano S.A. de C.V.")
    private val completo = Borrador(
        cliente = ipade, titulo = "Renovación de cámaras Mixcoac", tipo = "INSTALACION_CCTV", inicio = "2027-01-04", fin = "2027-02-10", responsable = 7,
    )

    @Test
    fun `el nombre dice que se hace y no solo de quien es`() {
        assertTrue(r.nombreValido("Renovación de cámaras Mixcoac", "IPADE"))
        assertFalse(r.nombreValido("Proyecto de IPADE", "IPADE"))
        assertFalse(r.nombreValido("Instituto Panamericano S.A. de C.V.", "Instituto Panamericano"))
        assertFalse(r.nombreValido("Red IPADE", "IPADE"))
        assertEquals("Instalación de cámaras IPADE", r.nombreSugerido("INSTALACION_CCTV", "IPADE"))
        assertNull(r.nombreSugerido("", "IPADE"))
        r.TIPOS.forEach { (tipo, _) -> assertTrue(tipo, r.nombreValido(r.nombreSugerido(tipo, "IPADE").orEmpty(), "IPADE")) }
    }

    @Test
    fun `dice lo primero que falta`() {
        assertEquals("Elige el cliente.", r.falta(Borrador()))
        assertEquals("Elige el tipo de proyecto.", r.falta(completo.copy(tipo = "")))
        assertEquals("Pon cuándo termina.", r.falta(completo.copy(fin = "")))
        assertEquals("El fin no puede ser antes del inicio.", r.falta(completo.copy(fin = "2026-12-31")))
        assertEquals("Elige quién lo lleva.", r.falta(completo.copy(responsable = null)))
        assertEquals("Describe el trabajo o elige otro tipo.", r.falta(completo.copy(tipo = "OTRO", descripcion = " ")))
        assertNull(r.falta(completo))
    }

    @Test
    fun `manda solo lo escrito`() {
        assertEquals(
            mapOf(
                "title" to "Renovación de cámaras Mixcoac", "clientId" to 40L, "responsableId" to 7L, "projectType" to "INSTALACION_CCTV",
                "startDate" to "2027-01-04", "endDate" to "2027-02-10",
            ),
            r.cuerpo(completo, 40),
        )
        val conTodo = r.cuerpo(completo.copy(descripcion = " 12 cámaras ", sitios = "3", cotizacion = 9), 40)
        assertEquals("12 cámaras", conTodo["description"])
        assertEquals(3, conTodo["siteCount"])
        assertEquals(9L, conTodo["cotizacionId"])
        assertEquals(true, conTodo["importarAlcanceDeCotizacion"])
        assertFalse("siteCount" in r.cuerpo(completo.copy(sitios = "tres"), 40))
    }

    @Test
    fun `busca al cliente sin acentos y ofrece el alta solo si no esta`() {
        val lista = listOf(ipade, Cliente(id = 4, nombre = "Clínica Élite"))
        assertEquals(listOf(4L), r.filtrar(lista, "clinica elite").map { it.id })
        assertEquals(listOf(3L), r.filtrar(lista, "panamericano").map { it.id })
        assertNull(r.nombreDeAlta(lista, " clinica elite "))
        assertNull(r.nombreDeAlta(lista, "x"))
        assertEquals("JOI", r.nombreDeAlta(lista, " JOI "))
        assertTrue(r.esDelCliente(ipade, null, "Grupo IPADE"))
        assertFalse(r.esDelCliente(ipade, "JOI", null))
    }

    @Test
    fun `el alta rapida pide solo nombre y cliente`() {
        val cliente = NuevoProyectoRules.Cliente(7, "IPADE")
        assertEquals("Ponle nombre al proyecto.", NuevoProyectoRules.faltaRapido("  AB ", cliente))
        assertEquals("Elige el cliente.", NuevoProyectoRules.faltaRapido("Cámaras norte", null))
        assertEquals(null, NuevoProyectoRules.faltaRapido("Cámaras norte", cliente))
    }
}
