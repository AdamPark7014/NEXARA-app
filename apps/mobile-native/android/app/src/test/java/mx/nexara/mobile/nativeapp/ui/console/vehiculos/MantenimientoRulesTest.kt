package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import mx.nexara.mobile.nativeapp.data.api.ConceptoDeProgramaDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class MantenimientoRulesTest {
    private val programa = listOf(ConceptoDeProgramaDto(3, "Aceite y filtro"), ConceptoDeProgramaDto(5, "Frenos"))

    @Test
    fun `lo escrito manda sobre lo marcado`() {
        assertEquals("Aceite y filtro, Frenos", MantenimientoRules.concepto("  ", programa, setOf(5, 3)))
        assertEquals("Llantas", MantenimientoRules.concepto(" Llantas ", programa, setOf(3)))
        assertEquals("", MantenimientoRules.concepto("", programa, emptySet()))
    }

    @Test
    fun `un servicio pide que se le hizo, la fecha y un kilometraje legible`() {
        assertEquals("Marca qué se le hizo o escríbelo.", MantenimientoRules.faltaServicio("", "2026-12-24", ""))
        assertEquals("Elige la fecha.", MantenimientoRules.faltaServicio("Frenos", "", ""))
        assertEquals("Escribe el kilometraje solo con números.", MantenimientoRules.faltaServicio("Frenos", "2026-12-24", "48 mil"))
        assertNull(MantenimientoRules.faltaServicio("Frenos", "2026-12-24", "48,210"))
        assertNull(MantenimientoRules.faltaServicio("Frenos", "2026-12-24", ""))
    }

    @Test
    fun `lo vacio no viaja`() {
        assertEquals(
            mapOf("fecha" to "2026-12-24", "concepto" to "Frenos", "odometro" to "48210", "planIds" to "3,5"),
            MantenimientoRules.camposDeServicio("2026-12-24", "Frenos", "48,210", null, "  ", setOf(5, 3)),
        )
        assertEquals(
            mapOf("fecha" to "2026-12-24", "concepto" to "Frenos", "costo" to "1800.5", "proveedor" to "Taller Norte"),
            MantenimientoRules.camposDeServicio("2026-12-24", "Frenos", "", "1800.5", " Taller Norte ", emptySet()),
        )
    }

    @Test
    fun `un papel pide archivo y otro dice cual es`() {
        assertEquals("Agrega la foto o el PDF.", MantenimientoRules.faltaPapel("POLIZA", "", false))
        assertEquals("Escribe qué documento es.", MantenimientoRules.faltaPapel("OTRO", " ", true))
        assertNull(MantenimientoRules.faltaPapel("OTRO", "Factura", true))
        assertEquals(mapOf("tipo" to "POLIZA", "nombre" to "Póliza de seguro"), MantenimientoRules.camposDePapel("POLIZA", "x", ""))
        assertEquals(
            mapOf("tipo" to "OTRO", "nombre" to "Factura", "venceEl" to "2027-01-31"),
            MantenimientoRules.camposDePapel("OTRO", " Factura ", "2027-01-31"),
        )
    }

    @Test
    fun `el vencimiento se lee completo`() {
        assertEquals("Sin vencimiento", MantenimientoRules.vencimiento("SIN_FECHA", ""))
        assertEquals("Venció el 3 dic", MantenimientoRules.vencimiento("VENCIDO", "3 dic"))
        assertEquals("Vence el 30 dic", MantenimientoRules.vencimiento("PRONTO", "30 dic"))
        assertEquals("Verificación", MantenimientoRules.nombreDePapel("VERIFICACION", " "))
        assertEquals("Manual del propietario", MantenimientoRules.nombreDePapel("MANUAL", null))
    }

    @Test
    fun `una unidad siempre lleva nombre`() {
        assertEquals("Escribe el nombre.", MantenimientoRules.faltaDato(" ", "ABC"))
        assertEquals("Las placas llevan hasta 20 letras.", MantenimientoRules.faltaDato("Ranger", "A".repeat(21)))
        assertNull(MantenimientoRules.faltaDato("Ranger", ""))
    }
}
