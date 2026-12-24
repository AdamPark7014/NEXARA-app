package mx.nexara.mobile.nativeapp.ui.console.usuarios

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class FichaLaboralRulesTest {
    private val r = FichaLaboralRules

    @Test
    fun `manda solo lo que cambio y vacio borra`() {
        val antes = r.iniciales(mapOf("rfc" to "XAXX010101000", "telefono" to "222 000 0000", "fechaNacimiento" to "1990-05-02T00:00:00.000Z"))
        assertEquals("1990-05-02", antes["fechaNacimiento"])
        assertEquals(mapOf("telefono" to "", "ciudad" to "Puebla"), r.cambios(antes, antes + mapOf("rfc" to " XAXX010101000 ", "telefono" to "", "ciudad" to "Puebla")))
        assertEquals(emptyMap<String, String>(), r.cambios(antes, antes))
    }

    @Test
    fun `dice que falta en cada cambio`() {
        assertEquals("Escribe el sueldo semanal", r.faltaCambio(r.SUELDO, "abc"))
        assertEquals("Escribe el sueldo semanal", r.faltaCambio(r.SUELDO, "0"))
        assertNull(r.faltaCambio(r.SUELDO, "$2,500"))
        assertEquals("2500.50", r.valorDeCambio(r.SUELDO, "$2,500.50"))
        assertEquals("Escribe el puesto nuevo", r.faltaCambio(r.PUESTO, "a"))
        assertEquals("Elige a su jefe", r.faltaCambio(r.JEFE, ""))
    }

    @Test
    fun `resume el cambio con lo que habia y lo nuevo`() {
        assertEquals("Sueldo semanal: de $1,000.00 a $2,500.00", r.resumen(r.SUELDO, mapOf("sueldoAnterior" to 1000.0, "sueldoNuevo" to 2500.0)))
        assertEquals("Sueldo semanal: $2,500.00", r.resumen(r.SUELDO, mapOf("sueldoAnterior" to null, "sueldoNuevo" to 2500.0)))
        assertEquals("Puesto: de Técnico a Supervisor", r.resumen(r.PUESTO, mapOf("puestoAnterior" to "Técnico", "puestoNuevo" to "Supervisor")))
    }

    @Test
    fun `la historia se lee en espanol`() {
        assertEquals("Se quitó: INE", r.evento("DOCUMENTO", mapOf("tipo" to "INE", "quitado" to true)))
        assertEquals("Se agregó: Constancia de situación fiscal", r.evento("DOCUMENTO", mapOf("tipo" to "csf")))
        assertEquals("Se pidió cambiar sueldo semanal", r.evento("OTRO", mapOf("tipo" to r.SUELDO, "estado" to "PENDIENTE")))
        assertEquals("Se canceló el cambio de puesto", r.evento("OTRO", mapOf("tipo" to r.PUESTO, "estado" to "CANCELADA")))
        assertEquals("Puesto: cambió", r.evento(r.PUESTO, null))
        assertEquals("Otro movimiento", r.evento("OTRO", null))
    }

    @Test
    fun `lo que falta se dice y el domicilio va junto`() {
        val filas = r.renglones(mapOf("sueldoSemanal" to "4100", "ciudad" to "Puebla", "colonia" to "Centro", "clabe" to "012650000000000000", "banco" to "BBVA")).toMap()
        assertEquals("$4,100.00", filas["Sueldo semanal"])
        assertEquals("Centro, Puebla", filas["Domicilio"])
        assertEquals("012650000000000000 · BBVA", filas["CLABE para la nómina"])
        assertEquals("Sin registrar", filas["RFC"])
    }
}
