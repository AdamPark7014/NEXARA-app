package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.SalesClientDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Adam, 18-12-2026: el buscador de cliente de «Asignar actividad» no enseñaba nada hasta escribir dos letras. */
class BuscadorClientesRulesTest {
    private val clientes = listOf(
        SalesClientDto(id = 1, name = "Restaurante Ánimas", sectors = listOf(mapOf("sector" to "COMERCIAL"))),
        SalesClientDto(id = 2, name = "Plaza Sur", legalName = "Inmobiliaria del Sur", sectors = listOf(mapOf("sector" to "PROYECTO"), mapOf("sector" to "CORPORATIVO"))),
        SalesClientDto(id = 3, name = "Viejo", status = "Inactivo"),
    )

    @Test
    fun sinEscribirSalenLosRecientesYConTextoFiltraSinAcentos() {
        assertEquals(listOf(1L, 2L), BuscadorClientesRules.opciones(clientes, "").map { it.id })
        assertEquals(listOf(1L), BuscadorClientesRules.opciones(clientes, "animas").map { it.id })
        assertEquals(listOf(2L), BuscadorClientesRules.opciones(clientes, "inmobiliaria").map { it.id })
    }

    @Test
    fun cadaUnoConSuEtiquetaYElVacioDiceQuePasa() {
        assertEquals("Comercial", BuscadorClientesRules.etiqueta(clientes[0]))
        assertEquals("Proyecto · Servicio", BuscadorClientesRules.etiqueta(clientes[1]))
        assertNull(BuscadorClientesRules.vacio(clientes, ""))
        assertEquals("Ningún cliente coincide con «zzz».", BuscadorClientesRules.vacio(clientes, "zzz"))
        assertEquals("No se pudieron cargar los clientes. Revisa la señal y vuelve a abrir.", BuscadorClientesRules.vacio(emptyList(), ""))
    }
}
