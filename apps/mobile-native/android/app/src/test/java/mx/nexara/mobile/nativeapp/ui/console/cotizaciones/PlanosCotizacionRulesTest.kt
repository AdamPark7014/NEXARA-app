package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionItemGuardadoDto
import mx.nexara.mobile.nativeapp.data.api.PlanoCotizacionDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PlanosCotizacionRulesTest {
    private val r = PlanosCotizacionRules
    private val a = PlanoCotizacionDto("/uploads/a.pdf", "Planta baja", "pdf", "cotizacion")
    private val b = PlanoCotizacionDto("/uploads/b.png", "Azotea", "imagen", "cotizacion")
    private val del = PlanoCotizacionDto("/uploads/c.jpg", "Levantamiento 1", "imagen", "actividad")
    private val borrador = CotizacionDetalleDto(id = 1, estado = "BORRADOR", bloqueada = false, items = emptyList(), planos = listOf(del, a, b))

    @Test
    fun `solo un borrador se cambia y los paquetes son en pesos`() {
        assertTrue(r.editable(borrador))
        assertTrue(r.admitePaquetes(borrador))
        assertFalse(r.admitePaquetes(borrador.copy(currency = "USD")))
        assertFalse(r.editable(borrador.copy(bloqueada = true)))
        assertFalse(r.editable(borrador.copy(bloqueada = null)))
    }

    @Test
    fun `los propios van primero y los del levantamiento solo se ven`() {
        assertEquals(listOf(a, b, del), r.lista(borrador))
        assertEquals(listOf(a, b), r.propios(borrador))
        assertEquals("PDF", r.detalle(a))
        assertEquals("Imagen · Del levantamiento", r.detalle(del))
        assertEquals(1, r.lista(borrador.copy(planos = listOf(a, PlanoCotizacionDto(nombre = "Sin archivo")))).size)
    }

    @Test
    fun `el archivo lleva su extension`() {
        assertEquals("Planta baja.pdf", r.nombreDeArchivo(a))
        assertEquals("Azotea.png", r.nombreDeArchivo(b))
        assertEquals("plano.pdf", r.nombreDeArchivo(a.copy(nombre = "plano.pdf")))
        assertEquals("Anexo.jpg", r.nombreDeArchivo(PlanoCotizacionDto("/uploads/x", " ", "imagen")))
    }

    @Test
    fun `el nombre al subir`() {
        assertEquals("Planta alta", r.nombreAlSubir("  Planta   alta ", "x.pdf", 0))
        assertEquals("plano-cad", r.nombreAlSubir("", "plano-cad.pdf", 0))
        assertEquals("Anexo 3", r.nombreAlSubir(" ", "comprobante-pago.jpg", 2))
    }

    @Test
    fun `renombrar y mover mandan la lista completa`() {
        val lista = listOf(a, b)
        assertNull(r.ordenados(lista, "/uploads/a.pdf", "Planta baja", 0))
        assertNull(r.ordenados(lista, "/uploads/z.pdf", "X", 1))
        assertEquals(listOf("Planta 1", "Azotea"), r.ordenados(lista, "/uploads/a.pdf", " Planta 1 ", 0)?.map { it.nombre })
        assertEquals(listOf("/uploads/b.png", "/uploads/a.pdf"), r.ordenados(lista, "/uploads/a.pdf", "Planta baja", 1)?.map { it.url })
        assertNull(r.ordenados(lista, "/uploads/a.pdf", "", -1))
    }

    @Test
    fun `cantidad y paquete repetido`() {
        assertEquals(12, r.cantidad(" 12 "))
        assertNull(r.cantidad("0"))
        assertNull(r.cantidad("1.5"))
        assertNull(r.cantidad("10000"))
        val con = borrador.copy(items = listOf(CotizacionItemGuardadoDto(paqueteClave = "camara-bala-instalada")))
        assertTrue(r.yaTiene(con, "camara-bala-instalada"))
        assertFalse(r.yaTiene(con, "camara-domo-instalada"))
        assertFalse(r.yaTiene(borrador, null))
    }
}
