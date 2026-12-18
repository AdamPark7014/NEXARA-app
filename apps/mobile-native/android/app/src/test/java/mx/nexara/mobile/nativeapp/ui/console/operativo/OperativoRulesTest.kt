package mx.nexara.mobile.nativeapp.ui.console.operativo

import mx.nexara.mobile.nativeapp.data.api.ClienteFinalFilaDto
import mx.nexara.mobile.nativeapp.data.api.OperativoActividadDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class OperativoRulesTest {
    @Test
    fun fechasIdaYVuelta() {
        assertEquals(0L, OperativoRules.diaDe("1970-01-01"))
        assertEquals("2026-12-14", OperativoRules.deDia(OperativoRules.diaDe("2026-12-14")!!))
        assertEquals("2027-01-01", OperativoRules.deDia(OperativoRules.diaDe("2026-12-31")!! + 1))
        assertEquals("2028-02-29", OperativoRules.deDia(OperativoRules.diaDe("2028-02-28")!! + 1))
        assertNull(OperativoRules.diaDe("ayer"))
    }

    @Test
    fun entregaContraHoy() {
        val hoy = "2026-12-14"
        assertEquals("Venció hace 2 días" to NxTone.Danger, OperativoRules.entrega("2026-12-12T18:00:00.000Z", hoy))
        assertEquals("Venció ayer" to NxTone.Danger, OperativoRules.entrega("2026-12-13", hoy))
        assertEquals("Para hoy" to NxTone.Warning, OperativoRules.entrega("2026-12-14", hoy))
        assertEquals("Para mañana" to NxTone.Neutral, OperativoRules.entrega("2026-12-15", hoy))
        assertEquals("Para el 2 ene" to NxTone.Neutral, OperativoRules.entrega("2027-01-02", hoy))
        assertNull(OperativoRules.entrega(null, hoy))
    }

    @Test
    fun vencidoPrimeroYSinFechaAlFinal() {
        val l = listOf(
            OperativoActividadDto(id = 1, entrega = null),
            OperativoActividadDto(id = 2, entrega = "2026-12-20"),
            OperativoActividadDto(id = 3, entrega = "2026-12-01"),
        )
        assertEquals(listOf(3L, 2L, 1L), OperativoRules.ordenar(l).map { it.id })
    }

    @Test
    fun clientesYContacto() {
        val l = listOf(ClienteFinalFilaDto(1, "Ferretería Juárez", telefono = "2221234567"), ClienteFinalFilaDto(2, "Hotel Real"))
        assertEquals(listOf(1L), OperativoRules.filtrarClientes(l, "juárez").map { it.id })
        assertEquals(listOf(1L), OperativoRules.filtrarClientes(l, "1234").map { it.id })
        assertEquals("3 ventas · 1 cotización", OperativoRules.conteoCliente(3, 1))
        assertNull(OperativoRules.conteoCliente(0, null))
        assertEquals("tel:2221234567", OperativoRules.marcar("222 123 4567"))
        assertNull(OperativoRules.marcar("12"))
        assertEquals("https://wa.me/522221234567", OperativoRules.whatsapp("(222) 123-4567"))
        assertEquals("$12,500", OperativoRules.pesos(12500.0))
        assertEquals("$1,234.50", OperativoRules.pesos(1234.5))
    }

    @Test
    fun tareaNueva() {
        assertEquals("Escribe qué hay que hacer (al menos 4 letras).", OperativoRules.faltaTarea(" ab "))
        assertNull(OperativoRules.faltaTarea("Llamar al proveedor"))
        assertNull(OperativoRules.fecha(OperativoRules.Cuando.SIN_FECHA, "2026-12-14"))
        assertEquals("2026-12-15", OperativoRules.fecha(OperativoRules.Cuando.MANANA, "2026-12-14"))
    }

    @Test
    fun dosAreasComoLaWeb() {
        org.junit.Assert.assertEquals(OperativoRules.Area.INTERNA, OperativoRules.areaDe(OperativoRules.Vista.TAREAS))
        // El área interna se rotula «Operativo», como su tarjeta del Inicio.
        org.junit.Assert.assertEquals("Operativo", OperativoRules.Area.INTERNA.etiqueta)
        org.junit.Assert.assertEquals(OperativoRules.Area.COMERCIAL, OperativoRules.areaDe(OperativoRules.Vista.PROSPECTOS))
        org.junit.Assert.assertEquals(
            listOf("Clientes", "Ventas", "Prospectos"),
            OperativoRules.Area.COMERCIAL.vistas.map { it.etiqueta },
        )
        // Cada vista vive en una sola área.
        OperativoRules.Vista.entries.forEach { v ->
            org.junit.Assert.assertEquals(1, OperativoRules.Area.entries.count { v in it.vistas })
        }
    }
}
